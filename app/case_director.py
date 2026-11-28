"""Case director: live Gemini mystery generation with deterministic validation and repair."""

from __future__ import annotations

from typing import Optional

from google.genai import types

from app.models import get_case_director_model, get_client
from app.schemas import CaseTruth


class CaseValidationError(RuntimeError):
    """Raised when generated cases fail deterministic validation after retries."""

    def __init__(self, errors: list[str]) -> None:
        self.errors = errors
        super().__init__(f"Case validation failed: {'; '.join(errors)}")


CASE_DIRECTOR_SYSTEM_PROMPT = """You are the Case Director for "Alibi", a tactile, low-reading noir interrogation game.
Design a fresh, dramatic, fair-play mystery built around physical clues, guilty-knowledge traps, and progressive chair unlocks—NOT dry clock-math schedules.

STRICT STRUCTURAL & GAMEPLAY RULES:
1. ONE SUSPECT IN THE CHAIR (3 distinct suspects total: 'suspect_1', 'suspect_2', 'suspect_3'):
   - Exactly ONE suspect has is_guilty=true, and true_culprit_id MUST match that suspect's id.
   - Set recommended_first_suspect_id to an INNOCENT suspect (is_guilty=false) who starts alone in the chair:
     * That starter suspect MUST have initially_available=true and unlocked_by_suspect_id=null.
     * The OTHER TWO suspects MUST have initially_available=false and set unlocked_by_suspect_id to a valid other suspect ID (forming a clean unlock chain without cycles).
   - Ensure the starter suspect's true_knowledge or critical_clue_hint explicitly names at least one locked suspect (e.g., "Check with Julian—he controls the cellar valves").
2. ARCHETYPES & PUNCHY PERSONAS:
   - Choose avatar_archetype from: 'curator', 'financier', 'scientist', 'heiress', 'archivist', 'physician', 'guard', 'artist'.
   - public_bio: <= 16 words, zero spoilers.
   - opening_statement: 1-2 crisp first-person sentences (<= 26 words) given at Turn 0 with a concrete claim testable against evidence.
3. RICHER TRAPS (NO BORING SCHEDULE MATH ONLY):
   - unreleased_method_detail: A specific forensic murder mechanism/instrument detail WITHHELD from public crime_summary & timeline (e.g., "Victim inhaled fast-acting almond-scented cyanide from a tampered humidifier", or "Struck with a left-handed brass paperweight placed face-down"). Public crime_summary MUST explicitly say exact cause/method details are sealed pending autopsy.
   - Guilty Suspect (is_guilty=true) MUST have 2 lies:
     * Lie 1 (lie_type="guilty_knowledge"): A defensive remark where the killer slips and references unreleased_method_detail before police ever disclosed it (e.g., claim="Why assume poison was in his humidifier? Anyone could have opened that vent.", truth="Autopsy never released that poison in the humidifier killed him—only the killer knew."). Contradicted by a Sealed Autopsy / Forensics Report clue!
     * Lie 2 (lie_type="physical_detail" or "alibi_contradiction"): A concrete physical lie (e.g., blade orientation, torn cuff, missing key, or sensor trigger), contradicted by a physical clue.
   - At least ONE innocent suspect MUST have 1 personal cover lie (lie_type="alibi_contradiction" or "physical_detail") protecting an embarrassing non-murder secret.
4. START TINY (5 to 6 evidence items total: 'ev_1'..'ev_6'):
   - Pick evidence.category from: 'weapon', 'access', 'forensic', 'digital', 'document', 'witness'.
   - EXACTLY 2 STARTER CLUES (initially_unlocked=true, unlocked_by_suspect_id=null):
     * Clue 1: Contradicts recommended_first_suspect_id's personal lie (easy first win! Make sure recommended_first_suspect_id's opening_statement explicitly states that exact personal lie so the player can pin Turn 0 right away).
     * Clue 2: Physical scene clue OR Sealed Autopsy / Forensics Report (explicitly noting that the cause-of-death detail was sealed/withheld from suspects, ready to trap a guilty_knowledge slip!).
   - 3 to 4 LOCKED CRUCIAL CLUES (initially_unlocked=false):
     * Each sets unlocked_by_suspect_id to a valid suspect ID and a vivid 1-sentence discovery_note.
     * At least ONE locked clue MUST be a Witness Clue Drop on an innocent suspect (critical_clue_hint describing a vivid physical detail like "the knife lay blade-inward on the left counter") that contradicts one of the guilty suspect's lies!
5. COHESIVE NOIR WORLD-BUILDING & LINK INTEGRITY:
   - Grounded realism: Every suspect's role, public_bio, alibi, secret, and every evidence item's found_at MUST belong naturally to the SAME physical venue (setting) with consistent room names and HH:MM timeline anchors. Give all 3 suspects distinct, realistic full names (no duplicate first or last names).
   - Public crime_summary & timeline MUST NOT leak unreleased_method_detail—only the Sealed Autopsy/Forensics clue and the culprit's guilty_knowledge slip may mention that exact mechanism.
   - Whenever contradicts_suspect_id is set, contradicts_lie_id MUST be an exact lie.id owned by THAT SAME suspect. If contextual/red herring, set both to null.
   - EVERY lie owned by the guilty suspect MUST be contradicted by at least one evidence item.
   - hook_line <= 18 words; crime_summary & victim_background <= 22 words each; evidence.description <= 22 words.
   - Never expose true_culprit_id, motive, method, unreleased_method_detail, or secrets in public fields.
"""


def validate_case(
    case: CaseTruth,
    require_progressive: bool = False,
    require_chair_unlock: bool = False,
) -> list[str]:
    """Deterministically validate structural integrity and solvability of a generated case."""
    errors: list[str] = []

    for field_name in (
        "title",
        "setting",
        "victim_name",
        "victim_background",
        "crime_summary",
        "motive",
        "method",
    ):
        if not getattr(case, field_name, "").strip():
            errors.append(f"Field '{field_name}' must be non-empty.")

    if len(case.timeline) < 2:
        errors.append(f"Timeline must have at least 2 events (got {len(case.timeline)}).")

    if not (3 <= len(case.suspects) <= 4):
        errors.append(f"Must have 3 to 4 suspects (got {len(case.suspects)}).")

    suspects_by_id = {}
    suspect_lie_ids: dict[str, set[str]] = {}
    guilty_suspects = []

    for idx, suspect in enumerate(case.suspects):
        sid = suspect.id.strip()
        if not sid:
            errors.append(f"Suspect at index {idx} has an empty id.")
            continue
        if sid in suspects_by_id:
            errors.append(f"Duplicate suspect id '{sid}'.")
            continue
        suspects_by_id[sid] = suspect

        if suspect.is_guilty:
            guilty_suspects.append(suspect)

        for req_field in ("name", "role", "public_bio", "persona", "alibi", "secret"):
            if not getattr(suspect, req_field, "").strip():
                errors.append(f"Suspect '{sid}' is missing '{req_field}'.")

        lie_ids: set[str] = set()
        for lie_idx, lie in enumerate(suspect.lies):
            lid = lie.id.strip()
            if not lid:
                errors.append(f"Suspect '{sid}' lie at index {lie_idx} has an empty id.")
                continue
            if lid in lie_ids:
                errors.append(f"Suspect '{sid}' has duplicate lie id '{lid}'.")
                continue
            if not lie.claim.strip() or not lie.truth.strip():
                errors.append(f"Suspect '{sid}' lie '{lid}' must have non-empty claim and truth.")
            lie_ids.add(lid)
        suspect_lie_ids[sid] = lie_ids

    # Validate suspect unlock references when initially_available is False
    for sid, suspect in suspects_by_id.items():
        if not suspect.initially_available:
            unlock_by = (suspect.unlocked_by_suspect_id or "").strip()
            if not unlock_by:
                errors.append(
                    f"Locked suspect '{sid}' (initially_available=False) must set unlocked_by_suspect_id."
                )
            elif unlock_by == sid:
                errors.append(f"Locked suspect '{sid}' cannot unlock itself.")
            elif unlock_by not in suspects_by_id:
                errors.append(
                    f"Locked suspect '{sid}' references unknown unlocked_by_suspect_id '{unlock_by}'."
                )

    # Check for unlock cycles among locked suspects
    for sid, suspect in suspects_by_id.items():
        if suspect.initially_available:
            continue
        seen: set[str] = {sid}
        curr_id = (suspect.unlocked_by_suspect_id or "").strip()
        while curr_id and curr_id in suspects_by_id:
            if curr_id in seen:
                errors.append(f"Suspect unlock cycle detected involving '{sid}'.")
                break
            seen.add(curr_id)
            curr = suspects_by_id[curr_id]
            if curr.initially_available:
                break
            curr_id = (curr.unlocked_by_suspect_id or "").strip()

    if len(guilty_suspects) != 1:
        errors.append(
            f"Exactly one suspect must have is_guilty=True (got {len(guilty_suspects)})."
        )
        guilty = None
    else:
        guilty = guilty_suspects[0]
        if case.true_culprit_id != guilty.id:
            errors.append(
                f"true_culprit_id '{case.true_culprit_id}' does not match sole guilty suspect '{guilty.id}'."
            )

    if case.recommended_first_suspect_id:
        rec_sid = case.recommended_first_suspect_id.strip()
        if rec_sid not in suspects_by_id:
            errors.append(
                f"recommended_first_suspect_id '{rec_sid}' does not match any suspect."
            )
        elif suspects_by_id[rec_sid].is_guilty:
            errors.append(
                f"recommended_first_suspect_id '{rec_sid}' must be an innocent starter witness, not the guilty culprit."
            )

    if not (5 <= len(case.evidence) <= 8):
        errors.append(f"Must have 5 to 8 evidence items (got {len(case.evidence)}).")

    seen_evidence_ids: set[str] = set()
    covered_links: set[tuple[str, str]] = set()
    starter_clues = []
    locked_clues = []

    for idx, ev in enumerate(case.evidence):
        eid = ev.id.strip()
        if not eid:
            errors.append(f"Evidence at index {idx} has an empty id.")
        elif eid in seen_evidence_ids:
            errors.append(f"Duplicate evidence id '{eid}'.")
        else:
            seen_evidence_ids.add(eid)

        if not ev.title.strip() or not ev.description.strip() or not ev.found_at.strip():
            errors.append(f"Evidence '{eid or idx}' must have non-empty title, description, and found_at.")

        if ev.initially_unlocked:
            starter_clues.append(ev)
        else:
            locked_clues.append(ev)
            unlock_sid = (ev.unlocked_by_suspect_id or "").strip()
            if not unlock_sid:
                errors.append(
                    f"Locked evidence '{eid or idx}' (initially_unlocked=False) must set unlocked_by_suspect_id."
                )
            elif unlock_sid not in suspects_by_id:
                errors.append(
                    f"Locked evidence '{eid or idx}' references unknown unlocked_by_suspect_id '{unlock_sid}'."
                )

        ref_sid = ev.contradicts_suspect_id.strip() if ev.contradicts_suspect_id else None
        ref_lid = ev.contradicts_lie_id.strip() if ev.contradicts_lie_id else None

        if ref_lid and not ref_sid:
            errors.append(
                f"Evidence '{eid}' sets contradicts_lie_id '{ref_lid}' without contradicts_suspect_id."
            )
            continue

        if ref_sid:
            if ref_sid not in suspects_by_id:
                errors.append(
                    f"Evidence '{eid}' references unknown suspect '{ref_sid}'."
                )
                continue
            if not ref_lid:
                errors.append(
                    f"Evidence '{eid}' references suspect '{ref_sid}' without a contradicts_lie_id."
                )
                continue
            if ref_lid not in suspect_lie_ids.get(ref_sid, set()):
                errors.append(
                    f"Evidence '{eid}' links to lie '{ref_lid}', which is NOT owned by suspect '{ref_sid}'."
                )
                continue
            covered_links.add((ref_sid, ref_lid))

    if guilty is not None:
        if not guilty.lies:
            errors.append(f"Guilty suspect '{guilty.id}' must have at least one lie.")
        else:
            for lie in guilty.lies:
                if (guilty.id, lie.id) not in covered_links:
                    errors.append(
                        f"Guilty suspect '{guilty.id}' lie '{lie.id}' has no supporting contradicting evidence."
                    )

        has_covered_innocent_lie = any(
            not s.is_guilty and any((s.id, lie.id) in covered_links for lie in s.lies)
            for s in case.suspects
        )
        if not has_covered_innocent_lie:
            errors.append(
                "At least one innocent suspect must have a lie contradicted by an evidence item."
            )

    if require_progressive:
        if not (2 <= len(starter_clues) <= 4):
            errors.append(
                f"Progressive cases must start with 2 to 4 initially_unlocked clues (got {len(starter_clues)})."
            )
        if len(locked_clues) < 1:
            errors.append(
                "Progressive cases must have at least 1 locked crucial clue (initially_unlocked=False)."
            )

        rec_sid = (case.recommended_first_suspect_id or "").strip()
        if not rec_sid or rec_sid not in suspects_by_id:
            errors.append(
                "Progressive cases must set recommended_first_suspect_id to an innocent starter witness."
            )
        elif not suspects_by_id[rec_sid].is_guilty:
            starter_contradicts_rec = any(
                ev.initially_unlocked and ev.contradicts_suspect_id == rec_sid
                for ev in case.evidence
            )
            if not starter_contradicts_rec:
                errors.append(
                    f"Recommended starter witness '{rec_sid}' must have at least one lie contradicted by an initially_unlocked starter clue."
                )

        if guilty is not None:
            has_locked_guilty_clue = any(
                (not ev.initially_unlocked) and ev.contradicts_suspect_id == guilty.id
                for ev in case.evidence
            )
            if not has_locked_guilty_clue:
                errors.append(
                    f"At least one locked crucial clue (initially_unlocked=False) must contradict guilty suspect '{guilty.id}'."
                )

        for suspect in case.suspects:
            if not (suspect.opening_statement or "").strip():
                errors.append(
                    f"Suspect '{suspect.id}' must have a spoken Turn-0 opening_statement."
                )

    if require_chair_unlock:
        available_suspects = [s for s in case.suspects if s.initially_available]
        if len(available_suspects) != 1:
            errors.append(
                f"Exactly 1 suspect must start in the chair (initially_available=True, got {len(available_suspects)})."
            )
        elif available_suspects[0].id != (case.recommended_first_suspect_id or "").strip():
            errors.append(
                "The sole starter suspect (initially_available=True) must match recommended_first_suspect_id."
            )

        if not (2 <= len(starter_clues) <= 3):
            errors.append(
                f"Start-tiny cases must begin with 2 to 3 starter clues (got {len(starter_clues)})."
            )
        if len(locked_clues) < 2:
            errors.append(
                f"Start-tiny cases must hide at least 2 crucial clues behind questioning (got {len(locked_clues)})."
            )
        if not (case.unreleased_method_detail or "").strip():
            errors.append(
                "unreleased_method_detail must be non-empty for guilty-knowledge traps."
            )
        else:
            unreleased_norm = " ".join(case.unreleased_method_detail.lower().split())
            public_blob = " ".join(
                [
                    case.crime_summary.lower(),
                    case.hook_line.lower(),
                    *(t.description.lower() for t in case.timeline),
                ]
            )
            if len(unreleased_norm) >= 12 and unreleased_norm in public_blob:
                errors.append(
                    "Public crime_summary/timeline must NOT leak unreleased_method_detail verbatim."
                )

        if guilty is not None and not any(
            lie.lie_type == "guilty_knowledge" for lie in guilty.lies
        ):
            errors.append(
                f"Guilty suspect '{guilty.id}' must have at least one lie with lie_type='guilty_knowledge'."
            )

        # Distinct suspect names check (prevents ambiguous name-drop chair unlocks)
        norm_names = [s.name.strip().lower() for s in case.suspects if s.name.strip()]
        if len(set(norm_names)) != len(norm_names):
            errors.append("Each suspect must have a distinct full name.")

        # Full fixed-point solvability simulation: verify every chair & clue is reachable from Turn 0
        reached_suspects = {s.id for s in case.suspects if s.initially_available}
        reached_evidence = {e.id for e in case.evidence if e.initially_unlocked}
        progressed = True
        while progressed:
            progressed = False
            for s in case.suspects:
                if s.id not in reached_suspects and (s.unlocked_by_suspect_id or "").strip() in reached_suspects:
                    reached_suspects.add(s.id)
                    progressed = True
            for e in case.evidence:
                if e.id not in reached_evidence and (e.unlocked_by_suspect_id or "").strip() in reached_suspects:
                    reached_evidence.add(e.id)
                    progressed = True

        unreachable_s = [s.id for s in case.suspects if s.id not in reached_suspects]
        if unreachable_s:
            errors.append(
                f"Unreachable suspect chair(s) from starter witness: {', '.join(unreachable_s)}."
            )
        unreachable_e = [e.id for e in case.evidence if e.id not in reached_evidence]
        if unreachable_e:
            errors.append(
                f"Unreachable locked evidence item(s): {', '.join(unreachable_e)}."
            )

    return errors


def _call_director(prompt: str, model_id: str) -> CaseTruth:
    """Invoke Gemini with native structured output and high thinking level."""
    client = get_client()
    response = client.models.generate_content(
        model=model_id,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=CASE_DIRECTOR_SYSTEM_PROMPT,
            response_mime_type="application/json",
            response_schema=CaseTruth,
            thinking_config=types.ThinkingConfig(
                thinking_level=types.ThinkingLevel.HIGH,
            ),
        ),
    )

    parsed = response.parsed
    if isinstance(parsed, CaseTruth):
        return parsed
    if isinstance(parsed, dict):
        return CaseTruth.model_validate(parsed)
    if response.text:
        return CaseTruth.model_validate_json(response.text)
    raise RuntimeError("Gemini case director returned an empty structured response.")


def generate_case_with_stats(
    theme: Optional[str] = None,
    max_attempts: int = 3,
) -> tuple[CaseTruth, str, int]:
    """Generate, validate, and repair (if needed) a fresh detective case.

    Returns (validated_case_truth, model_id_used, repair_attempts_used).
    """
    model_id = get_case_director_model()
    theme_clause = (
        f" Setting/theme inspiration: {theme.strip()}."
        if theme and theme.strip()
        else " Choose an original, atmospheric setting (e.g., midnight bistro, observatory, auction house, alpine lodge, sleeper train, or private museum)."
    )
    prompt = (
        "Generate a brand-new, punchy, non-nerdy murder mystery for Alibi."
        f"{theme_clause} Start with ONLY 1 starter innocent suspect in the chair (initially_available=true), "
        "2 starter clues, 3+ locked crucial clues, a guilty_knowledge slip-up on the culprit, "
        "a concrete physical Witness Clue Drop (e.g. weapon placement/angle or forensic mark), "
        "and crisp Turn-0 opening statements."
    )

    last_errors: list[str] = []
    last_case: Optional[CaseTruth] = None

    for attempt in range(1, max_attempts + 1):
        if attempt == 1:
            candidate = _call_director(prompt, model_id=model_id)
        else:
            error_bullets = "\n".join(f"- {err}" for err in last_errors)
            repair_prompt = (
                "The previous generated case failed validation with these exact errors:\n"
                f"{error_bullets}\n\n"
                "Repair ALL listed errors while preserving a cohesive, solvable mystery. "
                "Here is the previous candidate to fix:\n"
                f"{last_case.model_dump_json(indent=2) if last_case else '{}'}"
            )
            candidate = _call_director(repair_prompt, model_id=model_id)

        errors = validate_case(
            candidate,
            require_progressive=True,
            require_chair_unlock=True,
        )
        if not errors:
            return candidate, model_id, attempt - 1

        last_case = candidate
        last_errors = errors

    raise CaseValidationError(last_errors)


def generate_case(
    theme: Optional[str] = None,
    max_attempts: int = 3,
) -> tuple[CaseTruth, str]:
    """Generate, validate, and repair (if needed) a fresh detective case.

    Returns (validated_case_truth, model_id_used).
    """
    case_truth, model_id, _ = generate_case_with_stats(theme=theme, max_attempts=max_attempts)
    return case_truth, model_id
