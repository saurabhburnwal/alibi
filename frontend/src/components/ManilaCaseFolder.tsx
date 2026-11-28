import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Crosshair,
  Flame,
  FolderOpen,
  Lock,
  Pencil,
  ScrollText,
  Sparkles,
  Volume2,
  X,
  ZoomIn,
} from "lucide-react";
import type {
  DeductionStatus,
  LockedLeadView,
  PublicEvidence,
  PublicSuspect,
  TimelineEvent,
  TranscriptTurnView,
} from "../types/api";
import {
  getArchetypeFallbackSrc,
  getEvidenceArtifactImage,
} from "../lib/portraits";
import {
  findMentionedSuspectNames,
  splitIntoPinnableSentences,
} from "../lib/sentences";
import { EvidenceThumbnail } from "./EvidenceThumbnail";
import {
  BinderRingsColumn,
  BrassBulldogClip,
  RubberStamp,
  WirePaperclip,
} from "./NoirPaperHardware";

export type FolderMode = "minimised" | "side" | "center";
export type SideFolderTab = "exhibits" | "transcript" | "conflicts";
type CenterRightTab = "analysis" | "exhibits" | "timeline";

const TILT_PATTERN = ["-rotate-1", "rotate-1", "rotate-[0.6deg]", "-rotate-[0.8deg]"];

interface ManilaCaseFolderProps {
  mode: FolderMode;
  inlineMobile?: boolean;
  initialSideTab?: SideFolderTab;
  caseTitle: string;
  caseId: string;
  suspect: PublicSuspect;
  allSuspects: PublicSuspect[];
  detectiveName: string;
  turns: TranscriptTurnView[];
  evidence: PublicEvidence[];
  lockedLeads: LockedLeadView[];
  totalEvidenceCount: number;
  timeline: TimelineEvent[];
  portraitSrc?: string;
  demeanorCue?: string | null;
  deductionStatus?: DeductionStatus;
  pinnedQuote: string | null;
  pinnedSuspectId: string | null;
  selectedEvidenceId: string | null;
  freshEvidenceIds: string[];
  testedEvidenceIds: string[];
  provenEvidenceIds: string[];
  tutorialHighlightSentence?: string | null;
  tutorialHighlightEvidenceId?: string | null;
  tutorialHighlightConfrontBtn?: boolean;
  busy: boolean;
  onChangeMode: (mode: FolderMode) => void;
  onPinQuote: (sentence: string) => void;
  onClearPin: () => void;
  onToggleEvidence: (evidenceId: string) => void;
  onConfront: () => void;
  onSpeakText: (text: string) => void;
}

function summarizeClaim(text: string, max = 140): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function ManilaCaseFolder({
  mode,
  inlineMobile = false,
  initialSideTab = "exhibits",
  caseTitle,
  caseId,
  suspect,
  allSuspects,
  detectiveName,
  turns,
  evidence,
  lockedLeads,
  totalEvidenceCount,
  timeline,
  portraitSrc,
  demeanorCue,
  deductionStatus = "",
  pinnedQuote,
  pinnedSuspectId,
  selectedEvidenceId,
  freshEvidenceIds,
  testedEvidenceIds,
  provenEvidenceIds,
  tutorialHighlightSentence = null,
  tutorialHighlightEvidenceId = null,
  tutorialHighlightConfrontBtn = false,
  busy,
  onChangeMode,
  onPinQuote,
  onClearPin,
  onToggleEvidence,
  onConfront,
  onSpeakText,
}: ManilaCaseFolderProps) {
  const reducedMotion = useReducedMotion();
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<SideFolderTab>(initialSideTab);
  const [centerRightTab, setCenterRightTab] = useState<CenterRightTab>("analysis");

  useEffect(() => {
    setSideTab(initialSideTab);
  }, [initialSideTab]);

  // Keep Exhibit pairing front-and-center when a quote is pinned without a selected clue
  useEffect(() => {
    if (mode === "center" && pinnedQuote && !selectedEvidenceId) {
      setCenterRightTab("exhibits");
    }
  }, [mode, pinnedQuote, selectedEvidenceId]);

  const selectedEvidence = evidence.find((e) => e.id === selectedEvidenceId);
  const inspectedIndex = evidence.findIndex((e) => e.id === inspectedId);
  const inspectedItem = inspectedIndex >= 0 ? evidence[inspectedIndex] : null;
  const pinnedSuspect =
    allSuspects.find((s) => s.id === pinnedSuspectId) || suspect;
  const entryCount = turns.length + (suspect.opening_statement ? 1 : 0);

  const crackedTurns = turns.filter(
    (t) => t.entry_type === "confront" && t.outcome === "cracked"
  );
  const latestCracked =
    crackedTurns.length > 0 ? crackedTurns[crackedTurns.length - 1] : null;

  const cleanDemeanorNote = (demeanorCue || "")
    .replace(/^\[|\]$/g, "")
    .trim();

  const spotlightEvidence =
    selectedEvidence ||
    (latestCracked?.evidence_id
      ? evidence.find((e) => e.id === latestCracked.evidence_id)
      : undefined) ||
    evidence.find((e) => provenEvidenceIds.includes(e.id)) ||
    evidence[0] ||
    null;

  const linkedExhibits = (() => {
    const matched = crackedTurns
      .map((t) => evidence.find((e) => e.id === t.evidence_id))
      .filter((e): e is PublicEvidence => Boolean(e));
    if (matched.length > 0) return matched;
    return evidence.slice(0, 2);
  })();

  const suspectChairIdx = Math.max(
    0,
    allSuspects.findIndex((s) => s.id === suspect.id)
  );
  const resolvedPortrait =
    portraitSrc || getArchetypeFallbackSrc(suspect, suspectChairIdx);

  const renderTranscriptSentences = (text: string) => {
    const sentences = splitIntoPinnableSentences(text);
    return (
      <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 font-serif text-[15.5px] leading-relaxed text-ink">
        {sentences.map((sentence, idx) => {
          const isPinned =
            pinnedQuote === sentence && pinnedSuspectId === suspect.id;
          const isTutorialTarget = Boolean(
            tutorialHighlightSentence &&
              sentence
                .toLowerCase()
                .includes(tutorialHighlightSentence.slice(0, 22).toLowerCase())
          );
          const mentioned = findMentionedSuspectNames(
            sentence,
            allSuspects,
            suspect.id
          );
          return (
            <button
              key={`${idx}-${sentence.slice(0, 18)}`}
              type="button"
              onClick={() => onPinQuote(sentence)}
              title="Click line to mark with grease pencil"
              className={`cursor-pointer rounded-[2px] px-1 py-0.5 text-left transition ${
                isPinned
                  ? "bg-oxblood text-white underline decoration-gold-bright underline-offset-2"
                  : isTutorialTarget
                    ? "ring-2 ring-emerald-500 bg-emerald-900 text-white font-bold"
                    : mentioned.length > 0
                      ? "border-b-2 border-dotted border-oxblood/70 hover:bg-oxblood/15"
                      : "border-b border-dashed border-ink/25 hover:border-oxblood hover:bg-oxblood/12"
              }`}
            >
              {isTutorialTarget ? `★ ${sentence}` : sentence}
            </button>
          );
        })}
      </div>
    );
  };

  const pinnedBarNode = pinnedQuote && pinnedSuspect && (
    <div
      id="pinned-quote-bar"
      aria-live="polite"
      className="sticky top-0 z-50 border-b-2 border-oxblood-border bg-obsidian px-4 py-3 text-parchment shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-xs font-bold text-oxblood-border uppercase">
          <Crosshair className="h-3.5 w-3.5" />
          Challenging {pinnedSuspect.name} ({pinnedSuspect.patience_pips}/2)
        </div>
        <button
          type="button"
          onClick={onClearPin}
          className="inline-flex items-center gap-1 font-mono text-xs text-parchment-muted hover:text-parchment cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      <blockquote className="mt-1.5 border-l-3 border-oxblood-border bg-oxblood/22 px-3 py-1.5 font-serif text-base italic text-white">
        &ldquo;{pinnedQuote}&rdquo;
      </blockquote>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs text-gold-bright">
          {selectedEvidence
            ? `Paired: ${selectedEvidence.title}`
            : mode === "side"
              ? "Switch to Exhibits & pair an exhibit ↓"
              : "Click any exhibit on the right page to pair →"}
        </span>
        <button
          type="button"
          id="confront-submit-btn"
          disabled={!selectedEvidence || busy}
          onClick={onConfront}
          className={`inline-flex items-center gap-1.5 border px-4 py-1.5 font-mono text-xs font-bold tracking-wider text-white uppercase shadow-md transition disabled:opacity-40 cursor-pointer ${
            tutorialHighlightConfrontBtn
              ? "border-emerald-300 bg-emerald-600 ring-2 ring-emerald-400 shadow-[0_0_22px_rgba(16,185,129,0.75)] animate-pulse hover:bg-emerald-500"
              : "border-oxblood-border bg-oxblood hover:bg-oxblood-bright"
          }`}
        >
          <Flame className="h-3.5 w-3.5" />
          {busy
            ? "Challenging..."
            : tutorialHighlightConfrontBtn
              ? "★ Present Proof"
              : "Present Proof"}
        </button>
      </div>
    </div>
  );

  const transcriptEntriesNode = (
    <div className="space-y-3 p-4">
      {suspect.opening_statement && (
        <div className="parchment-dossier rounded-[2px] p-3.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold tracking-wider text-oxblood uppercase">
              <span className="bg-[#23190f] px-1.5 py-0.5 text-[10px] text-[#f4eee1]">
                TURN 0
              </span>
              Signed Arrival Statement
            </span>
            <button
              type="button"
              onClick={() => onSpeakText(suspect.opening_statement)}
              className="p-1 text-ink-muted hover:text-oxblood cursor-pointer"
              title="Play voice"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>
          {renderTranscriptSentences(suspect.opening_statement)}
        </div>
      )}

      {turns.map((turn) => (
        <div
          key={turn.turn_number}
          className={`parchment-dossier rounded-[2px] p-3.5 ${
            turn.entry_type === "confront" && turn.outcome === "cracked"
              ? "border-oxblood/50"
              : ""
          }`}
        >
          {turn.entry_type === "confront" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="bg-oxblood px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                  Confrontation • Turn {turn.turn_number}
                </span>
                <span className="font-mono text-[11px] font-bold text-oxblood uppercase">
                  {turn.outcome === "cracked" ? "Contradiction Exposed" : "Held Firm"}
                  {typeof turn.decision_confidence === "number"
                    ? ` (${Math.round(turn.decision_confidence * 100)}%)`
                    : ""}
                </span>
              </div>
              <blockquote className="border-l-2 border-oxblood bg-oxblood/10 px-3 py-1.5 font-serif text-[14.5px] italic text-ink">
                &ldquo;{turn.pinned_quote}&rdquo;{" "}
                <span className="font-mono text-[11px] not-italic font-bold text-oxblood">
                  [{turn.evidence_title || turn.evidence_id}]
                </span>
              </blockquote>
              {renderTranscriptSentences(turn.reply)}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-[#23190f] px-1.5 py-0.5 text-[10px] font-bold text-[#f4eee1]">
                    TURN {turn.turn_number}
                  </span>
                  <strong className="text-oxblood uppercase">{detectiveName}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onSpeakText(turn.reply)}
                  className="p-1 text-ink-muted hover:text-oxblood cursor-pointer"
                  title="Play voice"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
              <p className="font-serif text-[14.5px] italic text-ink-muted">
                &ldquo;{turn.question}&rdquo;
              </p>
              {renderTranscriptSentences(turn.reply)}
            </div>
          )}
        </div>
      ))}
    </div>
  );

  const magnifierNode = (
    <AnimatePresence>
      {inspectedItem && (
        <motion.div
          key={inspectedItem.id}
          initial={reducedMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className="border-b-2 border-oxblood bg-obsidian/92 p-3.5"
        >
          {(() => {
            const art = getEvidenceArtifactImage(
              inspectedItem.category,
              Math.max(0, inspectedIndex)
            );
            const isSelected = selectedEvidenceId === inspectedItem.id;
            return (
              <div className="parchment-dossier p-3.5">
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-[11px] font-bold text-oxblood uppercase">
                      Forensic Magnifier • {art.artifactKind}
                    </span>
                    <h3 className="font-serif text-lg font-bold text-ink">
                      {inspectedItem.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedId(null)}
                    className="border border-paper-border bg-paper-dark px-2.5 py-1 font-mono text-[11px] font-bold text-ink hover:bg-white cursor-pointer"
                  >
                    Close Zoom
                  </button>
                </div>

                <div className="relative mb-2.5 h-36 overflow-hidden border border-paper-border bg-obsidian">
                  <EvidenceThumbnail
                    caseId={caseId}
                    evidence={inspectedItem}
                    index={Math.max(0, inspectedIndex)}
                  />
                  <div className="absolute right-2 bottom-2 z-30 bg-obsidian/90 px-2 py-0.5 font-mono text-[11px] font-bold text-gold-bright uppercase">
                    {inspectedItem.found_at}
                  </div>
                </div>

                <p className="font-serif text-[15px] leading-relaxed text-ink">
                  {inspectedItem.description}
                </p>
                {inspectedItem.discovery_note && (
                  <p className="mt-2 border-l-2 border-oxblood bg-paper-dark/65 px-3 py-1 font-serif text-sm italic text-ink">
                    {inspectedItem.discovery_note}
                  </p>
                )}

                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onToggleEvidence(inspectedItem.id)}
                    className={`border px-4 py-1.5 font-mono text-xs font-bold uppercase cursor-pointer ${
                      isSelected
                        ? "border-oxblood bg-oxblood text-white"
                        : "border-ink bg-ink text-parchment hover:bg-oxblood hover:border-oxblood"
                    }`}
                  >
                    {isSelected ? "Paired Exhibit" : "Pair This Exhibit"}
                  </button>
                </div>
              </div>
            );
          })()}
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderExhibitsGrid = (columns: 1 | 2) => (
    <div className="space-y-4 p-4">
      <div className={`grid gap-4 ${columns === 2 ? "sm:grid-cols-2" : "grid-cols-1"}`}>
        {evidence.map((ev, idx) => {
          const isSelected = selectedEvidenceId === ev.id;
          const isFresh = freshEvidenceIds.includes(ev.id);
          const isProven = provenEvidenceIds.includes(ev.id);
          const isTested = testedEvidenceIds.includes(ev.id);
          const isTutorialClue = tutorialHighlightEvidenceId === ev.id;

          return (
            <motion.article
              key={ev.id}
              initial={
                isFresh && !reducedMotion
                  ? { opacity: 0, y: -12, scale: 0.96 }
                  : false
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className={`polaroid-card relative flex flex-col justify-between p-2.5 transition ${
                columns === 2
                  ? TILT_PATTERN[idx % TILT_PATTERN.length]
                  : idx % 2 === 0
                    ? "-rotate-[0.4deg]"
                    : "rotate-[0.4deg]"
              } ${
                isSelected
                  ? "ring-3 ring-oxblood scale-[1.01]"
                  : isTutorialClue
                    ? "ring-3 ring-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.55)] scale-[1.01]"
                    : "hover:scale-[1.01]"
              }`}
            >
              <WirePaperclip
                size="sm"
                className="pointer-events-none absolute -top-2.5 right-4 z-30 rotate-3"
              />
              <div>
                <div className="relative h-28 overflow-hidden border border-paper-border bg-obsidian">
                  <EvidenceThumbnail caseId={caseId} evidence={ev} index={idx} />
                  <span className="absolute top-1.5 left-1.5 z-30 bg-obsidian/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold-bright uppercase">
                    E-{String(idx + 1).padStart(2, "0")}
                  </span>
                  {isProven ? (
                    <span className="absolute top-1.5 right-1.5 z-30 inline-flex items-center gap-1 bg-oxblood px-1.5 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                      <CheckCircle2 className="h-3 w-3" />
                      Proved
                    </span>
                  ) : isFresh ? (
                    <span className="absolute top-1.5 right-1.5 z-30 inline-flex items-center gap-1 bg-obsidian/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold-bright uppercase">
                      <Sparkles className="h-3 w-3" />
                      New
                    </span>
                  ) : isTested ? (
                    <span className="absolute top-1.5 right-1.5 z-30 bg-paper-dark px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink uppercase">
                      Tested
                    </span>
                  ) : null}
                </div>

                <h3 className="mt-2 font-hand text-[21px] font-bold leading-tight text-ink">
                  {ev.title}
                </h3>
                <div className="font-mono text-[10px] font-bold text-oxblood uppercase">
                  {ev.found_at}
                </div>
                <p className="mt-1 font-serif text-sm leading-snug text-ink-muted">
                  {ev.description}
                </p>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-paper-border pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setInspectedId((prev) => (prev === ev.id ? null : ev.id))
                  }
                  className="inline-flex items-center gap-1 border border-paper-border bg-paper-dark px-2.5 py-1 font-mono text-[11px] font-bold text-ink hover:bg-white cursor-pointer"
                >
                  <ZoomIn className="h-3 w-3 text-oxblood" />
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => onToggleEvidence(ev.id)}
                  className={`border px-2.5 py-1 font-mono text-[11px] font-bold uppercase cursor-pointer ${
                    isSelected
                      ? "border-oxblood bg-oxblood text-white"
                      : isTutorialClue
                        ? "border-emerald-300 bg-emerald-600 text-white ring-2 ring-emerald-400 animate-pulse"
                        : "border-ink bg-ink text-parchment hover:bg-oxblood hover:border-oxblood"
                  }`}
                >
                  {isSelected
                    ? "Paired"
                    : isTutorialClue
                      ? "★ Pair Clue"
                      : "Pair Clue"}
                </button>
              </div>
            </motion.article>
          );
        })}
      </div>

      {lockedLeads.length > 0 && (
        <div className="pt-2">
          <div className="mb-2 font-mono text-xs font-bold tracking-wider text-[#3d2b16] uppercase">
            Sealed Evidence Envelopes ({lockedLeads.length})
          </div>
          <div className="space-y-2">
            {lockedLeads.map((lead) => (
              <div
                key={lead.evidence_id}
                className="flex items-start gap-2.5 border border-dashed border-[#7c5e32] bg-[#cbb186]/75 p-3 text-[#22170a]"
              >
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-oxblood" />
                <div>
                  <div className="font-mono text-xs font-bold uppercase">
                    Sealed {lead.category} Packet
                  </div>
                  <p className="font-serif text-sm leading-snug">{lead.hint}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const statementConflictCardsNode = (
    <div className="space-y-2.5">
      {crackedTurns.length > 0 ? (
        crackedTurns.map((turn) => (
          <div
            key={`conflict-${turn.turn_number}`}
            className="rounded-[2px] border border-oxblood/45 bg-[#dfc5bb]/75 p-3.5 text-ink shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] font-bold text-oxblood uppercase">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                Statement Conflict
                {typeof turn.decision_confidence === "number"
                  ? ` (${Math.round(turn.decision_confidence * 100)}%)`
                  : ""}
              </span>
              <span>[{turn.evidence_title || turn.evidence_id}]</span>
            </div>

            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-[1fr_auto_1fr] sm:items-start">
              <div>
                <div className="font-mono text-[10px] font-bold tracking-wider text-[#582224] uppercase">
                  Earlier Claim (Pinned)
                </div>
                <p className="mt-0.5 font-serif text-sm italic leading-snug text-ink">
                  &ldquo;{turn.pinned_quote}&rdquo;
                </p>
              </div>
              <span className="hidden pt-3 font-mono text-xs font-extrabold text-oxblood sm:inline">
                VS
              </span>
              <div>
                <div className="font-mono text-[10px] font-bold tracking-wider text-oxblood uppercase">
                  Later Admission (Turn {turn.turn_number})
                </div>
                <p className="mt-0.5 font-serif text-sm leading-snug text-ink">
                  &ldquo;{summarizeClaim(turn.reply, 125)}&rdquo;
                </p>
              </div>
            </div>
          </div>
        ))
      ) : (
        <div className="parchment-dossier rounded-[2px] border-dashed p-3.5 text-ink">
          <div className="flex items-center gap-2 font-mono text-[11px] font-bold text-oxblood uppercase">
            <AlertTriangle className="h-3.5 w-3.5" />
            No Contradiction Exposed Yet • {suspect.name}
          </div>
          <p className="mt-1 font-serif text-sm leading-snug text-ink-muted">
            Click any questionable sentence in the interrogation transcript or live
            subtitles, pair it with a physical exhibit, and press{" "}
            <strong className="text-oxblood">Present Proof</strong> to expose a lie.
          </p>
        </div>
      )}
    </div>
  );

  const timelineSectionNode = (
    <div className="parchment-dossier rounded-[2px] p-4">
      <div className="mb-3 flex items-center justify-between border-b border-[#b09870] pb-1.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold tracking-[0.16em] text-oxblood uppercase">
          <Clock className="h-3.5 w-3.5" />
          Case Timeline
        </span>
        <span className="font-mono text-[11px] font-semibold text-ink-muted">
          {timeline.length} Events
        </span>
      </div>

      {timeline.length === 0 ? (
        <p className="font-serif text-sm italic text-ink-muted">
          No logged timestamps in dispatch summary.
        </p>
      ) : (
        <div className="relative space-y-3 pl-5">
          <span
            aria-hidden="true"
            className="absolute top-2 bottom-2 left-[7px] w-px bg-[#8f744c]"
          />
          {timeline.map((ev, idx) => (
            <div key={`${ev.time}-${idx}`} className="relative">
              <span
                aria-hidden="true"
                className="absolute -left-[18px] top-1.5 h-2.5 w-2.5 rounded-full border border-[#4a181b] bg-oxblood"
              />
              <span className="inline-block bg-[#251a10] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-gold-bright uppercase">
                {ev.time}
              </span>
              <p className="mt-0.5 font-serif text-sm leading-snug text-ink">
                {ev.description}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const investigatorNotesNode = (
    <div className="lined-note-pad rounded-[2px] p-3.5">
      <div className="mb-1.5 inline-flex items-center gap-1.5 bg-[#362819] px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.16em] text-[#f4eee1] uppercase">
        <Pencil className="h-3 w-3 text-gold-bright" />
        Investigator Notes • {suspect.name}
      </div>
      <ul className="mt-1 space-y-1 font-hand text-[20px] leading-[28px] text-[#22170c]">
        {suspect.opening_statement && (
          <li>• Alibi: &ldquo;{summarizeClaim(suspect.opening_statement, 74)}&rdquo;</li>
        )}
        {latestCracked && (
          <li>
            •{" "}
            <span className="bg-amber-300/60 px-1">
              Cracked Turn {latestCracked.turn_number} (
              {latestCracked.evidence_title}): &ldquo;
              {summarizeClaim(latestCracked.reply, 66)}&rdquo;
            </span>
          </li>
        )}
        {cleanDemeanorNote && <li>• Body tell noted: {cleanDemeanorNote}</li>}
        <li>
          • Desk Status:{" "}
          {deductionStatus
            ? deductionStatus.toUpperCase()
            : crackedTurns.length > 0
              ? "UNDER PRESSURE — check motive & accomplice links"
              : "Unmarked (click suspect Polaroid MARK to tag)"}
        </li>
      </ul>
    </div>
  );

  // Mobile Inline Flow
  if (inlineMobile) {
    return (
      <div className="w-full">
        <div className="leather-clipboard-frame relative flex w-full flex-col rounded-[4px] p-2 shadow-[0_28px_72px_rgba(0,0,0,0.92)]">
          {pinnedBarNode}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-parchment">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-gold-bright" />
              <span className="font-mono text-xs font-bold tracking-[0.16em] uppercase">
                Case File #{caseId.toUpperCase()} • {caseTitle}
              </span>
            </div>
          </div>
          <div className="parchment-dossier grid rounded-[2px]">
            <section className="flex flex-col border-b border-[#b09870]">
              <div className="border-b border-[#b09870] px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-[0.14em] text-oxblood uppercase">
                    <ScrollText className="h-4 w-4" />
                    Transcript • {suspect.name}
                  </div>
                  <span className="font-mono text-xs font-semibold text-ink-muted">
                    {entryCount} {entryCount === 1 ? "entry" : "entries"}
                  </span>
                </div>
              </div>
              {transcriptEntriesNode}
            </section>
            <section className="flex flex-col">
              <div className="border-b border-[#b09870] px-4 py-2.5">
                <span className="font-mono text-xs font-bold tracking-[0.14em] text-ink uppercase">
                  Physical Exhibits ({evidence.length} /{" "}
                  {totalEvidenceCount || evidence.length})
                </span>
              </div>
              {magnifierNode}
              {renderExhibitsGrid(1)}
            </section>
          </div>
        </div>
      </div>
    );
  }

  // Desktop 3-State Physical Case Folder (Corner Minimised -> Ref 1 Brass-Clipped Side Clipboard -> Ref 3 6-Ring Binder)
  return (
    <AnimatePresence mode="wait">
      {mode === "side" && (
        <motion.aside
          key="folder-side"
          role="complementary"
          aria-label="Docked Case Clipboard"
          initial={reducedMotion ? false : { opacity: 0, x: 36 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 28 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="fixed top-12 right-4 bottom-3 z-40 hidden w-[46vw] min-w-[420px] max-w-[690px] flex-col pt-3 md:flex"
        >
          {/* Metallic Brass Bulldog Clip centered on top */}
          <BrassBulldogClip className="pointer-events-none absolute top-0 left-1/2 z-50 -translate-x-1/2" />

          <div className="leather-clipboard-frame relative flex flex-1 flex-col overflow-hidden rounded-[6px] p-2.5 pt-4">
            {/* Stacked parchment backing sheets peeking behind main sheet */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3.5 top-4 bottom-2 translate-x-1 translate-y-1 rounded-[2px] border border-[#b49c74] bg-[#cbb58d]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3.5 top-4 bottom-2 -translate-x-0.5 translate-y-0.5 rounded-[2px] border border-[#a88e64] bg-[#d6c29d]"
            />

            {/* Main Worn Parchment Document Stack */}
            <div className="parchment-dossier relative z-10 flex flex-1 flex-col overflow-hidden rounded-[2px]">
              {/* Subtle espresso coffee-mug ring stain */}
              <div
                aria-hidden="true"
                className="coffee-ring-stain pointer-events-none absolute right-5 bottom-4 z-0 h-24 w-24 opacity-80"
              />

              {/* Clipboard Header with [← Binder], Case Title, Red Rubber Stamp & [✕] */}
              <div className="relative z-10 flex items-center justify-between gap-2 border-b border-[#b09870] px-4 pb-2.5 pt-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    id="folder-center-toggle-btn"
                    onClick={() => onChangeMode("center")}
                    title="Expand to 2-Page Investigator Binder"
                    className="inline-flex shrink-0 items-center gap-1 border border-[#745930] bg-[#dfc89e] px-2.5 py-1 font-mono text-[11px] font-bold text-[#1a130b] uppercase shadow-xs hover:bg-white cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Center
                  </button>
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-bold tracking-[0.16em] text-oxblood uppercase">
                      Case File #{caseId.slice(0, 6).toUpperCase()}
                    </div>
                    <h2 className="truncate font-serif text-lg font-bold leading-tight text-ink">
                      {caseTitle}
                    </h2>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <RubberStamp
                    text={crackedTurns.length > 0 ? "CONTRADICTION" : "CONFIDENTIAL"}
                    className="hidden sm:inline-block"
                  />
                  <button
                    type="button"
                    id="folder-minimise-btn"
                    onClick={() => onChangeMode("minimised")}
                    title="Minimise to Bottom-Right Corner [Esc]"
                    className="inline-flex items-center gap-1 border border-[#745930] bg-[#dfc89e] px-2 py-1 font-mono text-[11px] font-bold text-[#1a130b] uppercase shadow-xs hover:bg-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {pinnedBarNode}

              {/* 3 Physical Manila File Tabs */}
              <div className="relative z-10 flex items-end gap-1 border-b border-[#9c8258] bg-[#ceb68b]/70 px-3 pt-2 font-mono text-[11px] font-bold uppercase">
                <button
                  type="button"
                  onClick={() => setSideTab("transcript")}
                  className={`rounded-t-[3px] border-x border-t px-3 py-1.5 transition cursor-pointer ${
                    sideTab === "transcript"
                      ? "border-[#9c8258] bg-[#e9d9b9] text-oxblood shadow-xs"
                      : "border-transparent bg-[#bfa375]/75 text-[#3e2f1d] hover:bg-[#d7bf96]"
                  }`}
                >
                  Transcript ({entryCount})
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab("exhibits")}
                  className={`rounded-t-[3px] border-x border-t px-3 py-1.5 transition cursor-pointer ${
                    sideTab === "exhibits"
                      ? "border-[#9c8258] bg-[#e9d9b9] text-oxblood shadow-xs"
                      : "border-transparent bg-[#bfa375]/75 text-[#3e2f1d] hover:bg-[#d7bf96]"
                  }`}
                >
                  Exhibits ({evidence.length}/{totalEvidenceCount || evidence.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab("conflicts")}
                  className={`rounded-t-[3px] border-x border-t px-3 py-1.5 transition cursor-pointer ${
                    sideTab === "conflicts"
                      ? "border-[#9c8258] bg-[#e9d9b9] text-oxblood shadow-xs"
                      : "border-transparent bg-[#bfa375]/75 text-[#3e2f1d] hover:bg-[#d7bf96]"
                  }`}
                >
                  Conflicts ({crackedTurns.length})
                </button>
              </div>

              {/* Tab Content Body */}
              <div className="relative z-10 flex-1 overflow-y-auto">
                {sideTab === "transcript" && (
                  <div className="grid gap-3 p-3.5 lg:grid-cols-[1fr_186px]">
                    <div className="space-y-3">
                      {suspect.opening_statement && (
                        <div className="parchment-dossier rounded-[2px] p-3.5">
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold tracking-wider text-oxblood uppercase">
                              Signed Arrival • Turn 0
                            </span>
                            <button
                              type="button"
                              onClick={() => onSpeakText(suspect.opening_statement)}
                              className="p-0.5 text-ink-muted hover:text-oxblood cursor-pointer"
                              title="Play voice"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {renderTranscriptSentences(suspect.opening_statement)}
                        </div>
                      )}

                      {turns.map((turn) => (
                        <div
                          key={turn.turn_number}
                          className="parchment-dossier rounded-[2px] p-3.5"
                        >
                          {turn.entry_type === "confront" ? (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="bg-oxblood px-1.5 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                                  Confrontation • T{turn.turn_number}
                                </span>
                                <span className="font-mono text-[10px] font-bold text-oxblood uppercase">
                                  {turn.outcome === "cracked"
                                    ? "Contradiction"
                                    : "Held Firm"}
                                </span>
                              </div>
                              <blockquote className="border-l-2 border-oxblood bg-oxblood/10 px-2.5 py-1 font-serif text-sm italic text-ink">
                                &ldquo;{turn.pinned_quote}&rdquo;{" "}
                                <span className="font-mono text-[10px] not-italic font-bold text-oxblood">
                                  [{turn.evidence_title || turn.evidence_id}]
                                </span>
                              </blockquote>
                              {renderTranscriptSentences(turn.reply)}
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between font-mono text-[10px] text-ink-muted">
                                <span>
                                  <strong className="text-oxblood uppercase">
                                    {detectiveName}
                                  </strong>{" "}
                                  • Turn {turn.turn_number}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onSpeakText(turn.reply)}
                                  className="p-0.5 text-ink-muted hover:text-oxblood cursor-pointer"
                                  title="Play voice"
                                >
                                  <Volume2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <p className="font-serif text-sm italic text-ink-muted">
                                &ldquo;{turn.question}&rdquo;
                              </p>
                              {renderTranscriptSentences(turn.reply)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Right Mixed-Media Rail (Paperclipped Polaroid + Torn Yellow Note) */}
                    <div className="flex flex-col gap-3.5">
                      {spotlightEvidence && (
                        <div className="polaroid-card relative rotate-[1.4deg] p-2 pb-2.5">
                          <WirePaperclip
                            size="sm"
                            className="pointer-events-none absolute -top-2.5 right-3 z-20 rotate-6"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setSideTab("exhibits");
                              setInspectedId(spotlightEvidence.id);
                            }}
                            className="block w-full text-left cursor-pointer"
                          >
                            <div className="relative h-24 overflow-hidden border border-paper-border bg-obsidian">
                              <EvidenceThumbnail
                                caseId={caseId}
                                evidence={spotlightEvidence}
                                index={Math.max(
                                  0,
                                  evidence.findIndex((e) => e.id === spotlightEvidence.id)
                                )}
                              />
                            </div>
                            <p className="mt-1.5 font-hand text-[19px] font-bold leading-tight text-ink">
                              {spotlightEvidence.title}
                            </p>
                            <span className="block font-mono text-[9px] font-semibold text-oxblood uppercase">
                              {spotlightEvidence.found_at}
                            </span>
                          </button>
                        </div>
                      )}

                      <div className="torn-note-slip -rotate-1 p-3">
                        <div className="inline-block bg-oxblood px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                          Note
                        </div>
                        <p className="mt-1.5 font-hand text-[19px] leading-snug text-[#261a0c]">
                          {latestCracked
                            ? `Exposed lie via ${latestCracked.evidence_title}. Watch motive & accomplice links.`
                            : cleanDemeanorNote
                              ? `${suspect.name}: ${cleanDemeanorNote}`
                              : `Click any doubtful line on the left to challenge ${suspect.name} with an exhibit.`}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {sideTab === "exhibits" && (
                  <>
                    {magnifierNode}
                    {renderExhibitsGrid(2)}
                  </>
                )}

                {sideTab === "conflicts" && (
                  <div className="space-y-4 p-4">
                    {statementConflictCardsNode}
                    {timelineSectionNode}
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.aside>
      )}

      {mode === "center" && (
        <div
          key="folder-center"
          role="dialog"
          aria-modal="true"
          aria-label="Two-Page Investigator Binder"
          className="fixed inset-0 z-40 hidden items-center justify-center bg-black/72 p-4 backdrop-blur-[2px] md:flex sm:p-6"
        >
          <div
            className="absolute inset-0"
            onClick={() => onChangeMode("minimised")}
            aria-hidden="true"
          />

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.98 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="relative z-10 flex w-full max-w-[1320px] flex-col"
          >
            {/* Top Physical Binder Tab Strip (Ref 3) */}
            <div className="mb-1.5 flex flex-wrap items-end justify-between gap-2 px-2">
              <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-[0.14em] text-gold-bright uppercase">
                <FolderOpen className="h-4 w-4" />
                <span>
                  Case #{caseId.slice(0, 6).toUpperCase()} • {caseTitle}
                </span>
              </div>

              {/* Center Physical File Tabs */}
              <div className="flex items-end gap-1.5 font-mono text-xs font-bold uppercase">
                <button
                  type="button"
                  onClick={() => setCenterRightTab("analysis")}
                  className={`rounded-t-[4px] border px-4 py-1.5 transition cursor-pointer ${
                    centerRightTab === "analysis"
                      ? "border-gold/70 bg-oxblood text-white shadow-md"
                      : "border-white/15 bg-[#191612]/92 text-parchment-muted hover:text-gold-bright"
                  }`}
                >
                  Analysis &amp; Notes
                </button>
                <button
                  type="button"
                  onClick={() => setCenterRightTab("exhibits")}
                  className={`rounded-t-[4px] border px-4 py-1.5 transition cursor-pointer ${
                    centerRightTab === "exhibits"
                      ? "border-gold/70 bg-oxblood text-white shadow-md"
                      : "border-white/15 bg-[#191612]/92 text-parchment-muted hover:text-gold-bright"
                  }`}
                >
                  Exhibits ({evidence.length}/{totalEvidenceCount || evidence.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCenterRightTab("timeline")}
                  className={`rounded-t-[4px] border px-4 py-1.5 transition cursor-pointer ${
                    centerRightTab === "timeline"
                      ? "border-gold/70 bg-oxblood text-white shadow-md"
                      : "border-white/15 bg-[#191612]/92 text-parchment-muted hover:text-gold-bright"
                  }`}
                >
                  Timeline ({timeline.length})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  id="folder-center-toggle-btn"
                  onClick={() => onChangeMode("side")}
                  title="Dock Clipboard to Right Side"
                  className="inline-flex items-center gap-1 rounded-[3px] border border-gold/50 bg-[#1a1510]/95 px-3 py-1 font-mono text-xs font-bold text-gold-bright uppercase hover:bg-gold hover:text-obsidian cursor-pointer"
                >
                  Side
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  id="folder-minimise-btn"
                  onClick={() => onChangeMode("minimised")}
                  aria-label="Minimise Case Folder"
                  className="inline-flex items-center gap-1 rounded-[3px] border border-white/25 bg-[#151311]/95 px-3 py-1 font-mono text-xs font-bold text-parchment uppercase hover:border-oxblood-border hover:bg-oxblood cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Close File
                </button>
              </div>
            </div>

            {/* 2-Page 6-Ring Leather Investigator Binder */}
            <div className="leather-binder-frame grid h-[82vh] w-full grid-cols-[1fr_44px_1fr] overflow-hidden rounded-[8px] p-3">
              {/* LEFT PAGE: Witness Mugshot + Pencil Behavioral Note + Transcript */}
              <section className="parchment-dossier relative flex flex-col overflow-hidden rounded-l-[2px] shadow-[inset_-14px_0_24px_rgba(62,40,14,0.2)]">
                <div
                  aria-hidden="true"
                  className="coffee-ring-stain pointer-events-none absolute left-4 bottom-3 z-0 h-28 w-28 opacity-75"
                />

                {pinnedBarNode}

                {/* Witness Mugshot Profile Card (Ref 3 & Ref 2) */}
                <div className="relative z-10 flex items-start gap-3.5 border-b border-[#b09870] px-5 py-3.5">
                  <div className="polaroid-card relative w-[84px] shrink-0 -rotate-2 p-1.5 pb-2">
                    <WirePaperclip
                      size="sm"
                      className="pointer-events-none absolute -top-2.5 left-2 z-20 -rotate-6"
                    />
                    <div className="h-[68px] w-full overflow-hidden border border-paper-border bg-obsidian">
                      <img
                        src={resolvedPortrait}
                        alt={suspect.name}
                        style={{ objectPosition: "36% 24%" }}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-serif text-xl font-bold leading-tight text-ink">
                          {suspect.name}
                        </h2>
                        <div className="font-mono text-[10px] font-bold tracking-wider text-oxblood uppercase">
                          {suspect.role}
                        </div>
                      </div>
                      <span className="bg-[#251a10] px-2 py-0.5 font-mono text-[10px] font-bold text-gold-bright uppercase">
                        Composure {suspect.composure}%
                      </span>
                    </div>

                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#b89f74]">
                      <div
                        className={`h-full transition-all duration-300 ${
                          suspect.composure < 35
                            ? "bg-oxblood"
                            : suspect.composure < 65
                              ? "bg-amber-700"
                              : "bg-[#3d5c3a]"
                        }`}
                        style={{ width: `${Math.max(4, Math.min(100, suspect.composure))}%` }}
                      />
                    </div>

                    {cleanDemeanorNote && (
                      <p className="mt-1.5 font-hand text-[19px] leading-tight text-[#332312]">
                        ✎ {cleanDemeanorNote}
                      </p>
                    )}
                  </div>
                </div>

                <div className="relative z-10 flex items-center justify-between border-b border-[#b09870] px-5 py-1.5 font-mono text-[10px] font-bold tracking-[0.16em] text-ink-muted uppercase">
                  <span>Interrogation Transcript • Click Any Line To Challenge</span>
                  <span>{entryCount} Entries</span>
                </div>

                <div className="relative z-10 flex-1 overflow-y-auto">
                  {transcriptEntriesNode}
                </div>
              </section>

              {/* CENTER SPINE: 6 Brass Binder Rings */}
              <BinderRingsColumn />

              {/* RIGHT PAGE: Analysis Stamp + Statement Conflict + Exhibits / Timeline / Lined Notes */}
              <section className="parchment-dossier relative flex flex-col overflow-hidden rounded-r-[2px] shadow-[inset_14px_0_24px_rgba(62,40,14,0.2)]">
                <div className="relative z-10 flex items-center justify-between border-b border-[#b09870] px-5 py-2.5">
                  <span className="bg-[#342618] px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-[0.2em] text-[#f4eee1] uppercase">
                    {centerRightTab === "analysis"
                      ? "Analysis & Conflicts"
                      : centerRightTab === "exhibits"
                        ? "Forensic Exhibits"
                        : "Timeline & Notes"}
                  </span>
                  <RubberStamp
                    text={
                      crackedTurns.length > 0 ? "CONTRADICTION FOUND" : "ACTIVE DOSSIER"
                    }
                  />
                </div>

                {magnifierNode}

                <div className="relative z-10 flex-1 space-y-4 overflow-y-auto p-5">
                  {centerRightTab === "analysis" && (
                    <>
                      {statementConflictCardsNode}

                      <div>
                        <div className="mb-2 flex items-center justify-between">
                          <span className="font-mono text-[11px] font-bold tracking-[0.14em] text-ink uppercase">
                            Linked Evidence ({linkedExhibits.length} of {evidence.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setCenterRightTab("exhibits")}
                            className="font-mono text-[11px] font-bold text-oxblood underline underline-offset-2 hover:text-ink cursor-pointer"
                          >
                            All Exhibits →
                          </button>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          {linkedExhibits.map((ev, idx) => {
                            const isSelected = selectedEvidenceId === ev.id;
                            return (
                              <div
                                key={`linked-${ev.id}`}
                                className={`polaroid-card relative flex flex-col justify-between p-2.5 ${
                                  idx % 2 === 0 ? "-rotate-[0.6deg]" : "rotate-[0.8deg]"
                                } ${isSelected ? "ring-2 ring-oxblood" : ""}`}
                              >
                                <WirePaperclip
                                  size="sm"
                                  className="pointer-events-none absolute -top-2.5 right-3 z-20 rotate-3"
                                />
                                <div>
                                  <div className="relative h-24 overflow-hidden border border-paper-border bg-obsidian">
                                    <EvidenceThumbnail
                                      caseId={caseId}
                                      evidence={ev}
                                      index={Math.max(
                                        0,
                                        evidence.findIndex((item) => item.id === ev.id)
                                      )}
                                    />
                                  </div>
                                  <h4 className="mt-1.5 font-hand text-[20px] font-bold leading-tight text-ink">
                                    {ev.title}
                                  </h4>
                                  <p className="mt-0.5 line-clamp-2 font-serif text-xs leading-snug text-ink-muted">
                                    {ev.description}
                                  </p>
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInspectedId((prev) =>
                                        prev === ev.id ? null : ev.id
                                      )
                                    }
                                    className="border border-paper-border bg-paper-dark px-2 py-0.5 font-mono text-[10px] font-bold text-ink uppercase hover:bg-white cursor-pointer"
                                  >
                                    Inspect
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onToggleEvidence(ev.id)}
                                    className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                                      isSelected
                                        ? "border-oxblood bg-oxblood text-white"
                                        : "border-ink bg-ink text-parchment hover:bg-oxblood"
                                    }`}
                                  >
                                    {isSelected ? "Paired" : "Pair Clue"}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {investigatorNotesNode}
                    </>
                  )}

                  {centerRightTab === "exhibits" && renderExhibitsGrid(2)}

                  {centerRightTab === "timeline" && (
                    <>
                      {timelineSectionNode}
                      {investigatorNotesNode}
                    </>
                  )}
                </div>
              </section>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
