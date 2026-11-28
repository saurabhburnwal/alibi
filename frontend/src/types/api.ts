export type VisualTell =
  | "calm"
  | "eye_dart"
  | "hand_tremor"
  | "sweat_nervous"
  | "defensive_glare"
  | "rattled_crack"
  | "lawyered_up";

export type DeductionStatus = "" | "prime" | "suspect" | "cleared";

export interface TimelineEvent {
  time: string;
  description: string;
}

export interface PublicSuspect {
  id: string;
  name: string;
  role: string;
  public_bio: string;
  opening_statement: string;
  avatar_archetype: string;
  is_recommended_start: boolean;
  hidden_leads_remaining: number;
  composure: number;
  composure_label: string;
  patience_pips: number;
  max_patience_pips: number;
  lawyered_up: boolean;
  visual_tell: VisualTell;
}

export interface PublicEvidence {
  id: string;
  title: string;
  description: string;
  found_at: string;
  category: string;
  initially_unlocked: boolean;
  discovery_note: string;
}

export interface LockedLeadView {
  evidence_id: string;
  category: string;
  unlocked_by_suspect_id: string | null;
  unlocked_by_suspect_name: string | null;
  hint: string;
}

export interface VerificationProofView {
  solver_passed: boolean;
  repair_attempts_used: number;
  single_culprit_verified: boolean;
  acyclic_unlock_dag_verified: boolean;
  contradiction_coverage_pct: number;
  epistemic_isolation_active: boolean;
  verbatim_quote_guard_active: boolean;
  decisions_gate_threshold: number;
  case_model: string;
  suspect_model: string;
  decisions_model: string;
}

export interface PublicCaseView {
  case_id: string;
  title: string;
  hook_line: string;
  setting: string;
  victim_name: string;
  victim_background: string;
  crime_summary: string;
  timeline: TimelineEvent[];
  suspects: PublicSuspect[];
  evidence: PublicEvidence[];
  locked_leads: LockedLeadView[];
  total_evidence_count: number;
  locked_suspects_count: number;
  total_suspects_count: number;
  recommended_first_suspect_id: string | null;
  detective_name: string;
  generation_ms: number | null;
  closed: boolean;
  verification_proof: VerificationProofView;
}

export interface RecentCaseSummary {
  case_id: string;
  title: string;
  hook_line: string;
  victim_name: string;
  setting: string;
  detective_name: string;
  closed: boolean;
  suspect_count: number;
  total_evidence_count: number;
}

export interface TranscriptTurnView {
  turn_number: number;
  entry_type: "ask" | "confront";
  question?: string | null;
  pinned_quote?: string | null;
  evidence_id?: string | null;
  evidence_title?: string | null;
  outcome?: "cracked" | "held_firm" | null;
  decision_confidence?: number | null;
  visual_tell?: VisualTell | null;
  trap_type?: "contradiction" | "guilty_knowledge" | null;
  reply: string;
}

export interface CaseSessionView {
  case: PublicCaseView;
  transcripts: Record<string, TranscriptTurnView[]>;
}

export interface AskResponse {
  case_id: string;
  suspect_id: string;
  suspect_name: string;
  reply: string;
  turn_number: number;
  composure: number;
  composure_label: string;
  visual_tell: VisualTell;
  patience_pips: number;
  lawyered_up: boolean;
  newly_unlocked_evidence: PublicEvidence[];
  remaining_locked_leads: LockedLeadView[];
  newly_unlocked_suspects: PublicSuspect[];
  locked_suspects_count: number;
}

export interface ConfrontVerdictEvent {
  outcome: "cracked" | "held_firm";
  decision_confidence: number;
  trap_type: "contradiction" | "guilty_knowledge";
  patience_pips: number;
  lawyered_up: boolean;
  visual_tell: VisualTell;
}

export interface ConfrontResponse {
  case_id: string;
  suspect_id: string;
  suspect_name: string;
  turn_number: number;
  pinned_quote: string;
  evidence_id: string;
  evidence_title: string;
  outcome: "cracked" | "held_firm";
  decision_confidence: number;
  reply: string;
  composure: number;
  composure_label: string;
  visual_tell: VisualTell;
  trap_type: "contradiction" | "guilty_knowledge";
  patience_pips: number;
  lawyered_up: boolean;
  newly_unlocked_evidence: PublicEvidence[];
  remaining_locked_leads: LockedLeadView[];
  newly_unlocked_suspects: PublicSuspect[];
  locked_suspects_count: number;
}

export interface TacticalProbesResponse {
  case_id: string;
  suspect_id: string;
  demeanor_tell: string;
  probes: string[];
  composure: number;
  composure_label: string;
}

export interface AccuseRequest {
  suspect_id: string;
  evidence_ids: string[];
  motive_theory: string;
  detective_name?: string | null;
}

export interface ClueEvaluation {
  evidence_id: string;
  evidence_title: string;
  category: "proved_culprit_lie" | "exposed_innocent_secret" | "contextual_clue";
  explanation: string;
}

export interface MissedClueEvaluation {
  evidence_id: string;
  evidence_title: string;
  explanation: string;
}

export interface AccuseResponse {
  case_id: string;
  case_title: string;
  detective_name: string;
  signed_at: string;
  verdict_banner: string;
  correct_culprit: boolean;
  total_score: number;
  culprit_score: number;
  evidence_score: number;
  reasoning_score: number;
  accused_suspect_id: string;
  accused_suspect_name: string;
  true_culprit_id: string;
  true_culprit_name: string;
  true_motive: string;
  true_method: string;
  clues_proved: ClueEvaluation[];
  clues_missed: MissedClueEvaluation[];
  summary_statement: string;
  detective_rank: string;
  chief_inspector_review: string;
}

export interface UnlockToast {
  id: string;
  kind: "suspect" | "evidence" | "subpoena";
  title: string;
  detail: string;
}
