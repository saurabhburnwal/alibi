"""Pre-written 2-suspect interactive tutorial case ('The Locked Darkroom')."""

from __future__ import annotations

from typing import Optional

from app.schemas import (
    CaseTruth,
    EvidenceItem,
    SuspectLie,
    SuspectTruth,
    TimelineEvent,
    TranscriptTurnView,
)


def is_tutorial_case_id(case_id: str) -> bool:
    return bool(case_id and case_id.startswith("tutorial"))


def build_tutorial_case_truth() -> CaseTruth:
    """Return a solver-verified 2-suspect tutorial mystery teaching Alibi's core mechanics."""
    return CaseTruth(
        title="The Locked Darkroom (Tutorial)",
        hook_line=(
            "Arthur Pendelton collapsed beside his developing bath at 21:30. "
            "Two suspects, one sealed poison, and a 21:12 keycard trace."
        ),
        setting="Halcyon Press Photo Lab & Darkroom, 21:30",
        victim_name="Arthur Pendelton",
        victim_background=(
            "Chief Investigative Photographer preparing to publish proof of forged "
            "harbor customs negatives."
        ),
        crime_summary=(
            "Arthur was found dead inside the red-lit darkroom at 21:30 beside a spilled "
            "thermos of peppermint tea. Exact cause of death is SEALED from all witnesses."
        ),
        unreleased_method_detail=(
            "Potassium cyanide fixer salts dissolved in Arthur's peppermint tea thermos."
        ),
        timeline=[
            TimelineEvent(
                time="20:45",
                description=(
                    "Senior Editor Marcus Vance argues heatedly with Arthur outside the "
                    "darkroom over the harbor negatives."
                ),
            ),
            TimelineEvent(
                time="21:12",
                description=(
                    "Electronic door log records assistant Clara Lin's badge unlocking "
                    "the darkroom corridor."
                ),
            ),
            TimelineEvent(
                time="21:30",
                description=(
                    "Arthur Pendelton is found collapsed beside the developing bath; "
                    "cause of death sealed by forensics."
                ),
            ),
        ],
        recommended_first_suspect_id="suspect_1",
        true_culprit_id="suspect_2",
        motive=(
            "Arthur's internal audit proved Marcus Vance forged the harbor customs "
            "negatives for a smuggling ring, facing prison if published."
        ),
        method=(
            "Marcus slipped potassium cyanide fixer salts into Arthur's peppermint tea "
            "thermos inside the darkroom around 21:10 and wiped his hands on a monogrammed linen rag."
        ),
        suspects=[
            SuspectTruth(
                id="suspect_1",
                name="Clara Lin",
                role="Darkroom Assistant",
                public_bio=(
                    "Junior darkroom assistant who manages film canisters and reception logs. "
                    "She looks nervous and keeps clutching her coat pocket."
                ),
                opening_statement=(
                    "I stayed at the front reception desk logging film canisters from 21:00 until 21:30. "
                    "I never once stepped into the darkroom corridor tonight."
                ),
                avatar_archetype="heiress",
                initially_available=True,
                unlocked_by_suspect_id=None,
                critical_clue_hint=(
                    "When I unlocked the corridor at 21:12, I saw Marcus Vance hurry out of "
                    "Arthur's darkroom and stuff a stained monogrammed linen rag into his coat bin."
                ),
                persona=(
                    "Anxious, apologetic junior assistant who initially lies out of fear of "
                    "being blamed, but tells the full truth once her badge log is shown."
                ),
                alibi="Claims she stayed at the front reception desk from 21:00 to 21:30.",
                secret=(
                    "She crept into the darkroom corridor at 21:12 to retrieve a pawn ticket "
                    "she dropped earlier, and witnessed Marcus Vance leaving the darkroom with a stained rag."
                ),
                true_knowledge=[
                    "Saw Marcus Vance exit the darkroom at 21:12 wiping his hands on a monogrammed linen rag.",
                    "Saw Marcus stuff that stained rag into his coat bin outside the darkroom.",
                ],
                lies=[
                    SuspectLie(
                        id="s1_lie_corridor",
                        lie_type="alibi_contradiction",
                        claim="I never once stepped into the darkroom corridor tonight.",
                        truth=(
                            "Clara's badge unlocked the darkroom corridor at 21:12, where she "
                            "saw Marcus Vance hurry out of the darkroom and hide a stained rag."
                        ),
                    )
                ],
                is_guilty=False,
            ),
            SuspectTruth(
                id="suspect_2",
                name="Marcus Vance",
                role="Senior Photo Editor",
                public_bio=(
                    "Veteran photo editor whose harbor customs negatives were under audit by Arthur. "
                    "He speaks with cold, defensive precision."
                ),
                opening_statement=(
                    "Arthur and I argued over the harbor negatives at 20:45, then I went straight to my office. "
                    "How could I have poisoned his peppermint tea with cyanide when I didn't even have a darkroom key?"
                ),
                avatar_archetype="financier",
                initially_available=False,
                unlocked_by_suspect_id="suspect_1",
                critical_clue_hint="",
                persona=(
                    "Arrogant, defensive senior editor who accidentally slips sealed forensic "
                    "details when trying to sound untouchable."
                ),
                alibi="Claims he stayed in his upstairs office after 20:45.",
                secret=(
                    "He poisoned Arthur's peppermint tea thermos with potassium cyanide fixer "
                    "salts at 21:10 to bury the harbor forgery audit."
                ),
                true_knowledge=[
                    "Argued with Arthur at 20:45 about the forged harbor negatives.",
                ],
                lies=[
                    SuspectLie(
                        id="s2_lie_cyanide",
                        lie_type="guilty_knowledge",
                        claim=(
                            "How could I have poisoned his peppermint tea with cyanide when "
                            "I didn't even have a darkroom key?"
                        ),
                        truth=(
                            "Police sealed the cause of death; only the killer knew Arthur's "
                            "peppermint tea thermos was poisoned with potassium cyanide fixer."
                        ),
                    ),
                    SuspectLie(
                        id="s2_lie_rag",
                        lie_type="physical_detail",
                        claim=(
                            "Arthur and I argued over the harbor negatives at 20:45, then "
                            "I went straight to my office."
                        ),
                        truth=(
                            "Clara witnessed Marcus exiting the darkroom at 21:12 and hiding "
                            "his monogrammed linen rag soaked in cyanide fixer and peppermint tea."
                        ),
                    ),
                ],
                is_guilty=True,
            ),
        ],
        evidence=[
            EvidenceItem(
                id="ev_1",
                title="Corridor Keycard Log",
                description=(
                    "Electronic door reader logged Clara Lin's assistant badge unlocking "
                    "the darkroom corridor door at 21:12."
                ),
                found_at="Darkroom Corridor Door",
                category="digital",
                initially_unlocked=True,
                unlocked_by_suspect_id=None,
                discovery_note="Pulled from the studio security panel on arrival.",
                contradicts_suspect_id="suspect_1",
                contradicts_lie_id="s1_lie_corridor",
            ),
            EvidenceItem(
                id="ev_2",
                title="Sealed Autopsy & Tea Lab Report",
                description=(
                    "CONFIDENTIAL POLICE SEAL (Withheld from all witnesses): Arthur died from "
                    "potassium cyanide fixer salts dissolved in his peppermint tea thermos."
                ),
                found_at="Coroner's Confidential Pouch",
                category="forensic",
                initially_unlocked=True,
                unlocked_by_suspect_id=None,
                discovery_note="Sealed coroner lab finding—known only to homicide detectives and the killer.",
                contradicts_suspect_id="suspect_2",
                contradicts_lie_id="s2_lie_cyanide",
            ),
            EvidenceItem(
                id="ev_3",
                title="Cyanide-Stained Developing Rag",
                description=(
                    "A monogrammed linen rag bearing 'M.V.' soaked in potassium cyanide fixer "
                    "salts and spilled peppermint tea."
                ),
                found_at="Marcus Vance's Coat Bin",
                category="weapon",
                initially_unlocked=False,
                unlocked_by_suspect_id="suspect_1",
                discovery_note=(
                    "Clara Lin's 21:12 corridor testimony led officers straight to Marcus Vance's coat bin."
                ),
                contradicts_suspect_id="suspect_2",
                contradicts_lie_id="s2_lie_rag",
            ),
        ],
    )


def get_tutorial_confront_override(
    suspect: SuspectTruth,
    evidence: EvidenceItem,
    pinned_quote: str,
) -> Optional[tuple[bool, float, Optional[SuspectLie], str]]:
    """Return deterministic (cracked, confidence, target_lie, reply) for tutorial confrontations."""
    norm_quote = " ".join(pinned_quote.lower().split())

    if suspect.id == "suspect_1" and evidence.id == "ev_1":
        target_lie = next((l for l in suspect.lies if l.id == "s1_lie_corridor"), None)
        if "corridor" in norm_quote or "reception" in norm_quote:
            return (
                True,
                0.99,
                target_lie,
                (
                    "I'm sorry! I did unlock the darkroom corridor at 21:12 to grab a pawn ticket "
                    "I dropped—and that's when I saw Marcus Vance hurry out of Arthur's darkroom "
                    "and stuff a stained monogrammed rag into his coat bin!"
                ),
            )

    if suspect.id == "suspect_2" and evidence.id in ("ev_2", "ev_3"):
        if evidence.id == "ev_2" and ("cyanide" in norm_quote or "peppermint" in norm_quote):
            target_lie = next((l for l in suspect.lies if l.id == "s2_lie_cyanide"), None)
            return (
                True,
                0.99,
                target_lie,
                (
                    "Wait—the coroner's report was sealed?! Damn it! Arthur was going to ruin me "
                    "with that harbor negative audit, so I slipped potassium cyanide fixer into "
                    "his peppermint tea thermos at 21:10!"
                ),
            )
        if evidence.id == "ev_3":
            target_lie = next((l for l in suspect.lies if l.id == "s2_lie_rag"), None)
            return (
                True,
                0.98,
                target_lie,
                (
                    "You found the rag in my coat bin?! Fine—Arthur refused to bury the harbor "
                    "audit, so I poisoned his peppermint tea with cyanide fixer and wiped my hands on that rag!"
                ),
            )

    return None


def get_tutorial_probes(
    suspect: SuspectTruth,
    turns: list[TranscriptTurnView],
) -> tuple[str, list[str]]:
    """Return instant zero-wait demeanor tell and probes for tutorial suspects."""
    cracked = any(t.entry_type == "confront" and t.outcome == "cracked" for t in turns)
    if suspect.id == "suspect_1":
        if not cracked:
            return (
                "Clara's fingers nervously clutch her keycard lanyard whenever the corridor is mentioned.",
                [
                    "Are you certain you never left the front reception desk?",
                    "Why did your badge log into the darkroom corridor at 21:12?",
                    "Did you see anyone near Arthur's darkroom tonight?",
                ],
            )
        return (
            "Clara breathes a sigh of relief after confessing what she saw in the corridor.",
            [
                "Where exactly did Marcus Vance hide that stained linen rag?",
                "Did Marcus say anything when he hurried out at 21:12?",
                "Why were you afraid to mention seeing Marcus earlier?",
            ],
        )

    if not cracked:
        return (
            "Marcus taps his gold cufflink impatiently, smugly confident his office alibi will hold.",
            [
                "Wait—how did you know Arthur's peppermint tea had cyanide in it?",
                "What were you and Arthur arguing about at 20:45?",
                "Why did Clara see you leaving the darkroom at 21:12?",
            ],
        )
    return (
        "Marcus slumps back in the chair, his composure completely shattered.",
        [
            "Why risk murder over the harbor customs negatives?",
            "When did you take the potassium cyanide fixer from the bath?",
            "Did anyone else help you forge the harbor manifests?",
        ],
    )
