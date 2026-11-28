import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CheckCircle2, Clock, Lock, Pin, UserCheck, X } from "lucide-react";
import type {
  DeductionStatus,
  PublicCaseView,
  PublicEvidence,
  PublicSuspect,
  TranscriptTurnView,
} from "../types/api";
import {
  NOIR_ASSETS,
  getArchetypeFallbackSrc,
} from "../lib/portraits";
import { EvidenceThumbnail } from "./EvidenceThumbnail";
import { findMentionedSuspectNames } from "../lib/sentences";

type StringFilter = "all" | "contradictions" | "leads";

interface BoardLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: "contradiction" | "tested" | "lead";
  label?: string;
}

interface InvestigationBoardModalProps {
  open: boolean;
  caseData: PublicCaseView;
  portraitMap: Record<string, string>;
  transcripts: Record<string, TranscriptTurnView[]>;
  deductions: Record<string, DeductionStatus>;
  selectedEvidenceId: string | null;
  onSelectSuspect: (suspectId: string) => void;
  onCycleDeduction: (suspectId: string) => void;
  onSelectEvidence: (evidenceId: string) => void;
  onOpenWarrant: () => void;
  onClose: () => void;
}

export function InvestigationBoardModal({
  open,
  caseData,
  portraitMap,
  transcripts,
  deductions,
  selectedEvidenceId,
  onSelectSuspect,
  onCycleDeduction,
  onSelectEvidence,
  onOpenWarrant,
  onClose,
}: InvestigationBoardModalProps) {
  const reducedMotion = useReducedMotion();
  const [filter, setFilter] = useState<StringFilter>("all");
  const [focusedNode, setFocusedNode] = useState<
    | { type: "suspect"; item: PublicSuspect }
    | { type: "evidence"; item: PublicEvidence }
    | null
  >(null);
  const [lines, setLines] = useState<BoardLine[]>([]);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const setNodeRef = (key: string) => (el: HTMLDivElement | null) => {
    nodeRefs.current[key] = el;
  };

  const { contradictionLinks, testedLinks, nameDropLinks } = useMemo(() => {
    const contra: Array<{
      evidenceId: string;
      suspectId: string;
      confidence: number | null;
    }> = [];
    const tested: Array<{ evidenceId: string; suspectId: string }> = [];
    const drops: Array<{ fromId: string; toId: string }> = [];

    caseData.suspects.forEach((s) => {
      const turns = transcripts[s.id] || [];
      findMentionedSuspectNames(
        s.opening_statement || "",
        caseData.suspects,
        s.id
      ).forEach((name) => {
        const target = caseData.suspects.find((x) => x.name === name);
        if (target) drops.push({ fromId: s.id, toId: target.id });
      });

      turns.forEach((t) => {
        if (t.entry_type === "confront" && t.evidence_id) {
          if (t.outcome === "cracked") {
            contra.push({
              evidenceId: t.evidence_id,
              suspectId: s.id,
              confidence: t.decision_confidence ?? null,
            });
          } else {
            tested.push({ evidenceId: t.evidence_id, suspectId: s.id });
          }
        }
        findMentionedSuspectNames(t.reply, caseData.suspects, s.id).forEach(
          (name) => {
            const target = caseData.suspects.find((x) => x.name === name);
            if (target) drops.push({ fromId: s.id, toId: target.id });
          }
        );
      });
    });

    return {
      contradictionLinks: contra,
      testedLinks: tested,
      nameDropLinks: drops,
    };
  }, [caseData.suspects, transcripts]);

  const recomputeLines = useCallback(() => {
    const container = canvasRef.current;
    if (!container) return;
    const baseRect = container.getBoundingClientRect();
    const out: BoardLine[] = [];

    const pinAnchor = (key: string, edge: "top" | "bottom") => {
      const el = nodeRefs.current[key];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: r.left - baseRect.left + r.width / 2,
        y:
          edge === "top"
            ? r.top - baseRect.top + 6
            : r.bottom - baseRect.top - 4,
      };
    };

    if (filter === "all" || filter === "contradictions") {
      contradictionLinks.forEach((link, idx) => {
        const p1 = pinAnchor(`ev-${link.evidenceId}`, "top");
        const p2 = pinAnchor(`sus-${link.suspectId}`, "bottom");
        if (p1 && p2) {
          out.push({
            id: `contra-${idx}-${link.evidenceId}-${link.suspectId}`,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            kind: "contradiction",
            label: link.confidence
              ? `CONTRADICTION ${Math.round(link.confidence * 100)}%`
              : "PROVED",
          });
        }
      });
    }

    if (filter === "all") {
      testedLinks.forEach((link, idx) => {
        const p1 = pinAnchor(`ev-${link.evidenceId}`, "top");
        const p2 = pinAnchor(`sus-${link.suspectId}`, "bottom");
        if (p1 && p2) {
          out.push({
            id: `test-${idx}-${link.evidenceId}-${link.suspectId}`,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            kind: "tested",
          });
        }
      });
    }

    if (filter === "all" || filter === "leads") {
      const victimPin = pinAnchor("victim-card", "bottom");
      caseData.suspects.forEach((s, idx) => {
        const sPin = pinAnchor(`sus-${s.id}`, "bottom");
        if (victimPin && sPin) {
          out.push({
            id: `victim-sus-${idx}-${s.id}`,
            x1: victimPin.x,
            y1: victimPin.y,
            x2: sPin.x,
            y2: sPin.y,
            kind: "lead",
          });
        }
      });

      const seenPairs = new Set<string>();
      nameDropLinks.forEach((link) => {
        const pairKey = [link.fromId, link.toId].sort().join(":");
        if (seenPairs.has(pairKey)) return;
        seenPairs.add(pairKey);
        const p1 = pinAnchor(`sus-${link.fromId}`, "bottom");
        const p2 = pinAnchor(`sus-${link.toId}`, "bottom");
        if (p1 && p2) {
          out.push({
            id: `namedrop-${pairKey}`,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            kind: "lead",
            label: "NAMED",
          });
        }
      });
    }

    setLines(out);
  }, [caseData.suspects, contradictionLinks, filter, nameDropLinks, testedLinks]);

  useLayoutEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(recomputeLines);
    return () => window.cancelAnimationFrame(raf);
  }, [open, filter, caseData.suspects.length, caseData.evidence.length, recomputeLines]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", recomputeLines);
    return () => window.removeEventListener("resize", recomputeLines);
  }, [open, recomputeLines]);

  const provedEvidenceSet = new Set(contradictionLinks.map((l) => l.evidenceId));

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Investigation Case Board"
          className="fixed inset-0 z-50 flex h-dvh w-screen flex-col overflow-hidden bg-obsidian text-parchment"
        >
          {/* Full-Bleed Detective Office Corkboard Photography */}
          <div className="pointer-events-none absolute inset-0">
            <img
              src={NOIR_ASSETS.investigationBoard}
              alt=""
              className="h-full w-full object-cover opacity-26 brightness-75 saturate-75"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 50% 45%, rgba(28, 21, 14, 0.7) 0%, rgba(7, 8, 11, 0.96) 88%)",
              }}
            />
            <div className="noir-grain absolute inset-0 opacity-[0.04]" />
          </div>

          {/* Minimal Corner Tape Navigation (Zero Web Navbar!) */}
          <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 pt-3.5">
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Investigation Board"
                className="font-mono text-xs font-bold tracking-[0.16em] text-gold-bright uppercase hover:text-white cursor-pointer"
              >
                ← Back to Room [B]
              </button>
              <span className="font-serif text-xl font-bold text-parchment">
                {caseData.title}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 font-mono text-xs font-bold tracking-[0.14em] uppercase">
              {(
                [
                  ["all", "All Yarn"],
                  ["contradictions", "Contradictions"],
                  ["leads", "Lead Trail"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFilter(val)}
                  className={`transition cursor-pointer ${
                    filter === val
                      ? "text-gold-bright underline decoration-gold underline-offset-4"
                      : "text-parchment-muted hover:text-parchment"
                  }`}
                >
                  {label}
                </button>
              ))}

              <span className="text-white/25">•</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWarrant();
                }}
                className="text-red-300 hover:text-white cursor-pointer"
              >
                [W] Issue Warrant
              </button>
              <button
                type="button"
                onClick={onClose}
                className="text-parchment-muted hover:text-parchment cursor-pointer"
                aria-label="Exit board"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Single-Screen Corkboard Spatial Spread */}
          <div className="relative z-10 flex-1 overflow-y-auto px-5 py-3 md:overflow-hidden">
            <motion.div
              ref={canvasRef}
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              className="relative mx-auto flex h-full max-w-[1520px] flex-col justify-between gap-3 border border-gold-dim/45 bg-[#1b140e]/82 p-4 shadow-[inset_0_0_90px_rgba(0,0,0,0.9)]"
            >
              {/* SVG Crimson & Gold Yarn Overlay */}
              <svg
                className="pointer-events-none absolute inset-0 z-30 h-full w-full"
                aria-hidden="true"
              >
                {lines.map((line) => {
                  const mx = (line.x1 + line.x2) / 2;
                  const sag =
                    line.kind === "lead"
                      ? Math.min(44, Math.abs(line.x2 - line.x1) * 0.08 + 18)
                      : Math.min(28, Math.abs(line.x2 - line.x1) * 0.06 + 8);
                  const my =
                    line.kind === "lead"
                      ? Math.max(line.y1, line.y2) + sag
                      : (line.y1 + line.y2) / 2 + sag;
                  const d = `M ${line.x1} ${line.y1} Q ${mx} ${my} ${line.x2} ${line.y2}`;
                  const stroke =
                    line.kind === "contradiction"
                      ? "#d1434e"
                      : line.kind === "tested"
                        ? "#7c8598"
                        : "#c89b3c";
                  return (
                    <g key={line.id}>
                      <path
                        d={d}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={line.kind === "contradiction" ? 3 : 1.8}
                        strokeDasharray={
                          line.kind === "tested"
                            ? "6 5"
                            : line.kind === "lead"
                              ? "2 4"
                              : undefined
                        }
                        opacity={line.kind === "contradiction" ? 0.94 : 0.7}
                      />
                      <circle cx={line.x1} cy={line.y1} r="3.5" fill={stroke} />
                      <circle cx={line.x2} cy={line.y2} r="3.5" fill={stroke} />
                      {line.label && (
                        <text
                          x={mx}
                          y={my - 4}
                          textAnchor="middle"
                          fill="#f4eee1"
                          fontSize="11"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {line.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* Top Band: Victim Note + Suspect Polaroids */}
              <div className="relative z-20 grid gap-3 lg:grid-cols-[0.95fr_2.05fr]">
                <div
                  ref={setNodeRef("victim-card")}
                  className="parchment-dossier flex flex-col justify-between p-3.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Pin className="h-4 w-4 text-oxblood" />
                      <span className="font-mono text-[11px] font-bold text-oxblood uppercase">
                        Victim • Method Sealed
                      </span>
                    </div>
                    <h3 className="mt-1 font-serif text-xl font-bold text-ink">
                      {caseData.victim_name}
                    </h3>
                    <p className="mt-1 font-serif text-sm leading-snug text-ink">
                      {caseData.hook_line || caseData.crime_summary}
                    </p>
                  </div>
                  <div className="mt-2 border-t border-paper-border pt-1.5 font-mono text-[11px] text-ink-muted">
                    <Clock className="mr-1 inline h-3 w-3 text-oxblood" />
                    {caseData.timeline[0]?.time} — {caseData.timeline[caseData.timeline.length - 1]?.time}
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  {caseData.suspects.map((suspect, idx) => {
                    const thumbSrc =
                      portraitMap[suspect.id] ||
                      getArchetypeFallbackSrc(suspect, idx);
                    const status = deductions[suspect.id] || "";
                    const crackedCnt = (transcripts[suspect.id] || []).filter(
                      (t) => t.entry_type === "confront" && t.outcome === "cracked"
                    ).length;

                    return (
                      <div
                        key={suspect.id}
                        ref={setNodeRef(`sus-${suspect.id}`)}
                        onClick={() =>
                          setFocusedNode({ type: "suspect", item: suspect })
                        }
                        className="polaroid-card flex cursor-pointer flex-col justify-between p-3 transition hover:-translate-y-0.5"
                      >
                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-1">
                            <Pin className="h-3.5 w-3.5 text-oxblood" />
                            <div className="flex items-center gap-1.5">
                              {crackedCnt > 0 && (
                                <span className="bg-oxblood px-1.5 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                                  {crackedCnt} Lie
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCycleDeduction(suspect.id);
                                }}
                                className={`border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                                  status === "prime"
                                    ? "border-oxblood bg-oxblood text-white"
                                    : status === "cleared"
                                      ? "border-emerald-800 bg-emerald-800 text-white"
                                      : "border-paper-border bg-paper-dark text-ink"
                                }`}
                              >
                                {status || "MARK"}
                              </button>
                            </div>
                          </div>

                          <div className="relative h-24 overflow-hidden border border-paper-border bg-obsidian">
                            <img
                              src={thumbSrc}
                              alt={suspect.name}
                              style={{ objectPosition: "36% 24%" }}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute bottom-1 left-1 bg-obsidian/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold-bright">
                              {suspect.composure}% • ◆{suspect.patience_pips}/2
                            </span>
                          </div>

                          <h4 className="mt-1.5 font-serif text-lg font-bold leading-tight text-ink">
                            {suspect.name}
                          </h4>
                          <div className="font-mono text-[11px] font-semibold text-oxblood uppercase">
                            {suspect.role}
                          </div>
                          {suspect.opening_statement && (
                            <p className="mt-1 line-clamp-2 border-l-2 border-oxblood/60 pl-2 font-serif text-xs italic text-ink">
                              &ldquo;{suspect.opening_statement}&rdquo;
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectSuspect(suspect.id);
                            onClose();
                          }}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 bg-ink px-2.5 py-1.5 font-mono text-[11px] font-bold text-gold-bright uppercase hover:bg-oxblood hover:text-white cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Interrogate
                        </button>
                      </div>
                    );
                  })}

                  {Array.from({ length: caseData.locked_suspects_count }).map(
                    (_, i) => (
                      <div
                        key={`locked-board-${i}`}
                        className="flex flex-col items-center justify-center border border-dashed border-gold/30 bg-obsidian/70 p-4 text-center"
                      >
                        <Lock className="h-6 w-6 text-gold-dim" />
                        <span className="mt-1.5 font-mono text-xs font-bold text-gold uppercase">
                          Locked Witness
                        </span>
                        <p className="mt-1 font-serif text-xs text-parchment-muted">
                          Name-drops or 2 turns unlock this suspect.
                        </p>
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* Bottom Band: Evidence Polaroids */}
              <div className="relative z-20 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {caseData.evidence.map((ev, idx) => {
                  const isProved = provedEvidenceSet.has(ev.id);
                  const isPaired = selectedEvidenceId === ev.id;
                  return (
                    <div
                      key={ev.id}
                      ref={setNodeRef(`ev-${ev.id}`)}
                      onClick={() =>
                        setFocusedNode({ type: "evidence", item: ev })
                      }
                      className={`polaroid-card relative flex cursor-pointer flex-col justify-between p-2.5 ${
                        isPaired ? "ring-2 ring-oxblood" : ""
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="noir-tape-strip pointer-events-none absolute -top-1.5 right-4 z-30 h-3 w-11 -rotate-3"
                      />
                      <div>
                        <div className="mb-1 flex items-center justify-between gap-1">
                          <Pin className="h-3.5 w-3.5 text-gold-dim" />
                          {isProved && (
                            <span className="inline-flex items-center gap-0.5 bg-oxblood px-1.5 py-0.5 font-mono text-[9px] font-bold text-white uppercase">
                              <CheckCircle2 className="h-2.5 w-2.5" />
                              Proved
                            </span>
                          )}
                        </div>
                        <div className="relative h-14 overflow-hidden border border-paper-border bg-obsidian">
                          <EvidenceThumbnail
                            caseId={caseData.case_id}
                            evidence={ev}
                            index={idx}
                          />
                        </div>
                        <h5 className="mt-1.5 line-clamp-1 font-serif text-sm font-bold text-ink">
                          {ev.title}
                        </h5>
                        <p className="mt-0.5 line-clamp-2 font-serif text-xs leading-snug text-ink-muted">
                          {ev.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectEvidence(ev.id);
                        }}
                        className={`mt-2 w-full border px-2 py-1 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                          isPaired
                            ? "border-oxblood bg-oxblood text-white"
                            : "border-paper-border bg-paper-dark text-ink hover:bg-ink hover:text-parchment"
                        }`}
                      >
                        {isPaired ? "Paired" : "Select"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </div>

          {focusedNode && (
            <footer className="relative z-20 border-t border-gold/25 bg-obsidian/94 px-6 py-2.5 font-serif text-base text-parchment">
              <div className="mx-auto flex max-w-[1520px] items-center justify-between gap-4">
                <div>
                  <span className="mr-2 font-mono text-xs font-bold text-gold uppercase">
                    {focusedNode.type}:
                  </span>
                  <strong>
                    {focusedNode.type === "suspect"
                      ? focusedNode.item.name
                      : focusedNode.item.title}
                  </strong>{" "}
                  —{" "}
                  <span className="text-parchment-muted">
                    {focusedNode.type === "suspect"
                      ? focusedNode.item.public_bio
                      : focusedNode.item.description}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFocusedNode(null)}
                  className="font-mono text-xs text-parchment-muted hover:text-parchment cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </footer>
          )}
        </div>
      )}
    </AnimatePresence>
  );
}
