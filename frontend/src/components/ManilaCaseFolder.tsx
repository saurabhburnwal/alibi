import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  CheckCircle2,
  Crosshair,
  Flame,
  FolderOpen,
  Lock,
  ScrollText,
  Sparkles,
  Volume2,
  X,
  ZoomIn,
} from "lucide-react";
import type {
  LockedLeadView,
  PublicEvidence,
  PublicSuspect,
  TranscriptTurnView,
} from "../types/api";
import { getEvidenceArtifactImage } from "../lib/portraits";
import {
  findMentionedSuspectNames,
  splitIntoPinnableSentences,
} from "../lib/sentences";

const TILT_PATTERN = ["-rotate-1", "rotate-1", "rotate-[0.6deg]", "-rotate-[0.8deg]"];

interface ManilaCaseFolderProps {
  open: boolean;
  inlineMobile?: boolean;
  caseTitle: string;
  caseId: string;
  suspect: PublicSuspect;
  allSuspects: PublicSuspect[];
  detectiveName: string;
  turns: TranscriptTurnView[];
  evidence: PublicEvidence[];
  lockedLeads: LockedLeadView[];
  totalEvidenceCount: number;
  pinnedQuote: string | null;
  pinnedSuspectId: string | null;
  selectedEvidenceId: string | null;
  freshEvidenceIds: string[];
  testedEvidenceIds: string[];
  provenEvidenceIds: string[];
  busy: boolean;
  onPinQuote: (sentence: string) => void;
  onClearPin: () => void;
  onToggleEvidence: (evidenceId: string) => void;
  onConfront: () => void;
  onSpeakText: (text: string) => void;
  onClose: () => void;
}

export function ManilaCaseFolder({
  open,
  inlineMobile = false,
  caseTitle,
  caseId,
  suspect,
  allSuspects,
  detectiveName,
  turns,
  evidence,
  lockedLeads,
  totalEvidenceCount,
  pinnedQuote,
  pinnedSuspectId,
  selectedEvidenceId,
  freshEvidenceIds,
  testedEvidenceIds,
  provenEvidenceIds,
  busy,
  onPinQuote,
  onClearPin,
  onToggleEvidence,
  onConfront,
  onSpeakText,
  onClose,
}: ManilaCaseFolderProps) {
  const reducedMotion = useReducedMotion();
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const selectedEvidence = evidence.find((e) => e.id === selectedEvidenceId);
  const inspectedItem = evidence.find((e) => e.id === inspectedId) || null;
  const pinnedSuspect =
    allSuspects.find((s) => s.id === pinnedSuspectId) || suspect;

  const renderTranscriptSentences = (text: string) => {
    const sentences = splitIntoPinnableSentences(text);
    return (
      <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 font-serif text-[16px] leading-relaxed text-ink">
        {sentences.map((sentence, idx) => {
          const isPinned =
            pinnedQuote === sentence && pinnedSuspectId === suspect.id;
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
                  : mentioned.length > 0
                    ? "border-b-2 border-dotted border-oxblood/70 hover:bg-oxblood/15"
                    : "border-b border-dashed border-ink/25 hover:border-oxblood hover:bg-oxblood/12"
              }`}
            >
              {sentence}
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
          Challenging {pinnedSuspect.name} (Patience: {pinnedSuspect.patience_pips}/2)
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
            ? `Paired Exhibit: ${selectedEvidence.title}`
            : "Click any exhibit on the right page to pair →"}
        </span>
        <button
          type="button"
          id="confront-submit-btn"
          disabled={!selectedEvidence || busy}
          onClick={onConfront}
          className="inline-flex items-center gap-1.5 border border-oxblood-border bg-oxblood px-4 py-1.5 font-mono text-xs font-bold tracking-wider text-white uppercase shadow-md transition hover:bg-oxblood-bright disabled:opacity-40 cursor-pointer"
        >
          <Flame className="h-3.5 w-3.5" />
          {busy ? "Challenging..." : "Present Proof"}
        </button>
      </div>
    </div>
  );

  const folderSpread = (
    <div className="relative flex w-full flex-col rounded-[3px] border-2 border-paper-border shadow-[0_28px_72px_rgba(0,0,0,0.92)] md:h-full md:overflow-hidden">
      {inlineMobile && pinnedBarNode}
      {/* Top Folder Tab Spine Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#8e6f41] bg-[#b69560] px-5 py-2.5 text-[#1a130b]">
        <div className="flex items-center gap-2.5">
          <FolderOpen className="h-4 w-4 text-oxblood" />
          <span className="font-mono text-xs font-bold tracking-[0.18em] uppercase">
            Case Folder #{caseId.toUpperCase()} • {caseTitle}
          </span>
        </div>

        {!inlineMobile && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Case Folder"
            className="inline-flex items-center gap-1.5 border border-[#745930] bg-[#dfc596] px-3 py-1 font-mono text-xs font-bold text-[#1a130b] uppercase hover:bg-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Close Folder [Esc]
          </button>
        )}
      </div>

      {/* Bi-Fold Spread Body */}
      <div className="grid md:flex-1 md:grid-cols-2 md:overflow-hidden">
        {/* LEFT SPREAD PAGE: Pinned Testimony + Stenographer Record */}
        <section className="manila-spread-left flex flex-col border-b border-[#9d7f50] md:border-r md:border-b-0 md:overflow-hidden">
          {!inlineMobile && pinnedBarNode}

          <div className="border-b border-[#a68758] px-5 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-[0.16em] text-oxblood uppercase">
                <ScrollText className="h-4 w-4" />
                Stenographer Sheets • {suspect.name}
              </div>
              <span className="font-mono text-xs font-semibold text-[#3f301d]">
                {(() => {
                  const entryCount = turns.length + (suspect.opening_statement ? 1 : 0);
                  return `${entryCount} ${entryCount === 1 ? "entry" : "entries"}`;
                })()}
              </span>
            </div>
            <p className="mt-0.5 font-serif text-sm italic text-[#3f301d]">
              Click any recorded sentence to challenge it against an exhibit.
            </p>
          </div>

          <div className="flex-1 space-y-3.5 overflow-y-auto p-5">
            {suspect.opening_statement && (
              <div className="parchment-dossier rounded-[2px] p-4">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-xs font-bold tracking-wider text-oxblood uppercase">
                    Signed Arrival Statement • Turn 0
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
                className="parchment-dossier rounded-[2px] p-4"
              >
                {turn.entry_type === "confront" ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="bg-oxblood px-2 py-0.5 font-mono text-[11px] font-bold text-white uppercase">
                        Confrontation • Turn {turn.turn_number}
                      </span>
                      <span className="font-mono text-xs font-bold text-oxblood uppercase">
                        {turn.outcome === "cracked"
                          ? "Contradiction Exposed"
                          : "Held Firm"}
                        {typeof turn.decision_confidence === "number"
                          ? ` (${Math.round(turn.decision_confidence * 100)}%)`
                          : ""}
                      </span>
                    </div>
                    <blockquote className="border-l-2 border-oxblood bg-oxblood/8 px-3 py-1.5 font-serif text-[15px] italic text-ink">
                      &ldquo;{turn.pinned_quote}&rdquo;{" "}
                      <span className="font-mono text-xs not-italic font-bold text-oxblood">
                        [{turn.evidence_title || turn.evidence_id}]
                      </span>
                    </blockquote>
                    {renderTranscriptSentences(turn.reply)}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between font-mono text-xs text-ink-muted">
                      <span>
                        <strong className="text-oxblood uppercase">
                          {detectiveName}
                        </strong>{" "}
                        • Turn {turn.turn_number}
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
                    <p className="font-serif text-[15px] italic text-ink-muted">
                      &ldquo;{turn.question}&rdquo;
                    </p>
                    {renderTranscriptSentences(turn.reply)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* RIGHT SPREAD PAGE: Physical Exhibits, Polaroids & Sealed Drops */}
        <section className="manila-spread-right flex flex-col md:overflow-hidden">
          <div className="border-b border-[#a68758] px-5 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold tracking-[0.16em] text-ink uppercase">
                Physical Exhibits &amp; Forensic Slips ({evidence.length} /{" "}
                {totalEvidenceCount || evidence.length})
              </span>
              {selectedEvidence && (
                <span className="bg-oxblood px-2 py-0.5 font-mono text-[11px] font-bold text-white uppercase">
                  1 Exhibit Selected
                </span>
              )}
            </div>
            <p className="mt-0.5 font-serif text-sm italic text-[#3f301d]">
              Inspect photos &amp; coroner slips closely or pair them with pinned testimony.
            </p>
          </div>

          <AnimatePresence>
            {inspectedItem && (
              <motion.div
                key={inspectedItem.id}
                initial={reducedMotion ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="border-b-2 border-oxblood bg-obsidian/94 p-4"
              >
                {(() => {
                  const art = getEvidenceArtifactImage(inspectedItem.category);
                  const isSelected = selectedEvidenceId === inspectedItem.id;
                  return (
                    <div className="parchment-dossier p-4">
                      <div className="mb-2.5 flex items-start justify-between gap-3">
                        <div>
                          <span className="font-mono text-xs font-bold text-oxblood uppercase">
                            Forensic Magnifier • {art.artifactKind}
                          </span>
                          <h3 className="font-serif text-xl font-bold text-ink">
                            {inspectedItem.title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectedId(null)}
                          className="border border-paper-border bg-paper-dark px-2.5 py-1 font-mono text-xs font-bold text-ink hover:bg-white cursor-pointer"
                        >
                          Close Zoom
                        </button>
                      </div>

                      <div className="relative mb-3 h-40 overflow-hidden border border-paper-border bg-obsidian">
                        <img
                          src={art.src}
                          alt={inspectedItem.title}
                          style={{ objectPosition: art.objectPosition, filter: art.filter }}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute right-2 bottom-2 bg-obsidian/90 px-2.5 py-0.5 font-mono text-xs font-bold text-gold-bright uppercase">
                          {inspectedItem.found_at}
                        </div>
                      </div>

                      <p className="font-serif text-base leading-relaxed text-ink">
                        {inspectedItem.description}
                      </p>
                      {inspectedItem.discovery_note && (
                        <p className="mt-2 border-l-2 border-oxblood bg-paper-dark/65 px-3 py-1.5 font-serif text-sm italic text-ink">
                          {inspectedItem.discovery_note}
                        </p>
                      )}

                      <div className="mt-3 flex justify-end">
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

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {evidence.map((ev, idx) => {
                const isSelected = selectedEvidenceId === ev.id;
                const isFresh = freshEvidenceIds.includes(ev.id);
                const isProven = provenEvidenceIds.includes(ev.id);
                const isTested = testedEvidenceIds.includes(ev.id);
                const art = getEvidenceArtifactImage(ev.category);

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
                      TILT_PATTERN[idx % TILT_PATTERN.length]
                    } ${
                      isSelected
                        ? "ring-3 ring-oxblood scale-[1.01]"
                        : "hover:scale-[1.01]"
                    }`}
                  >
                    <div>
                      <div className="relative h-28 overflow-hidden border border-paper-border bg-obsidian">
                        <img
                          src={art.src}
                          alt={ev.title}
                          style={{ objectPosition: art.objectPosition, filter: art.filter }}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute top-1.5 left-1.5 bg-obsidian/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold-bright uppercase">
                          #{String(idx + 1).padStart(2, "0")}
                        </span>
                        {isProven ? (
                          <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 bg-oxblood px-1.5 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                            <CheckCircle2 className="h-3 w-3" />
                            Proved
                          </span>
                        ) : isFresh ? (
                          <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 bg-obsidian/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold-bright uppercase">
                            <Sparkles className="h-3 w-3" />
                            New
                          </span>
                        ) : isTested ? (
                          <span className="absolute top-1.5 right-1.5 bg-paper-dark px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink uppercase">
                            Tested
                          </span>
                        ) : null}
                      </div>

                      <h3 className="mt-2 font-serif text-lg font-bold leading-snug text-ink">
                        {ev.title}
                      </h3>
                      <div className="font-mono text-[11px] font-semibold text-oxblood">
                        {ev.found_at}
                      </div>
                      <p className="mt-1 font-serif text-sm leading-snug text-ink-muted">
                        {ev.description}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-paper-border pt-2">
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
                            : "border-ink bg-ink text-parchment hover:bg-oxblood hover:border-oxblood"
                        }`}
                      >
                        {isSelected ? "Paired" : "Pair Clue"}
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </div>

            {lockedLeads.length > 0 && (
              <div className="pt-2">
                <div className="mb-2 font-mono text-xs font-bold tracking-wider text-[#3d2b16] uppercase">
                  Sealed Manila Envelopes ({lockedLeads.length})
                </div>
                <div className="space-y-2">
                  {lockedLeads.map((lead) => (
                    <div
                      key={lead.evidence_id}
                      className="flex items-start gap-2.5 border border-dashed border-[#7c5e32] bg-[#c09e6b]/70 p-3 text-[#22170a]"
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
        </section>
      </div>
    </div>
  );

  if (inlineMobile) {
    return <div className="w-full">{folderSpread}</div>;
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bi-Fold Manila Case Folder"
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4 backdrop-blur-[3px] sm:p-6"
        >
          <div
            className="absolute inset-0"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.24, ease: "easeOut" }}
            className="relative z-10 h-[88vh] w-full max-w-[1260px]"
          >
            {folderSpread}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
