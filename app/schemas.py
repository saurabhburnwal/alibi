"""Pydantic schemas for Gemini structured output (ground truth) and player-safe API views."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

VisualTell = Literal[
    "calm",
    "eye_dart",
    "hand_tremor",
    "sweat_nervous",
    "defensive_glare",
    "rattled_crack",
    "lawyered_up",
]


# ---------------------------------------------------------------------------
# Ground-truth models (stored ONLY in Firestore, NEVER returned to the client)
# ---------------------------------------------------------------------------


class TimelineEvent(BaseModel):
    time: str = Field(description="Timestamp or time window, e.g. '20:15'.")
    description: str = Field(
        description="Publicly known factual event established before questioning begins."
    )


class SuspectLie(BaseModel):
    id: str = Field(
        description="Unique short identifier for this lie, e.g. 's1_lie_1'."
    )
    lie_type: Literal[
        "alibi_contradiction",
        "guilty_knowledge",
        "physical_detail",
    ] = Field(
        default="alibi_contradiction",
        description="Type of lie/trap: 'guilty_knowledge' when the killer slips an unreleased crime detail, 'physical_detail' for physical/weapon contradictions, or 'alibi_contradiction'.",
    )
    claim: str = Field(
        description="The false or incriminating statement this suspect asserts in their cover story."
    )
    truth: str = Field(
        description="The hidden ground-truth reality that this lie or slip-up conceals."
    )


class SuspectTruth(BaseModel):
    id: str = Field(description="Short unique slug ID, e.g. 'suspect_1'.")
    name: str = Field(description="Full name of the suspect.")
    role: str = Field(description="Suspect's role or relationship to the victim.")
    public_bio: str = Field(
        description="Brief neutral description shown to the player before questioning; must not reveal secrets or guilt."
    )
    opening_statement: str = Field(
        default="",
        description="1-2 sentence first-person signed police statement given on arrival containing a concrete testable claim; never reveals secrets or guilt.",
    )
    avatar_archetype: Literal[
        "curator",
        "financier",
        "scientist",
        "heiress",
        "archivist",
        "physician",
        "guard",
        "artist",
    ] = Field(
        default="curator",
        description="Visual archetype used for the suspect's interrogation room character.",
    )
    initially_available: bool = Field(
        default=True,
        description="True ONLY for the single starter witness in the chair at Turn 0; False for suspects unlocked as leads emerge.",
    )
    unlocked_by_suspect_id: Optional[str] = Field(
        default=None,
        description="Suspect ID whose dialogue mention, 2+ turns, exposed lie, or lawyer-up unlocks this suspect into the chair.",
    )
    critical_clue_hint: str = Field(
        default="",
        description="Concrete physical crime-scene detail this suspect witnessed (e.g. weapon placement/angle or latch timing) shared once pressed for 2+ turns or caught in a lie.",
    )
    persona: str = Field(
        description="Speaking style, temperament, and behavioral cues for roleplay."
    )
    alibi: str = Field(
        description="The suspect's cover-story alibi for the time of the crime."
    )
    secret: str = Field(
        description="Private hidden secret stored in Firestore and withheld from the player and uncracked chat turns."
    )
    true_knowledge: list[str] = Field(
        description="Non-secret firsthand facts or observations this suspect genuinely witnessed and may share when asked."
    )
    lies: list[SuspectLie] = Field(
        description="Specific false claims or guilty-knowledge slip-ups this suspect maintains. The guilty suspect must have at least one lie."
    )
    is_guilty: bool = Field(
        description="True for the single culprit, False for all innocent suspects."
    )


class EvidenceItem(BaseModel):
    id: str = Field(description="Short unique slug ID, e.g. 'ev_1'.")
    title: str = Field(description="Concise evidence label shown to the player.")
    description: str = Field(
        description="Objective physical or digital clue description visible to the player; must not explicitly name the culprit."
    )
    found_at: str = Field(description="Location where the evidence was recovered.")
    category: Literal[
        "weapon",
        "access",
        "forensic",
        "digital",
        "document",
        "witness",
    ] = Field(
        default="forensic",
        description="Forensic category icon for the evidence satchel.",
    )
    initially_unlocked: bool = Field(
        default=True,
        description="True for starter clues available at Turn 0; False for crucial clues unlocked by questioning or cracking suspects.",
    )
    unlocked_by_suspect_id: Optional[str] = Field(
        default=None,
        description="If initially_unlocked=False, the suspect ID whose deeper interrogation (2+ turns / targeted question) or exposed lie unlocks this clue.",
    )
    discovery_note: str = Field(
        default="",
        description="Short dramatic reveal note shown when this clue unlocks.",
    )
    contradicts_suspect_id: Optional[str] = Field(
        default=None,
        description="ID of the suspect whose lie this evidence contradicts, or null if contextual/red herring.",
    )
    contradicts_lie_id: Optional[str] = Field(
        default=None,
        description="Exact SuspectLie.id owned by contradicts_suspect_id that this evidence disproves, or null if none.",
    )


class CaseTruth(BaseModel):
    """Complete mystery ground truth generated via native structured output."""

    title: str = Field(description="Evocative mystery title.")
    hook_line: str = Field(
        default="",
        description="One punchy <=18-word noir hook summarizing the crime puzzle.",
    )
    setting: str = Field(description="Location, atmosphere, and date/time context.")
    victim_name: str = Field(description="Full name of the victim.")
    victim_background: str = Field(
        description="Short public summary of who the victim was."
    )
    crime_summary: str = Field(
        description="Public crime scene briefing; must NOT reveal the culprit, hidden motive, or unreleased method details."
    )
    unreleased_method_detail: str = Field(
        default="",
        description="Crucial forensic detail of how the victim was killed that is WITHHELD from public crime_summary and known ONLY to forensics and the killer.",
    )
    timeline: list[TimelineEvent] = Field(
        description="Chronological list of publicly known events surrounding the crime."
    )
    recommended_first_suspect_id: Optional[str] = Field(
        default=None,
        description="ID of the innocent starter witness best suited to question first.",
    )
    true_culprit_id: str = Field(
        description="Must exactly match the id of the sole suspect with is_guilty=True."
    )
    motive: str = Field(description="Hidden ground-truth motive of the culprit.")
    method: str = Field(description="Hidden ground-truth method used to commit the crime.")
    suspects: list[SuspectTruth] = Field(
        description="Between 3 and 4 distinct suspects, with exactly one guilty suspect."
    )
    evidence: list[EvidenceItem] = Field(
        description="Between 5 and 8 evidence items covering every guilty suspect lie."
    )


# ---------------------------------------------------------------------------
# Player-safe API models (strictly sanitized; zero ground-truth fields)
# ---------------------------------------------------------------------------


class CreateCaseRequest(BaseModel):
    detective_name: Optional[str] = Field(
        default=None,
        max_length=80,
        description="Optional detective name displayed in the dossier and signed case report.",
    )
    theme: Optional[str] = Field(
        default=None,
        max_length=200,
        description="Optional setting or mystery theme inspiration.",
    )


class PublicSuspect(BaseModel):
    id: str
    name: str
    role: str
    public_bio: str
    opening_statement: str = ""
    avatar_archetype: str = "curator"
    is_recommended_start: bool = False
    hidden_leads_remaining: int = 0
    composure: int = 94
    composure_label: str = "Composed"
    patience_pips: int = 2
    max_patience_pips: int = 2
    lawyered_up: bool = False
    visual_tell: VisualTell = "calm"


class PublicEvidence(BaseModel):
    id: str
    title: str
    description: str
    found_at: str
    category: str = "forensic"
    initially_unlocked: bool = True
    discovery_note: str = ""


class LockedLeadView(BaseModel):
    evidence_id: str
    category: str = "forensic"
    unlocked_by_suspect_id: Optional[str] = None
    unlocked_by_suspect_name: Optional[str] = None
    hint: str


class VerificationProofView(BaseModel):
    """Player-safe verification certificate proving deterministic and Decisions checks."""

    solver_passed: bool = True
    repair_attempts_used: int = 0
    single_culprit_verified: bool = True
    acyclic_unlock_dag_verified: bool = True
    contradiction_coverage_pct: int = 100
    epistemic_isolation_active: bool = True
    verbatim_quote_guard_active: bool = True
    decisions_gate_threshold: float = 0.60
    case_model: str = "gemini-4-neon"
    suspect_model: str = "gemini-4-hydrogen"
    decisions_model: str = "gemini-decision-1"


class PublicCaseView(BaseModel):
    case_id: str
    title: str
    hook_line: str = ""
    setting: str
    victim_name: str
    victim_background: str
    crime_summary: str
    timeline: list[TimelineEvent]
    suspects: list[PublicSuspect]
    evidence: list[PublicEvidence]
    locked_leads: list[LockedLeadView] = Field(default_factory=list)
    total_evidence_count: int = 0
    locked_suspects_count: int = 0
    total_suspects_count: int = 0
    recommended_first_suspect_id: Optional[str] = None
    detective_name: str = "Detective"
    generation_ms: Optional[int] = None
    closed: bool = False
    verification_proof: VerificationProofView = Field(
        default_factory=VerificationProofView
    )


class RecentCaseSummary(BaseModel):
    case_id: str
    title: str
    hook_line: str = ""
    victim_name: str
    setting: str
    detective_name: str = "Detective"
    closed: bool = False
    suspect_count: int = 3
    total_evidence_count: int = 5


class TacticalProbesSchema(BaseModel):
    demeanor_tell: str
    probes: list[str]


class TacticalProbesResponse(BaseModel):
    case_id: str
    suspect_id: str
    demeanor_tell: str
    probes: list[str]
    composure: int
    composure_label: str


class ChiefInspectorBriefSchema(BaseModel):
    review: str


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    visual_tell: VisualTell = "calm"


class AskRequest(BaseModel):
    question: str = Field(
        ...,
        min_length=1,
        max_length=2000,
        description="The detective's question in their own words.",
    )


class AskResponse(BaseModel):
    case_id: str
    suspect_id: str
    suspect_name: str
    reply: str
    turn_number: int
    composure: int = 88
    composure_label: str = "Guarded"
    visual_tell: VisualTell = "calm"
    patience_pips: int = 2
    lawyered_up: bool = False
    newly_unlocked_evidence: list[PublicEvidence] = Field(default_factory=list)
    remaining_locked_leads: list[LockedLeadView] = Field(default_factory=list)
    newly_unlocked_suspects: list[PublicSuspect] = Field(default_factory=list)
    locked_suspects_count: int = 0


class TranscriptTurnView(BaseModel):
    turn_number: int
    entry_type: Literal["ask", "confront"] = "ask"
    question: Optional[str] = None
    pinned_quote: Optional[str] = None
    evidence_id: Optional[str] = None
    evidence_title: Optional[str] = None
    outcome: Optional[Literal["cracked", "held_firm"]] = None
    decision_confidence: Optional[float] = None
    visual_tell: Optional[VisualTell] = None
    trap_type: Optional[Literal["contradiction", "guilty_knowledge"]] = None
    reply: str


class CaseSessionView(BaseModel):
    case: PublicCaseView
    transcripts: dict[str, list[TranscriptTurnView]]


class ConfrontRequest(BaseModel):
    pinned_quote: str = Field(
        ...,
        min_length=6,
        max_length=1200,
        description="Exact quote pinned from the suspect's transcript.",
    )
    evidence_id: str = Field(
        ...,
        min_length=1,
        max_length=64,
        description="ID of the discovered clue paired with the pinned quote.",
    )


class ConfrontResponse(BaseModel):
    case_id: str
    suspect_id: str
    suspect_name: str
    turn_number: int
    pinned_quote: str
    evidence_id: str
    evidence_title: str
    outcome: Literal["cracked", "held_firm"]
    decision_confidence: float
    reply: str
    composure: int = 88
    composure_label: str = "Guarded"
    visual_tell: VisualTell = "defensive_glare"
    trap_type: Literal["contradiction", "guilty_knowledge"] = "contradiction"
    patience_pips: int = 2
    lawyered_up: bool = False
    newly_unlocked_evidence: list[PublicEvidence] = Field(default_factory=list)
    remaining_locked_leads: list[LockedLeadView] = Field(default_factory=list)
    newly_unlocked_suspects: list[PublicSuspect] = Field(default_factory=list)
    locked_suspects_count: int = 0


class AccuseRequest(BaseModel):
    suspect_id: str = Field(..., min_length=1, max_length=64)
    evidence_ids: list[str] = Field(..., min_length=1)
    motive_theory: Optional[str] = Field(default="", max_length=1500)
    detective_name: Optional[str] = Field(default=None, max_length=80)


class ClueEvaluation(BaseModel):
    evidence_id: str
    evidence_title: str
    category: Literal[
        "proved_culprit_lie",
        "exposed_innocent_secret",
        "contextual_clue",
    ]
    explanation: str


class MissedClueEvaluation(BaseModel):
    evidence_id: str
    evidence_title: str
    explanation: str


class AccuseResponse(BaseModel):
    case_id: str
    case_title: str
    detective_name: str
    signed_at: str
    verdict_banner: str
    correct_culprit: bool
    total_score: int
    culprit_score: int
    evidence_score: int
    reasoning_score: int
    accused_suspect_id: str
    accused_suspect_name: str
    true_culprit_id: str
    true_culprit_name: str
    true_motive: str
    true_method: str
    clues_proved: list[ClueEvaluation]
    clues_missed: list[MissedClueEvaluation]
    summary_statement: str
    detective_rank: str = "Field Detective"
    chief_inspector_review: str = ""


def to_public_evidence(ev: EvidenceItem) -> PublicEvidence:
    """Project one EvidenceItem into its strictly player-safe PublicEvidence view."""
    return PublicEvidence(
        id=ev.id,
        title=ev.title,
        description=ev.description,
        found_at=ev.found_at,
        category=ev.category,
        initially_unlocked=ev.initially_unlocked,
        discovery_note=ev.discovery_note,
    )


def build_locked_leads(
    truth: CaseTruth,
    unlocked_set: set[str],
    unlocked_suspect_set: Optional[set[str]] = None,
) -> list[LockedLeadView]:
    """Return player-safe locked lead placeholders without leaking title/description/guilt."""
    suspects_by_id = {s.id: s for s in truth.suspects}
    visible_suspects = (
        unlocked_suspect_set
        if unlocked_suspect_set is not None
        else {s.id for s in truth.suspects}
    )
    leads: list[LockedLeadView] = []
    for ev in truth.evidence:
        if ev.initially_unlocked or ev.id in unlocked_set:
            continue
        owner = (
            suspects_by_id.get(ev.unlocked_by_suspect_id)
            if ev.unlocked_by_suspect_id
            else None
        )
        owner_visible = owner is not None and owner.id in visible_suspects
        if owner_visible and owner is not None:
            hint = f"Press {owner.name} further or catch a lie to drop this forensic lead onto the desk."
        else:
            hint = "Continue questioning witnesses to unlock the suspect holding this forensic lead."
        leads.append(
            LockedLeadView(
                evidence_id=ev.id,
                category=ev.category,
                unlocked_by_suspect_id=owner.id if owner_visible and owner else None,
                unlocked_by_suspect_name=owner.name if owner_visible and owner else None,
                hint=hint,
            )
        )
    return leads


def to_public_suspect(
    s: SuspectTruth,
    *,
    recommended_id: Optional[str] = None,
    hidden_leads_remaining: int = 0,
    composure: int = 94,
    composure_label: str = "Composed",
    patience_pips: int = 2,
    lawyered_up: bool = False,
    visual_tell: VisualTell = "calm",
) -> PublicSuspect:
    """Project one SuspectTruth into its strictly player-safe PublicSuspect view."""
    return PublicSuspect(
        id=s.id,
        name=s.name,
        role=s.role,
        public_bio=s.public_bio,
        opening_statement=(s.opening_statement or "").strip() or s.alibi,
        avatar_archetype=s.avatar_archetype,
        is_recommended_start=(s.id == recommended_id),
        hidden_leads_remaining=hidden_leads_remaining,
        composure=composure,
        composure_label=composure_label,
        patience_pips=patience_pips,
        max_patience_pips=2,
        lawyered_up=lawyered_up,
        visual_tell=visual_tell,
    )


def _compute_verification_proof(
    truth: CaseTruth,
    case_model: Optional[str] = None,
    repair_attempts_used: int = 0,
) -> VerificationProofView:
    suspects_by_id = {s.id: s for s in truth.suspects}
    guilty_suspects = [s for s in truth.suspects if s.is_guilty]
    single_culprit_ok = (
        len(guilty_suspects) == 1 and truth.true_culprit_id == guilty_suspects[0].id
    )

    covered_links = {
        (e.contradicts_suspect_id, e.contradicts_lie_id)
        for e in truth.evidence
        if e.contradicts_suspect_id and e.contradicts_lie_id
    }
    if guilty_suspects and guilty_suspects[0].lies:
        culprit = guilty_suspects[0]
        covered_cnt = sum(
            1 for lie in culprit.lies if (culprit.id, lie.id) in covered_links
        )
        coverage_pct = round(100 * covered_cnt / len(culprit.lies))
    else:
        coverage_pct = 0 if single_culprit_ok else 0

    acyclic_ok = True
    for s in truth.suspects:
        if s.initially_available:
            continue
        seen = {s.id}
        curr_id = (s.unlocked_by_suspect_id or "").strip()
        while curr_id and curr_id in suspects_by_id:
            if curr_id in seen:
                acyclic_ok = False
                break
            seen.add(curr_id)
            curr = suspects_by_id[curr_id]
            if curr.initially_available:
                break
            curr_id = (curr.unlocked_by_suspect_id or "").strip()
        if not acyclic_ok:
            break

    return VerificationProofView(
        solver_passed=bool(single_culprit_ok and acyclic_ok and coverage_pct == 100),
        repair_attempts_used=max(0, int(repair_attempts_used or 0)),
        single_culprit_verified=single_culprit_ok,
        acyclic_unlock_dag_verified=acyclic_ok,
        contradiction_coverage_pct=coverage_pct,
        case_model=case_model or "gemini-4-neon",
    )


def to_public_case_view(
    case_id: str,
    truth: CaseTruth,
    detective_name: str = "Detective",
    generation_ms: Optional[int] = None,
    closed: bool = False,
    unlocked_evidence_ids: Optional[set[str]] = None,
    suspect_composure: Optional[dict[str, tuple[int, str]]] = None,
    unlocked_suspect_ids: Optional[set[str]] = None,
    suspect_states: Optional[dict[str, dict[str, Any]]] = None,
    case_model: Optional[str] = None,
    repair_attempts_used: int = 0,
) -> PublicCaseView:
    """Project full CaseTruth into a strictly player-safe view with no secrets or guilt fields."""
    if unlocked_evidence_ids is None:
        unlocked_set = {e.id for e in truth.evidence if e.initially_unlocked}
    else:
        unlocked_set = {
            e.id
            for e in truth.evidence
            if e.initially_unlocked or e.id in unlocked_evidence_ids
        }

    recommended_id = truth.recommended_first_suspect_id
    if not recommended_id and truth.suspects:
        recommended_id = truth.suspects[0].id

    if unlocked_suspect_ids is None:
        unlocked_suspect_set = {s.id for s in truth.suspects if s.initially_available}
        if not unlocked_suspect_set and recommended_id:
            unlocked_suspect_set = {recommended_id}
    else:
        unlocked_suspect_set = {
            s.id
            for s in truth.suspects
            if s.initially_available or s.id in unlocked_suspect_ids
        }
        if not unlocked_suspect_set and recommended_id:
            unlocked_suspect_set = {recommended_id}

    locked_leads = build_locked_leads(truth, unlocked_set, unlocked_suspect_set)
    remaining_by_suspect: dict[str, int] = {}
    for ev in truth.evidence:
        if not ev.initially_unlocked and ev.id not in unlocked_set and ev.unlocked_by_suspect_id:
            remaining_by_suspect[ev.unlocked_by_suspect_id] = (
                remaining_by_suspect.get(ev.unlocked_by_suspect_id, 0) + 1
            )

    composure_map = suspect_composure or {}
    state_map = suspect_states or {}

    public_suspects: list[PublicSuspect] = []
    for s in truth.suspects:
        if s.id not in unlocked_suspect_set:
            continue
        st = state_map.get(s.id, {})
        comp_tuple = composure_map.get(s.id, (94, "Composed"))
        public_suspects.append(
            to_public_suspect(
                s,
                recommended_id=recommended_id,
                hidden_leads_remaining=remaining_by_suspect.get(s.id, 0),
                composure=comp_tuple[0],
                composure_label=comp_tuple[1],
                patience_pips=int(st.get("patience_pips", 2)),
                lawyered_up=bool(st.get("lawyered_up", False)),
                visual_tell=st.get("visual_tell") or ("lawyered_up" if st.get("lawyered_up") else "calm"),
            )
        )

    return PublicCaseView(
        case_id=case_id,
        title=truth.title,
        hook_line=truth.hook_line or truth.crime_summary,
        setting=truth.setting,
        victim_name=truth.victim_name,
        victim_background=truth.victim_background,
        crime_summary=truth.crime_summary,
        timeline=list(truth.timeline),
        suspects=public_suspects,
        evidence=[
            to_public_evidence(e)
            for e in truth.evidence
            if e.initially_unlocked or e.id in unlocked_set
        ],
        locked_leads=locked_leads,
        total_evidence_count=len(truth.evidence),
        locked_suspects_count=max(0, len(truth.suspects) - len(public_suspects)),
        total_suspects_count=len(truth.suspects),
        recommended_first_suspect_id=recommended_id,
        detective_name=detective_name or "Detective",
        generation_ms=generation_ms,
        closed=closed,
        verification_proof=_compute_verification_proof(
            truth,
            case_model=case_model,
            repair_attempts_used=repair_attempts_used,
        ),
    )
