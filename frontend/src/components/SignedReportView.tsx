import { motion, useReducedMotion } from "motion/react";
import { Award, RotateCcw, X } from "lucide-react";
import type { AccuseResponse } from "../types/api";
import { NOIR_ASSETS } from "../lib/portraits";

interface SignedReportViewProps {
  report: AccuseResponse;
  caseGenMs: number | null;
  roundElapsedMs: number;
  onPlayAgain: () => void;
}

function fmtDuration(ms: number | null): string {
  if (ms === null) return "—";
  const sec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return mins > 0
    ? `${mins}m ${String(rem).padStart(2, "0")}s`
    : `${(ms / 1000).toFixed(1)}s`;
}

export function SignedReportView({
  report,
  caseGenMs,
  roundElapsedMs,
  onPlayAgain,
}: SignedReportViewProps) {
  const reducedMotion = useReducedMotion();

  return (
    <main className="relative min-h-screen bg-obsidian px-4 py-8 pb-12 text-parchment sm:px-8 md:h-dvh md:overflow-y-auto">
      <div className="pointer-events-none fixed inset-0">
        <img
          src={NOIR_ASSETS.investigationBoard}
          alt=""
          className="h-full w-full object-cover opacity-18 brightness-50"
        />
        <div className="noir-vignette absolute inset-0" />
        <div className="noir-grain absolute inset-0 opacity-[0.04]" />
      </div>

      <motion.article
        initial={reducedMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="parchment-dossier relative z-10 mx-auto max-w-4xl rounded-[2px] border-t-4 border-t-oxblood p-6 sm:p-10"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-[2px] border border-paper-border bg-paper-dark px-3 py-1 font-mono text-xs font-bold text-ink-muted uppercase">
            SIGNED REPORT • FILE #{report.case_id.toUpperCase()}
          </span>
          <div className="flex items-center gap-2">
            <span className="rounded-[2px] bg-oxblood px-3.5 py-1 font-mono text-xs font-bold tracking-wider text-white uppercase">
              {report.verdict_banner}
            </span>
            <button
              type="button"
              onClick={onPlayAgain}
              aria-label="Close report and return to main menu"
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-paper-border bg-paper-dark px-3 py-1 font-mono text-xs font-bold text-ink uppercase transition-colors hover:border-oxblood hover:bg-oxblood hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Main Menu
            </button>
          </div>
        </div>

        <h1 className="mt-4 font-serif text-3xl font-bold text-ink sm:text-4xl">
          {report.case_title}
        </h1>
        <div className="mt-2 inline-flex items-center gap-1.5 rounded-[2px] border border-gold bg-gold/15 px-3 py-1 font-mono text-xs font-bold text-ink uppercase">
          <Award className="h-4 w-4 text-oxblood" />
          Rank: {report.detective_rank}
        </div>
        <p className="mt-3 font-serif text-lg leading-relaxed text-ink-muted">
          {report.summary_statement}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[2px] border-2 border-oxblood bg-oxblood/10 p-4">
            <span className="block font-mono text-xs font-bold text-oxblood uppercase">
              Total Score
            </span>
            <strong className="mt-1 block font-mono text-3xl font-bold text-oxblood">
              {report.total_score} / 100
            </strong>
          </div>
          <div className="rounded-[2px] border border-paper-border bg-paper-dark/65 p-4">
            <span className="block font-mono text-xs font-bold text-ink-muted uppercase">
              Culprit
            </span>
            <strong className="mt-1 block font-mono text-2xl font-bold text-ink">
              {report.culprit_score} / 45
            </strong>
          </div>
          <div className="rounded-[2px] border border-paper-border bg-paper-dark/65 p-4">
            <span className="block font-mono text-xs font-bold text-ink-muted uppercase">
              Evidence
            </span>
            <strong className="mt-1 block font-mono text-2xl font-bold text-ink">
              {report.evidence_score} / 40
            </strong>
          </div>
          <div className="rounded-[2px] border border-paper-border bg-paper-dark/65 p-4">
            <span className="block font-mono text-xs font-bold text-ink-muted uppercase">
              Reasoning
            </span>
            <strong className="mt-1 block font-mono text-2xl font-bold text-ink">
              {report.reasoning_score} / 15
            </strong>
          </div>
        </div>

        {report.chief_inspector_review && (
          <section className="mt-6 rounded-[2px] border border-gold/40 bg-obsidian p-5 text-parchment">
            <span className="block font-mono text-xs font-bold tracking-[0.18em] text-gold-bright uppercase">
              Chief Inspector&rsquo;s Review • Gemini 4 Carbon
            </span>
            <p className="mt-2 font-serif text-lg italic leading-relaxed text-parchment">
              &ldquo;{report.chief_inspector_review}&rdquo;
            </p>
          </section>
        )}

        <section className="mt-6 rounded-[2px] border border-paper-border bg-paper-dark/55 p-5">
          <h2 className="font-serif text-xl font-bold text-ink">
            Verified Ground Truth
          </h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <span className="block font-mono text-xs font-bold text-ink-muted uppercase">
                Your Accusation
              </span>
              <p className="mt-1 font-serif text-lg font-bold text-ink">
                {report.accused_suspect_name}{" "}
                {report.correct_culprit ? "(Correct)" : "(Incorrect)"}
              </p>
            </div>
            <div>
              <span className="block font-mono text-xs font-bold text-ink-muted uppercase">
                True Culprit
              </span>
              <p className="mt-1 font-serif text-lg font-bold text-oxblood">
                {report.true_culprit_name}
              </p>
            </div>
            <div>
              <span className="block font-mono text-xs font-bold text-ink-muted uppercase">
                Motive
              </span>
              <p className="mt-1 font-serif text-[16px] leading-relaxed text-ink">
                {report.true_motive}
              </p>
            </div>
            <div>
              <span className="block font-mono text-xs font-bold text-ink-muted uppercase">
                Method
              </span>
              <p className="mt-1 font-serif text-[16px] leading-relaxed text-ink">
                {report.true_method}
              </p>
            </div>
          </div>
        </section>

        <section className="mt-6">
          <h2 className="font-serif text-xl font-bold text-ink">
            What Your Clues Proved
          </h2>
          <ul className="mt-3 space-y-2.5">
            {report.clues_proved.map((item) => (
              <li
                key={item.evidence_id}
                className="rounded-[2px] border border-paper-border bg-paper-dark/55 p-3.5 font-serif text-[16px] leading-relaxed"
              >
                <span
                  className={`mr-2 inline-block rounded-[2px] px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                    item.category === "proved_culprit_lie"
                      ? "bg-oxblood text-white"
                      : item.category === "exposed_innocent_secret"
                        ? "bg-ink text-white"
                        : "bg-paper-dark text-ink"
                  }`}
                >
                  {item.category === "proved_culprit_lie"
                    ? "Proved Culprit Lie"
                    : item.category === "exposed_innocent_secret"
                      ? "Innocent Lie"
                      : "Contextual"}
                </span>
                <strong>{item.evidence_title}:</strong>{" "}
                <span className="text-ink-muted">{item.explanation}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-6">
          <h2 className="font-serif text-xl font-bold text-ink">
            What You Missed
          </h2>
          <ul className="mt-3 space-y-2.5">
            {report.clues_missed.length === 0 ? (
              <li className="rounded-[2px] border border-paper-border bg-paper-dark/55 p-3.5 font-serif text-[16px] text-ink-muted">
                None — you cited every decisive clue disproving the culprit&rsquo;s
                alibi.
              </li>
            ) : (
              report.clues_missed.map((item) => (
                <li
                  key={item.evidence_id}
                  className="rounded-[2px] border border-oxblood/45 bg-oxblood/10 p-3.5 font-serif text-[16px]"
                >
                  <span className="mr-2 inline-block rounded-[2px] border border-oxblood/50 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-oxblood uppercase">
                    Missed Clue
                  </span>
                  <strong>{item.evidence_title}:</strong>{" "}
                  <span className="text-ink-muted">{item.explanation}</span>
                </li>
              ))
            )}
          </ul>
        </section>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t-2 border-paper-border pt-5">
          <div>
            <span className="block font-mono text-xs font-bold text-ink-muted uppercase">
              Signed By
            </span>
            <div className="font-serif text-3xl italic text-oxblood">
              {report.detective_name}
            </div>
            <div className="font-mono text-xs text-ink-muted">
              Signed {report.signed_at}
            </div>
          </div>

          <div className="font-mono text-xs text-ink-muted">
            <div>
              Case generation:{" "}
              <strong className="text-ink">{fmtDuration(caseGenMs)}</strong>
            </div>
            <div>
              Playable round:{" "}
              <strong className="text-ink">{fmtDuration(roundElapsedMs)}</strong>
            </div>
          </div>

          <button
            type="button"
            onClick={onPlayAgain}
            className="inline-flex items-center gap-2 rounded-[2px] border border-oxblood-border bg-oxblood px-5 py-3 font-mono text-xs font-bold tracking-wider text-white uppercase hover:bg-oxblood-bright cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Open Another Case
          </button>
        </footer>
      </motion.article>
    </main>
  );
}
