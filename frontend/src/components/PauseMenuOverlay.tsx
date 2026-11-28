import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Clock, ShieldCheck, X } from "lucide-react";
import type { PublicCaseView } from "../types/api";

interface PauseMenuOverlayProps {
  open: boolean;
  caseData: PublicCaseView;
  caseGenMs: number | null;
  roundElapsedMs: number;
  musicOn: boolean;
  ambienceOn: boolean;
  voiceEnabled: boolean;
  sfxMuted: boolean;
  onToggleMusic: () => void;
  onToggleAmbience: () => void;
  onToggleVoice: () => void;
  onToggleSfx: () => void;
  onReplayIntro: () => void;
  onStartTutorial: () => void;
  onMainMenu: () => void;
  onClose: () => void;
}

function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function PauseMenuOverlay({
  open,
  caseData,
  caseGenMs,
  roundElapsedMs,
  musicOn,
  ambienceOn,
  voiceEnabled,
  sfxMuted,
  onToggleMusic,
  onToggleAmbience,
  onToggleVoice,
  onToggleSfx,
  onReplayIntro,
  onStartTutorial,
  onMainMenu,
  onClose,
}: PauseMenuOverlayProps) {
  const reducedMotion = useReducedMotion();
  const proof = caseData.verification_proof;

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Investigation Pause Menu"
          className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/88 p-6 backdrop-blur-md"
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="grid w-full max-w-5xl gap-10 md:grid-cols-[0.85fr_1.15fr]"
          >
            {/* Left Column: Game Pause Menu */}
            <div className="flex flex-col justify-between border-r border-gold/25 pr-6">
              <div>
                <div className="font-mono text-xs font-bold tracking-[0.22em] text-gold uppercase">
                  File #{caseData.case_id.toUpperCase()} • Paused
                </div>
                <h2 className="mt-1 font-serif text-4xl font-bold text-parchment">
                  {caseData.title}
                </h2>
                <div className="mt-2 flex items-center gap-4 font-mono text-xs text-parchment-muted">
                  <span>Round {fmtClock(roundElapsedMs)}</span>
                  <span>
                    Gen{" "}
                    {caseGenMs ? `${(caseGenMs / 1000).toFixed(1)}s` : "—"}
                  </span>
                </div>

                <nav className="mt-8 flex flex-col items-start gap-3">
                  <button
                    type="button"
                    onClick={onClose}
                    className="font-serif text-2xl font-semibold text-gold-bright transition hover:translate-x-2 cursor-pointer"
                  >
                    ▸ Resume Interrogation
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartTutorial();
                    }}
                    className="font-serif text-xl font-bold text-emerald-300 transition hover:translate-x-2 hover:text-white cursor-pointer"
                  >
                    ▸ Guided Tutorial (2 Suspects)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayIntro();
                    }}
                    className="font-serif text-xl text-parchment transition hover:translate-x-2 hover:text-gold-bright cursor-pointer"
                  >
                    ▸ Replay Scene Intro
                  </button>
                  <button
                    type="button"
                    onClick={onToggleMusic}
                    className="font-serif text-xl text-parchment transition hover:translate-x-2 hover:text-gold-bright cursor-pointer"
                  >
                    ▸ Noir Jazz Score (Lyria):{" "}
                    <span className="font-mono text-sm text-gold uppercase">
                      {musicOn ? "ON" : "OFF"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleAmbience}
                    className="font-serif text-xl text-parchment transition hover:translate-x-2 hover:text-gold-bright cursor-pointer"
                  >
                    ▸ Noir Rain Ambience:{" "}
                    <span className="font-mono text-sm text-gold uppercase">
                      {ambienceOn ? "ON" : "OFF"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleVoice}
                    className="font-serif text-xl text-parchment transition hover:translate-x-2 hover:text-gold-bright cursor-pointer"
                  >
                    ▸ Suspect Voice TTS:{" "}
                    <span className="font-mono text-sm text-gold uppercase">
                      {voiceEnabled ? "ON" : "OFF"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSfx}
                    className="font-serif text-xl text-parchment transition hover:translate-x-2 hover:text-gold-bright cursor-pointer"
                  >
                    ▸ Sound Effects:{" "}
                    <span className="font-mono text-sm text-gold uppercase">
                      {sfxMuted ? "MUTED" : "ON"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onMainMenu}
                    className="mt-3 font-serif text-xl text-red-300 transition hover:translate-x-2 hover:text-white cursor-pointer"
                  >
                    ▸ Return to Main Menu
                  </button>
                </nav>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="mt-6 inline-flex items-center gap-2 font-mono text-xs text-parchment-muted hover:text-parchment cursor-pointer"
              >
                <X className="h-4 w-4" /> Press [Esc] to return
              </button>
            </div>

            {/* Right Column: Official Crime Briefing & Fair-Play Solver Seal */}
            <div className="parchment-dossier max-h-[78vh] overflow-y-auto rounded-[2px] p-6">
              <span className="font-mono text-xs font-bold tracking-[0.18em] text-oxblood uppercase">
                Crime Briefing &amp; Timeline
              </span>
              <h3 className="mt-1 font-serif text-2xl font-bold text-ink">
                Victim: {caseData.victim_name}
              </h3>
              <p className="font-serif text-base text-ink-muted">
                {caseData.victim_background}
              </p>
              <p className="mt-3 font-serif text-[16.5px] leading-relaxed text-ink">
                {caseData.crime_summary}
              </p>

              <div className="mt-5">
                <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-oxblood uppercase">
                  <Clock className="h-3.5 w-3.5" />
                  Established Timeline
                </div>
                <ul className="mt-2 space-y-2 border-l-2 border-paper-border pl-3.5">
                  {caseData.timeline.map((ev, idx) => (
                    <li key={idx} className="font-serif text-[15.5px] leading-snug text-ink">
                      <span className="mr-2 font-mono text-xs font-bold text-oxblood">
                        {ev.time}
                      </span>
                      {ev.description}
                    </li>
                  ))}
                </ul>
              </div>

              {proof && (
                <div className="mt-5 border-t border-paper-border pt-3.5">
                  <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-ink uppercase">
                    <ShieldCheck className="h-4 w-4 text-oxblood" />
                    Gemini 4 Fair-Play Solver Verification
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-xs text-ink-muted">
                    <div>Single Culprit: {proof.single_culprit_verified ? "OK" : "NO"}</div>
                    <div>Acyclic DAG: {proof.acyclic_unlock_dag_verified ? "OK" : "NO"}</div>
                    <div>Evidence Coverage: {proof.contradiction_coverage_pct}%</div>
                    <div>Decisions Gate: ≥ {Math.round(proof.decisions_gate_threshold * 100)}%</div>
                    <div>Director: {proof.case_model}</div>
                    <div>Judge: {proof.decisions_model}</div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
