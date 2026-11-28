"""Deterministic accusation scoring + Decisions API rubric + Chief Inspector review."""

from __future__ import annotations

from datetime import datetime, timezone

from google.genai import types
from google.genai.errors import APIError

from app.models import (
    MODEL_IDS,
    get_beta_client,
    get_case_director_model,
    get_chief_inspector_model,
    get_client,
)
from app.schemas import (
    AccuseRequest,
    AccuseResponse,
    CaseTruth,
    ChiefInspectorBriefSchema,
    ClueEvaluation,
    MissedClueEvaluation,
    SuspectTruth,
)


def _evaluate_reasoning_rubric(
    case_truth: CaseTruth,
    accused: SuspectTruth,
    culprit: SuspectTruth,
    cited_titles: list[str],
    motive_theory: str,
    correct_culprit: bool,
) -> int:
    """Score the detective's reasoning using Decisions API ScoreQuestion (0..15 pts)."""
    theory_text = (motive_theory or "").strip()
    if not theory_text:
        return 3 if correct_culprit else 0

    shared_input = (
        f"Ground-truth culprit: {culprit.name} ({culprit.role})\n"
        f"Ground-truth motive: {case_truth.motive}\n"
        f"Ground-truth method: {case_truth.method}\n\n"
        f"Detective's accused suspect: {accused.name} ({accused.role})\n"
        f"Detective's cited evidence: {', '.join(cited_titles)}\n"
        f"Detective's stated motive/method theory: {theory_text}"
    )

    beta_client = get_beta_client()
    res = beta_client.decisions.create(
        model=MODEL_IDS["decisions"],
        input=shared_input,
        questions={
            "reasoning": {
                "type": "score",
                "instructions": (
                    "Evaluate how accurately the detective's accusation theory and cited "
                    "evidence capture the true culprit, motive, and method."
                ),
                "criteria": [
                    "Incorrect culprit or completely inaccurate motive and method.",
                    "Identifies partial circumstantial elements but misses core motive and method.",
                    "Accurately captures either the core motive or the core method of the crime.",
                    "Accurately captures the culprit along with both the core motive and method.",
                ],
            }
        },
    )
    ans = (res.answers or {})["reasoning"]
    raw_score = float(ans.score)
    scaled = round((raw_score / 3.0) * 15.0)
    scaled = max(0, min(15, scaled))
    if not correct_culprit:
        scaled = min(5, scaled)
    return scaled


def _compute_detective_rank(correct_culprit: bool, total_score: int) -> str:
    if correct_culprit and total_score >= 90:
        return "Chief Inspector"
    if correct_culprit and total_score >= 75:
        return "Senior Detective"
    if correct_culprit:
        return "Field Detective"
    return "Desk Duty"


def _generate_chief_inspector_review(
    case_truth: CaseTruth,
    accused: SuspectTruth,
    culprit: SuspectTruth,
    total_score: int,
    correct_culprit: bool,
    clues_proved: list[ClueEvaluation],
    clues_missed: list[MissedClueEvaluation],
    detective_name: str,
    summary_statement: str,
) -> str:
    """Generate a crisp 2-sentence Chief Inspector post-mortem using gemini-4-carbon (with Neon fallback)."""
    proved_titles = ", ".join(c.evidence_title for c in clues_proved) or "none"
    missed_titles = ", ".join(m.evidence_title for m in clues_missed) or "none"
    prompt = (
        f'Case: "{case_truth.title}" (Victim: {case_truth.victim_name})\n'
        f"Investigator: {detective_name} | Score: {total_score}/100 | Correct culprit: {correct_culprit}\n"
        f"Accused: {accused.name} | True Culprit: {culprit.name}\n"
        f"Motive: {case_truth.motive} | Method: {case_truth.method}\n"
        f"Evidence cited: {proved_titles}\n"
        f"Decisive evidence missed: {missed_titles}\n\n"
        "Write a crisp 2-sentence noir Chief Inspector post-mortem praising what the detective nailed "
        "or sharpening what slipped past them."
    )

    candidate_models = [get_chief_inspector_model()]
    fallback_model = get_case_director_model()
    if fallback_model not in candidate_models:
        candidate_models.append(fallback_model)

    client = get_client()
    for model_id in candidate_models:
        try:
            response = client.models.generate_content(
                model=model_id,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=ChiefInspectorBriefSchema,
                    thinking_config=types.ThinkingConfig(
                        thinking_level=types.ThinkingLevel.LOW,
                    ),
                ),
            )
            parsed = response.parsed
            if isinstance(parsed, dict):
                parsed = ChiefInspectorBriefSchema.model_validate(parsed)
            elif not isinstance(parsed, ChiefInspectorBriefSchema) and response.text:
                parsed = ChiefInspectorBriefSchema.model_validate_json(response.text)
            if isinstance(parsed, ChiefInspectorBriefSchema) and parsed.review.strip():
                return parsed.review.strip()
        except APIError:
            continue
        except Exception:
            break

    return summary_statement


def score_accusation(
    case_id: str,
    case_truth: CaseTruth,
    payload: AccuseRequest,
    default_detective_name: str = "Detective",
    include_chief_review: bool = False,
) -> AccuseResponse:
    """Score a player's accusation against Firestore ground truth and produce a signed report."""
    suspects_by_id = {s.id: s for s in case_truth.suspects}
    evidence_by_id = {e.id: e for e in case_truth.evidence}

    accused = suspects_by_id.get(payload.suspect_id)
    if accused is None:
        raise ValueError(f"Unknown suspect_id '{payload.suspect_id}' for case '{case_id}'.")

    culprit = suspects_by_id[case_truth.true_culprit_id]

    dedup_evidence_ids: list[str] = []
    for eid in payload.evidence_ids:
        if eid not in evidence_by_id:
            raise ValueError(f"Unknown evidence_id '{eid}' for case '{case_id}'.")
        if eid not in dedup_evidence_ids:
            dedup_evidence_ids.append(eid)

    lies_by_key = {
        (s.id, lie.id): lie
        for s in case_truth.suspects
        for lie in s.lies
    }

    correct_culprit = accused.id == culprit.id
    culprit_score = 45 if correct_culprit else 0

    guilty_evidence = [
        e for e in case_truth.evidence if e.contradicts_suspect_id == culprit.id
    ]
    guilty_ev_ids = {e.id for e in guilty_evidence}

    cited_hits = [eid for eid in dedup_evidence_ids if eid in guilty_ev_ids]
    extraneous = [eid for eid in dedup_evidence_ids if eid not in guilty_ev_ids]

    recall_pts = round(30 * len(cited_hits) / max(1, len(guilty_ev_ids)))
    precision_pts = max(0, 10 - 5 * len(extraneous)) if cited_hits else 0
    evidence_score = recall_pts + precision_pts

    cited_titles = [evidence_by_id[eid].title for eid in dedup_evidence_ids]
    reasoning_score = _evaluate_reasoning_rubric(
        case_truth=case_truth,
        accused=accused,
        culprit=culprit,
        cited_titles=cited_titles,
        motive_theory=payload.motive_theory or "",
        correct_culprit=correct_culprit,
    )

    total_score = culprit_score + evidence_score + reasoning_score

    clues_proved: list[ClueEvaluation] = []
    for eid in dedup_evidence_ids:
        ev = evidence_by_id[eid]
        if ev.contradicts_suspect_id == culprit.id and ev.contradicts_lie_id:
            lie = lies_by_key.get((culprit.id, ev.contradicts_lie_id))
            if lie is not None:
                explanation = (
                    f'Disproved {culprit.name}\'s claim ("{lie.claim}") and established: {lie.truth}'
                )
            else:
                explanation = f"Directly implicated {culprit.name}: {ev.description}"
            clues_proved.append(
                ClueEvaluation(
                    evidence_id=ev.id,
                    evidence_title=ev.title,
                    category="proved_culprit_lie",
                    explanation=explanation,
                )
            )
        elif ev.contradicts_suspect_id and ev.contradicts_lie_id:
            other = suspects_by_id[ev.contradicts_suspect_id]
            lie = lies_by_key.get((other.id, ev.contradicts_lie_id))
            if lie is not None:
                explanation = (
                    f'Caught {other.name} (innocent) in a side lie ("{lie.claim}") — '
                    f"{lie.truth} — rather than proving who killed {case_truth.victim_name}."
                )
            else:
                explanation = f"Exposed an unrelated falsehood by {other.name}, who was not the killer."
            clues_proved.append(
                ClueEvaluation(
                    evidence_id=ev.id,
                    evidence_title=ev.title,
                    category="exposed_innocent_secret",
                    explanation=explanation,
                )
            )
        else:
            clues_proved.append(
                ClueEvaluation(
                    evidence_id=ev.id,
                    evidence_title=ev.title,
                    category="contextual_clue",
                    explanation=(
                        f"Established scene context ({ev.description}) without directly disproving a suspect's alibi."
                    ),
                )
            )

    cited_set = set(dedup_evidence_ids)
    clues_missed: list[MissedClueEvaluation] = []
    for ev in guilty_evidence:
        if ev.id not in cited_set:
            lie = lies_by_key.get((culprit.id, ev.contradicts_lie_id or ""))
            if lie is not None:
                explanation = (
                    f'Would have disproved {culprit.name}\'s claim ("{lie.claim}") by showing: {lie.truth}'
                )
            else:
                explanation = f"Would have corroborated {culprit.name}'s involvement ({ev.description})."
            clues_missed.append(
                MissedClueEvaluation(
                    evidence_id=ev.id,
                    evidence_title=ev.title,
                    explanation=explanation,
                )
            )

    detective_name = (
        (payload.detective_name or "").strip()
        or (default_detective_name or "").strip()
        or "Detective"
    )
    signed_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    detective_rank = _compute_detective_rank(correct_culprit, total_score)

    if correct_culprit and not clues_missed:
        verdict_banner = "CASE CLOSED — IRONCLAD CONVICTION"
    elif correct_culprit:
        verdict_banner = "CASE CLOSED — CULPRIT IDENTIFIED"
    else:
        verdict_banner = "CASE CLOSED — WRONGFUL ACCUSATION"

    if correct_culprit:
        summary_statement = (
            f"{detective_name} correctly identified {culprit.name} as the culprit in "
            f'"{case_truth.title}", citing {len(cited_hits)} of {len(guilty_ev_ids)} '
            f"decisive contradiction clues (score {total_score}/100)."
        )
    else:
        summary_statement = (
            f"{detective_name} accused {accused.name}, but the true culprit was "
            f"{culprit.name}. {len(clues_missed)} decisive clue(s) implicating "
            f"{culprit.name} went uncited (score {total_score}/100)."
        )

    chief_review = ""
    if include_chief_review:
        chief_review = _generate_chief_inspector_review(
            case_truth=case_truth,
            accused=accused,
            culprit=culprit,
            total_score=total_score,
            correct_culprit=correct_culprit,
            clues_proved=clues_proved,
            clues_missed=clues_missed,
            detective_name=detective_name,
            summary_statement=summary_statement,
        )

    return AccuseResponse(
        case_id=case_id,
        case_title=case_truth.title,
        detective_name=detective_name,
        signed_at=signed_at,
        verdict_banner=verdict_banner,
        correct_culprit=correct_culprit,
        total_score=total_score,
        culprit_score=culprit_score,
        evidence_score=evidence_score,
        reasoning_score=reasoning_score,
        accused_suspect_id=accused.id,
        accused_suspect_name=accused.name,
        true_culprit_id=culprit.id,
        true_culprit_name=culprit.name,
        true_motive=case_truth.motive,
        true_method=case_truth.method,
        clues_proved=clues_proved,
        clues_missed=clues_missed,
        summary_statement=summary_statement,
        detective_rank=detective_rank,
        chief_inspector_review=chief_review,
    )
