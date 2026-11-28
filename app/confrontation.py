"""Evidence confrontation verification, progressive clue/suspect discovery, visual tells, and Decisions API evaluation."""

from __future__ import annotations

import re
from typing import Any, Optional

from app.models import MODEL_IDS, get_beta_client
from app.schemas import CaseTruth, EvidenceItem, SuspectLie, SuspectTruth, VisualTell

CONFIDENCE_THRESHOLD = 0.60
RELEVANCE_THRESHOLD = 0.50
LEAD_DISCOVERY_THRESHOLD = 0.60


def _normalize_ws(text: str) -> str:
    return " ".join(text.split())


def verify_quote_in_turns(
    pinned_quote: str,
    turns: list[dict[str, Any]],
    opening_statement: Optional[str] = None,
) -> str:
    """Verify the pinned quote appeared verbatim (modulo whitespace) in opening statement or prior suspect replies."""
    normalized_quote = _normalize_ws(pinned_quote)
    if len(normalized_quote) < 6:
        raise ValueError("Pinned quote is too short to verify against transcript.")

    if opening_statement and normalized_quote in _normalize_ws(opening_statement):
        return pinned_quote.strip()

    for turn in turns:
        reply = str(turn.get("reply") or "")
        if normalized_quote in _normalize_ws(reply):
            return pinned_quote.strip()

    raise ValueError(
        "Pinned quote does not match any statement in this suspect's transcript."
    )


def evaluate_confrontation(
    suspect: SuspectTruth,
    evidence: EvidenceItem,
    pinned_quote: str,
) -> tuple[bool, float, Optional[SuspectLie]]:
    """Evaluate a pinned testimony quote + clue pair against server-side case facts and Decisions API.

    Handles both direct factual contradictions and guilty-knowledge slip-ups.
    Returns (cracked, decision_confidence, target_lie_if_linked).
    """
    target_lie: Optional[SuspectLie] = None
    if evidence.contradicts_suspect_id == suspect.id and evidence.contradicts_lie_id:
        target_lie = next(
            (lie for lie in suspect.lies if lie.id == evidence.contradicts_lie_id),
            None,
        )

    input_lines = [
        f"Suspect: {suspect.name} ({suspect.role})",
        f"Suspect's stated alibi: {suspect.alibi}",
        f'Pinned testimony quote: "{pinned_quote}"',
        f"Presented clue ({evidence.title}, found at {evidence.found_at}): {evidence.description}",
    ]
    if target_lie is not None:
        input_lines.append(f"Lie classification: {target_lie.lie_type}")
        input_lines.append(f"Suspect's underlying cover claim or slip-up: {target_lie.claim}")
        input_lines.append(f"Verified server-side fact: {target_lie.truth}")

    questions: dict[str, dict[str, Any]] = {
        "contradicts": {
            "type": "choice",
            "instructions": (
                "Does the presented clue factually contradict the suspect's pinned statement OR "
                "expose that the suspect slipped unreleased guilty knowledge about the crime?"
            ),
            "criteria": {
                "yes": (
                    "The clue directly disproves a claim in the pinned quote, OR proves that a specific "
                    "crime detail mentioned in the pinned quote was sealed/unreleased knowledge only the culprit knew."
                ),
                "no": "The clue is unrelated, inconclusive, about someone else, or consistent with the pinned statement.",
            },
        }
    }
    if target_lie is not None:
        questions["quote_relevant"] = {
            "type": "choice",
            "instructions": (
                "Does the pinned testimony quote state, defend, paraphrase, or imply the suspect's "
                f"alibi, whereabouts, physical claim, or guilty-knowledge slip ('{target_lie.claim}'), "
                "rather than being completely unrelated small talk or solely about another person?"
            ),
            "criteria": {
                "yes": (
                    "The pinned quote states, defends, paraphrases, or implies the suspect's alibi, "
                    "physical claim, or unreleased crime detail contradicted by the clue."
                ),
                "no": "The pinned quote is completely unrelated small talk or solely about another person.",
            },
        }

    beta_client = get_beta_client()
    res = beta_client.decisions.create(
        model=MODEL_IDS["decisions"],
        input="\n".join(input_lines),
        questions=questions,
    )

    answers = res.answers or {}
    contradicts_ans = answers["contradicts"]
    contradict_conf = float(contradicts_ans.confidence)

    if target_lie is not None:
        rel_ans = answers["quote_relevant"]
        cracked = (
            contradicts_ans.choice == "yes"
            and contradict_conf >= CONFIDENCE_THRESHOLD
            and rel_ans.choice == "yes"
            and float(rel_ans.confidence) >= RELEVANCE_THRESHOLD
        )
        return cracked, round(contradict_conf, 3), target_lie

    yes_prob = float(
        (contradicts_ans.probabilities or {}).get(
            "yes",
            contradict_conf if contradicts_ans.choice == "yes" else 1.0 - contradict_conf,
        )
    )
    return False, round(yes_prob, 3), None


def evaluate_lead_discovery_on_ask(
    suspect: SuspectTruth,
    locked_clues_for_suspect: list[EvidenceItem],
    turn_number: int,
    question: str,
    reply: str,
) -> list[EvidenceItem]:
    """Unlock crucial evidence tied to a suspect once pressed deeply or on a targeted turn-1 probe."""
    if not locked_clues_for_suspect:
        return []

    if turn_number >= 2:
        return list(locked_clues_for_suspect)

    lead_summaries = "; ".join(
        f"{ev.title} ({ev.description})" for ev in locked_clues_for_suspect
    )
    prompt_input = (
        f"Suspect: {suspect.name} ({suspect.role})\n"
        f"Suspect hidden critical detail: {suspect.critical_clue_hint or lead_summaries}\n"
        f"Target clue(s): {lead_summaries}\n"
        f"Detective's Turn 1 question: {question}\n"
        f"Suspect's Turn 1 reply: {reply}"
    )
    try:
        beta_client = get_beta_client()
        res = beta_client.decisions.create(
            model=MODEL_IDS["decisions"],
            input=prompt_input,
            questions={
                "surfaced_lead": {
                    "type": "choice",
                    "instructions": (
                        "Did the detective's question or the suspect's reply directly uncover or point to "
                        "the physical detail/object described in the target clue(s)?"
                    ),
                    "criteria": {
                        "yes": "The exchange specifically discusses the location, object, weapon position, or key observation of the target clue.",
                        "no": "The exchange is general alibi talk or does not yet surface the specific physical detail.",
                    },
                }
            },
        )
        ans = (res.answers or {}).get("surfaced_lead")
        if (
            ans is not None
            and ans.choice == "yes"
            and float(ans.confidence) >= LEAD_DISCOVERY_THRESHOLD
        ):
            return list(locked_clues_for_suspect)
    except Exception:
        return []

    return []


def select_visual_tell_on_ask(
    suspect: SuspectTruth,
    turn_number: int,
    question: str,
    reply: str,
    composure: int,
    revealed_lie_ids: Optional[list[str]] = None,
) -> VisualTell:
    """Choose a physical micro-tell to animate directly on the suspect character in the room."""
    revealed_set = set(revealed_lie_ids or [])
    unrevealed_claims = "; ".join(
        lie.claim for lie in suspect.lies if lie.id not in revealed_set
    ) or "None"

    try:
        beta_client = get_beta_client()
        res = beta_client.decisions.create(
            model=MODEL_IDS["decisions"],
            input=(
                f"Suspect: {suspect.name} ({suspect.role})\n"
                f"Composure: {composure}%\n"
                f"Uncracked lies still hidden: {unrevealed_claims}\n"
                f"Detective asked: {question}\n"
                f"Suspect replied: {reply}"
            ),
            questions={
                "tell": {
                    "type": "choice",
                    "instructions": "Select the single subtle physical micro-tell visible on the suspect right now.",
                    "criteria": {
                        "calm": "Routine opening answer with no direct pressure on a lie.",
                        "eye_dart": "Evasive answer or glancing toward another suspect/door.",
                        "hand_tremor": "Touching on a sensitive physical object, weapon, or cover lie.",
                        "sweat_nervous": "Under heavy questioning or low composure while hiding a secret.",
                        "defensive_glare": "Pushing back sharply or bristling at an accusation.",
                    },
                }
            },
        )
        choice = ((res.answers or {}).get("tell") or None)
        if choice is not None and choice.choice in (
            "calm",
            "eye_dart",
            "hand_tremor",
            "sweat_nervous",
            "defensive_glare",
        ):
            return choice.choice  # type: ignore[return-value]
    except Exception:
        pass

    if composure < 55:
        return "sweat_nervous"
    if turn_number >= 2:
        return "eye_dart"
    return "calm"


def evaluate_suspect_unlocks(
    case_truth: CaseTruth,
    current_suspect: SuspectTruth,
    unlocked_suspect_set: set[str],
    reply: str,
    turn_number: int,
    cracked: bool,
    lawyered_up: bool,
    all_unlocked_lawyered_up: bool = False,
) -> list[SuspectTruth]:
    """Unlock waiting suspects when mentioned by name, chained by lead, or needed to avoid soft-lock."""
    newly_unlocked: list[SuspectTruth] = []
    lowered_reply = (reply or "").lower()

    for candidate in case_truth.suspects:
        if candidate.id in unlocked_suspect_set or candidate.initially_available:
            continue

        # 1. Name-drop match (full name or first/last token >= 3 chars)
        name_tokens = [
            tok
            for tok in re.split(r"[^a-zA-Z]+", candidate.name.lower())
            if len(tok) >= 3 and tok not in ("dr", "mr", "ms", "mrs", "prof", "chef")
        ]
        mentioned = any(
            re.search(rf"\b{re.escape(tok)}\b", lowered_reply) for tok in name_tokens
        )

        # 2. Chain unlock via unlocked_by_suspect_id
        chained = (
            candidate.unlocked_by_suspect_id == current_suspect.id
            and (cracked or turn_number >= 2 or lawyered_up)
        )

        if mentioned or chained:
            newly_unlocked.append(candidate)

    # 3. Anti-softlock safeguard: if every unlocked suspect is now lawyered up, bring in the next waiting suspect
    if not newly_unlocked and all_unlocked_lawyered_up:
        for candidate in case_truth.suspects:
            if candidate.id not in unlocked_suspect_set and not candidate.initially_available:
                newly_unlocked.append(candidate)
                break

    return newly_unlocked


def compute_suspect_composure(
    suspect: SuspectTruth,
    turns: list[dict[str, Any]],
    revealed_lie_ids: Optional[list[str]] = None,
    secret_revealed: bool = False,
) -> tuple[int, str]:
    """Compute non-spoiling suspect composure score (18..96) and demeanor label."""
    revealed_count = len(set(revealed_lie_ids or []))
    if not turns and revealed_count == 0 and not secret_revealed:
        return 94, "Composed"

    ask_count = 0
    held_count = 0
    cracked_turns = 0
    for turn in turns:
        entry_type = turn.get("entry_type") or "ask"
        if entry_type == "confront":
            if turn.get("outcome") == "cracked":
                cracked_turns += 1
            else:
                held_count += 1
        else:
            ask_count += 1

    cracked_count = max(revealed_count, cracked_turns)
    score = 94 - (ask_count * 7) - (held_count * 4) - (cracked_count * 26)
    score = max(18, min(96, score))

    if secret_revealed and not suspect.is_guilty:
        return score, "Shaken — Cooperative"
    if score >= 82:
        return score, "Composed"
    if score >= 64:
        return score, "Guarded"
    if score >= 42:
        return score, "Rattled"
    return score, "Cornered"
