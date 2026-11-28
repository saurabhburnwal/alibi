"""Suspect interrogation & confrontation voicing via Gemini 4 Hydrogen Interactions API."""

from __future__ import annotations

from typing import Any, Callable, Optional

from app.firestore_store import SuspectThreadState
from app.models import get_client, get_suspect_model
from app.schemas import CaseTruth, EvidenceItem, SuspectLie, SuspectTruth


def build_suspect_system_instruction(
    case_truth: CaseTruth,
    suspect: SuspectTruth,
    thread: SuspectThreadState,
    detective_name: str = "Detective",
    unlocked_suspect_ids: Optional[set[str]] = None,
) -> str:
    """Build a strictly isolated turn-scoped system prompt for one suspect.

    Unrevealed secrets, uncracked lie truths, guilt flags, the true culprit,
    motive, method, and other suspects' private stories stay in Firestore and
    are intentionally omitted from this prompt.
    """
    detective_label = (detective_name or "Detective").strip() or "Detective"
    timeline_lines = "\n".join(
        f"- {event.time}: {event.description}" for event in case_truth.timeline
    )
    other_suspects_lines = "\n".join(
        f"- {other.name} ({other.role})"
        for other in case_truth.suspects
        if other.id != suspect.id
    )
    knowledge_lines = "\n".join(
        f"- {fact}" for fact in suspect.true_knowledge
    ) or "- You have no extra observations beyond your own account."

    revealed_set = set(thread.revealed_lie_ids)
    cover_claims = [
        lie.claim for lie in suspect.lies if lie.id not in revealed_set
    ]
    cover_claims_lines = "\n".join(f"- {claim}" for claim in cover_claims)

    revealed_sections: list[str] = []
    cracked_truths = [
        f"- Your earlier claim ('{lie.claim}') was disproved; the actual fact is: {lie.truth}"
        for lie in suspect.lies
        if lie.id in revealed_set
    ]
    if cracked_truths:
        revealed_sections.append(
            "FACTS ALREADY EXPOSED TO THE DETECTIVE (you can no longer deny these):\n"
            + "\n".join(cracked_truths)
        )
    if thread.secret_revealed:
        revealed_sections.append(
            f"YOUR EXPOSED PERSONAL SECRET:\n- {suspect.secret}"
        )

    opening_block = ""
    if (suspect.opening_statement or "").strip():
        opening_block = f'\nYOUR SIGNED ARRIVAL STATEMENT:\n- "{suspect.opening_statement.strip()}"\n'

    cover_block = ""
    if cover_claims_lines:
        cover_block = (
            "\nSTATEMENTS YOU MAINTAIN AS PART OF YOUR COVER STORY:\n"
            f"{cover_claims_lines}\n"
        )

    breakthrough_block = ""
    critical_hint = (suspect.critical_clue_hint or "").strip()
    if critical_hint:
        if thread.turn_number >= 1 or bool(revealed_set):
            breakthrough_block = (
                "\nBREAKTHROUGH OBSERVATION TO SHARE NOW:\n"
                f"- You have been pressed enough to reveal this concrete physical detail: {critical_hint}\n"
                "- Weave this exact physical detail naturally into your reply right now.\n"
            )
        else:
            breakthrough_block = (
                "\nOBSERVATION HELD BACK FOR NOW:\n"
                "- You noticed something unusual at the scene, but only hint briefly unless pressed further.\n"
            )

    guilty_slip_block = ""
    if suspect.is_guilty and thread.turn_number >= 1:
        unrevealed_gk = [
            lie
            for lie in suspect.lies
            if lie.lie_type == "guilty_knowledge" and lie.id not in revealed_set
        ]
        unrevealed_other = [
            lie
            for lie in suspect.lies
            if lie.lie_type != "guilty_knowledge" and lie.id not in revealed_set
        ]
        if unrevealed_gk and thread.turn_number == 1:
            gk_claim = unrevealed_gk[0].claim
            guilty_slip_block = (
                "\nDEFENSIVE SLIP-UP TO WEAVE IN:\n"
                f'- Under pressure, blurt out this exact defensive thought as part of your spoken reply: "{gk_claim}"\n'
            )
        elif unrevealed_other:
            other_claim = unrevealed_other[0].claim
            guilty_slip_block = (
                "\nCOVER CLAIM TO DEFEND CLEARLY:\n"
                f'- Firmly state or reiterate this specific claim in your spoken reply so your position is on the record: "{other_claim}"\n'
            )
        elif unrevealed_gk:
            gk_claim = unrevealed_gk[0].claim
            guilty_slip_block = (
                "\nDEFENSIVE SLIP-UP TO WEAVE IN:\n"
                f'- Under pressure, blurt out this exact defensive thought as part of your spoken reply: "{gk_claim}"\n'
            )
    elif not suspect.is_guilty and cover_claims and thread.turn_number == 0:
        guilty_slip_block = (
            "\nCOVER CLAIM TO MAINTAIN ON RECORD:\n"
            f'- If relevant to the question, clearly stand by your cover claim: "{cover_claims[0]}"\n'
        )

    handoff_block = ""
    locked_dependents = [
        other
        for other in case_truth.suspects
        if other.id != suspect.id
        and not other.initially_available
        and other.unlocked_by_suspect_id == suspect.id
        and (unlocked_suspect_ids is None or other.id not in unlocked_suspect_ids)
    ]
    if locked_dependents:
        names = ", ".join(f"{o.name} ({o.role})" for o in locked_dependents)
        handoff_block = (
            "\nLEAD HANDOFF TO MENTION NATURALLY:\n"
            f"- When asked who else was nearby, controlled access, or pressed further, naturally mention {names} by name.\n"
        )

    revealed_block = ""
    if revealed_sections:
        revealed_block = "\n" + "\n\n".join(revealed_sections) + "\n"

    return f"""You are roleplaying as {suspect.name} ({suspect.role}) being questioned by {detective_label} in the mystery "{case_truth.title}".

PUBLIC CASE CONTEXT:
- Setting: {case_truth.setting}
- Victim: {case_truth.victim_name} — {case_truth.victim_background}
- Crime briefing: {case_truth.crime_summary}
- Public timeline:
{timeline_lines}
- Other people present (mention relevant names naturally when asked who else was involved or had access):
{other_suspects_lines}

YOUR IDENTITY AND DEMEANOR:
- Name: {suspect.name}
- Role: {suspect.role}
- Persona: {suspect.persona}

YOUR STATED ALIBI:
- {suspect.alibi}
{opening_block}{cover_block}
FIRSTHAND FACTS YOU KNOW AND MAY DISCUSS:
{knowledge_lines}
{breakthrough_block}{guilty_slip_block}{handoff_block}{revealed_block}
ROLEPLAY RULES:
1. Stay strictly in character as {suspect.name}. Answer {detective_label} in 1-2 punchy spoken sentences (under 32 words total).
2. Write ONLY spoken dialogue in plain text. NEVER include bracketed actions, asterisks, or stage directions (physical micro-tells are animated separately on your character).
3. Stick consistently to your signed arrival statement, cover story, and firsthand facts above.
4. Do NOT invent new physical evidence, do NOT confess to murder, and do NOT break character or mention AI.
"""


def _run_interaction_turn(
    system_instruction: str,
    user_input: str,
    previous_interaction_id: Optional[str],
    suspect_id: str,
) -> tuple[str, str]:
    client = get_client()
    kwargs: dict[str, Any] = {
        "model": get_suspect_model(),
        "input": user_input,
        "system_instruction": system_instruction,
        "store": True,
        "generation_config": {
            "thinking_level": "low",
        },
    }
    if previous_interaction_id:
        kwargs["previous_interaction_id"] = previous_interaction_id

    interaction = client.interactions.create(**kwargs)
    reply_text = (interaction.output_text or "").strip()
    if not reply_text:
        raise RuntimeError(
            f"Suspect '{suspect_id}' interaction '{interaction.id}' returned empty text."
        )
    return interaction.id, reply_text


def _stream_interaction_turn(
    system_instruction: str,
    user_input: str,
    previous_interaction_id: Optional[str],
    suspect_id: str,
    on_delta: Callable[[str], None],
) -> tuple[str, str]:
    """Stream one stateful interrogation turn via Interactions SSE and return (interaction_id, full_reply)."""
    client = get_client()
    kwargs: dict[str, Any] = {
        "model": get_suspect_model(),
        "input": user_input,
        "system_instruction": system_instruction,
        "store": True,
        "stream": True,
        "generation_config": {
            "thinking_level": "low",
        },
    }
    if previous_interaction_id:
        kwargs["previous_interaction_id"] = previous_interaction_id

    interaction_id: Optional[str] = None
    chunks: list[str] = []

    for event in client.interactions.create(**kwargs):
        ev_type = getattr(event, "event_type", None)
        ev_interaction = getattr(event, "interaction", None)
        if ev_interaction is not None and getattr(ev_interaction, "id", None):
            interaction_id = ev_interaction.id
        if ev_type == "step.delta":
            delta = getattr(event, "delta", None)
            if getattr(delta, "type", None) == "text":
                text_piece = getattr(delta, "text", None) or ""
                if text_piece:
                    chunks.append(text_piece)
                    on_delta(text_piece)
        elif ev_type == "error":
            err = getattr(event, "error", None)
            raise RuntimeError(f"Interactions stream error for '{suspect_id}': {err}")

    reply_text = "".join(chunks).strip()
    if not reply_text:
        raise RuntimeError(
            f"Suspect '{suspect_id}' streaming interaction '{interaction_id}' returned empty text."
        )
    if not interaction_id:
        raise RuntimeError(
            f"Suspect '{suspect_id}' streaming interaction did not yield an interaction id."
        )
    return interaction_id, reply_text


def ask_suspect(
    case_truth: CaseTruth,
    suspect: SuspectTruth,
    thread: SuspectThreadState,
    question: str,
    detective_name: str = "Detective",
    unlocked_suspect_ids: Optional[set[str]] = None,
) -> tuple[str, str]:
    """Run one stateful interrogation turn via client.interactions.create."""
    system_instruction = build_suspect_system_instruction(
        case_truth,
        suspect,
        thread,
        detective_name=detective_name,
        unlocked_suspect_ids=unlocked_suspect_ids,
    )
    return _run_interaction_turn(
        system_instruction=system_instruction,
        user_input=question,
        previous_interaction_id=thread.last_interaction_id,
        suspect_id=suspect.id,
    )


def ask_suspect_stream(
    case_truth: CaseTruth,
    suspect: SuspectTruth,
    thread: SuspectThreadState,
    question: str,
    on_delta: Callable[[str], None],
    detective_name: str = "Detective",
    unlocked_suspect_ids: Optional[set[str]] = None,
) -> tuple[str, str]:
    """Stream one stateful interrogation turn via client.interactions.create(stream=True)."""
    system_instruction = build_suspect_system_instruction(
        case_truth,
        suspect,
        thread,
        detective_name=detective_name,
        unlocked_suspect_ids=unlocked_suspect_ids,
    )
    return _stream_interaction_turn(
        system_instruction=system_instruction,
        user_input=question,
        previous_interaction_id=thread.last_interaction_id,
        suspect_id=suspect.id,
        on_delta=on_delta,
    )


def _prepare_confront_prompt(
    case_truth: CaseTruth,
    suspect: SuspectTruth,
    thread: SuspectThreadState,
    pinned_quote: str,
    evidence: EvidenceItem,
    cracked: bool,
    target_lie: Optional[SuspectLie],
    detective_name: str = "Detective",
    lawyered_up_now: bool = False,
    unlocked_suspect_ids: Optional[set[str]] = None,
) -> tuple[str, str, list[str], bool]:
    updated_revealed_lie_ids = list(thread.revealed_lie_ids)
    updated_secret_revealed = bool(thread.secret_revealed)

    if cracked and target_lie is not None:
        if target_lie.id not in updated_revealed_lie_ids:
            updated_revealed_lie_ids.append(target_lie.id)
        if not suspect.is_guilty and all(
            lie.id in updated_revealed_lie_ids for lie in suspect.lies
        ):
            updated_secret_revealed = True

    updated_thread = SuspectThreadState(
        suspect_id=thread.suspect_id,
        last_interaction_id=thread.last_interaction_id,
        turn_number=thread.turn_number,
        revealed_lie_ids=updated_revealed_lie_ids,
        secret_revealed=updated_secret_revealed,
        patience_pips=thread.patience_pips,
        lawyered_up=thread.lawyered_up or lawyered_up_now,
    )
    system_instruction = build_suspect_system_instruction(
        case_truth,
        suspect,
        updated_thread,
        detective_name=detective_name,
        unlocked_suspect_ids=unlocked_suspect_ids,
    )

    if cracked and target_lie is not None:
        secret_note = (
            f" Since you are innocent of the crime, admit the personal secret you were hiding ({suspect.secret}) while insisting you are not the killer."
            if updated_secret_revealed
            else " Do NOT confess to murder."
        )
        confront_input = (
            f'The detective confronts you with your exact words: "{pinned_quote}"\n'
            f"They present evidence — {evidence.title} (found at {evidence.found_at}): {evidence.description}\n\n"
            f"[STAGE DIRECTION: This clue catches you in a direct contradiction regarding '{target_lie.claim}'. "
            f"React shaken in 1-2 crisp spoken sentences (under 35 words, NO bracketed actions), concede '{target_lie.truth}', "
            f"and explain briefly.{secret_note}]"
        )
    elif lawyered_up_now:
        confront_input = (
            f'The detective confronts you again with weak evidence — {evidence.title}: {evidence.description}\n\n'
            "[STAGE DIRECTION: This is the second baseless accusation and your patience has run out. "
            "In 1-2 cold spoken sentences (NO bracketed actions), refuse to answer any more questions and demand your lawyer immediately.]"
        )
    else:
        confront_input = (
            f'The detective confronts you with your exact words: "{pinned_quote}"\n'
            f"They present evidence — {evidence.title} (found at {evidence.found_at}): {evidence.description}\n\n"
            "[STAGE DIRECTION: This clue does NOT disprove your statement. Scoff or push back calmly in 1-2 crisp spoken sentences (under 30 words, NO bracketed actions) explaining why it proves nothing.]"
        )

    return (
        system_instruction,
        confront_input,
        updated_revealed_lie_ids,
        updated_secret_revealed,
    )


def confront_suspect(
    case_truth: CaseTruth,
    suspect: SuspectTruth,
    thread: SuspectThreadState,
    pinned_quote: str,
    evidence: EvidenceItem,
    cracked: bool,
    target_lie: Optional[SuspectLie],
    detective_name: str = "Detective",
    lawyered_up_now: bool = False,
    unlocked_suspect_ids: Optional[set[str]] = None,
) -> tuple[str, str, list[str], bool]:
    """Voice a suspect's reaction to being confronted with a pinned quote and evidence clue.

    Returns (interaction_id, reply_text, updated_revealed_lie_ids, updated_secret_revealed).
    """
    (
        system_instruction,
        confront_input,
        updated_revealed_lie_ids,
        updated_secret_revealed,
    ) = _prepare_confront_prompt(
        case_truth=case_truth,
        suspect=suspect,
        thread=thread,
        pinned_quote=pinned_quote,
        evidence=evidence,
        cracked=cracked,
        target_lie=target_lie,
        detective_name=detective_name,
        lawyered_up_now=lawyered_up_now,
        unlocked_suspect_ids=unlocked_suspect_ids,
    )

    interaction_id, reply_text = _run_interaction_turn(
        system_instruction=system_instruction,
        user_input=confront_input,
        previous_interaction_id=thread.last_interaction_id,
        suspect_id=suspect.id,
    )
    return (
        interaction_id,
        reply_text,
        updated_revealed_lie_ids,
        updated_secret_revealed,
    )


def confront_suspect_stream(
    case_truth: CaseTruth,
    suspect: SuspectTruth,
    thread: SuspectThreadState,
    pinned_quote: str,
    evidence: EvidenceItem,
    cracked: bool,
    target_lie: Optional[SuspectLie],
    on_delta: Callable[[str], None],
    detective_name: str = "Detective",
    lawyered_up_now: bool = False,
    unlocked_suspect_ids: Optional[set[str]] = None,
) -> tuple[str, str, list[str], bool]:
    """Stream a suspect's confrontation reaction via Interactions API."""
    (
        system_instruction,
        confront_input,
        updated_revealed_lie_ids,
        updated_secret_revealed,
    ) = _prepare_confront_prompt(
        case_truth=case_truth,
        suspect=suspect,
        thread=thread,
        pinned_quote=pinned_quote,
        evidence=evidence,
        cracked=cracked,
        target_lie=target_lie,
        detective_name=detective_name,
        lawyered_up_now=lawyered_up_now,
        unlocked_suspect_ids=unlocked_suspect_ids,
    )

    interaction_id, reply_text = _stream_interaction_turn(
        system_instruction=system_instruction,
        user_input=confront_input,
        previous_interaction_id=thread.last_interaction_id,
        suspect_id=suspect.id,
        on_delta=on_delta,
    )
    return (
        interaction_id,
        reply_text,
        updated_revealed_lie_ids,
        updated_secret_revealed,
    )
