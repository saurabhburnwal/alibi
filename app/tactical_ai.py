"""Lightweight tactical interrogation coach powered by gemini-3.5-flash-lite."""

from __future__ import annotations

from google.genai import types

from app.models import get_client, get_tactical_model
from app.schemas import (
    PublicCaseView,
    PublicSuspect,
    TacticalProbesSchema,
    TranscriptTurnView,
)


def _fallback_probes(
    suspect: PublicSuspect,
    turns: list[TranscriptTurnView],
    case_view: PublicCaseView,
) -> tuple[str, list[str]]:
    first_clue = case_view.evidence[0].title if case_view.evidence else "the scene"
    if not turns:
        return (
            f"{suspect.name} is watching you carefully before committing to specifics.",
            [
                "Walk me through every minute before the body was found.",
                f"What do you know about {first_clue}?",
                "Did you notice anything out of place at the scene?",
            ],
        )
    if suspect.hidden_leads_remaining > 0:
        return (
            f"{suspect.name} seems to be holding back a concrete detail they noticed.",
            [
                "Wait—what exact detail about the scene are you leaving out?",
                "Tell me precisely what you saw near the body or weapon.",
                "Who else was nearby when that happened?",
            ],
        )
    return (
        f"{suspect.name} is sticking closely to their prepared timeline.",
        [
            "Who can corroborate that exact part of your statement?",
            f"How do you explain {first_clue}?",
            "Why did you hesitate just now?",
        ],
    )


def generate_tactical_probes(
    case_view: PublicCaseView,
    suspect: PublicSuspect,
    turns: list[TranscriptTurnView],
) -> tuple[str, list[str]]:
    """Generate a live behavioral tell and 3 crisp one-click follow-up questions using ONLY player-safe facts."""
    evidence_summary = "\n".join(
        f"- {ev.title} (at {ev.found_at}): {ev.description}"
        for ev in case_view.evidence
    )
    recent_turns = turns[-3:]
    transcript_summary = "\n".join(
        (
            f"Turn {t.turn_number} [{t.entry_type}]: "
            f"Q={t.question or t.pinned_quote or ''} -> A={t.reply}"
        )
        for t in recent_turns
    ) or "No turns yet (only signed opening statement given)."

    lead_note = (
        f"Note: {suspect.hidden_leads_remaining} undiscovered crime-scene observation(s) may surface if pressed specifically on what they noticed."
        if suspect.hidden_leads_remaining > 0
        else "All hidden leads for this suspect have been surfaced."
    )

    prompt = (
        f'Case: "{case_view.title}" | Victim: {case_view.victim_name} | Setting: {case_view.setting}\n'
        f"Suspect being questioned: {suspect.name} ({suspect.role})\n"
        f"Suspect signed opening statement: {suspect.opening_statement}\n"
        f"{lead_note}\n\n"
        f"Currently unlocked evidence:\n{evidence_summary}\n\n"
        f"Recent interrogation turns:\n{transcript_summary}\n\n"
        "Return JSON with:\n"
        "1. demeanor_tell: 1 short noir observation (<= 14 words) of how the suspect is acting right now (no spoilers).\n"
        "2. probes: exactly 3 distinct, natural first-person detective follow-up questions (<= 11 words each) "
        "that test their opening statement, follow up on their latest answer, or press for overlooked physical details."
    )

    try:
        client = get_client()
        response = client.models.generate_content(
            model=get_tactical_model(),
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=TacticalProbesSchema,
            ),
        )
        parsed = response.parsed
        if isinstance(parsed, dict):
            parsed = TacticalProbesSchema.model_validate(parsed)
        elif not isinstance(parsed, TacticalProbesSchema) and response.text:
            parsed = TacticalProbesSchema.model_validate_json(response.text)

        if isinstance(parsed, TacticalProbesSchema):
            clean_probes = [p.strip() for p in parsed.probes if p and p.strip()][:3]
            tell = (parsed.demeanor_tell or "").strip()
            if clean_probes and tell:
                return tell, clean_probes
    except Exception:
        pass

    return _fallback_probes(suspect, turns, case_view)
