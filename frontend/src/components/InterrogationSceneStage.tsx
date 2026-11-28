import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Eye, Lock, Scale } from "lucide-react";
import type { ConfrontVerdictEvent, PublicSuspect } from "../types/api";
import { getSuspectScenePreset } from "../lib/portraits";
import { useSuspectPortrait } from "../lib/useSuspectPortrait";
import { useSuspectVideo } from "../lib/useSuspectVideo";
import { TellCutawayInsert } from "./TellCutawayInsert";

function SpotlightDustCanvas({ enabled }: { enabled: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      const parent = canvas.parentElement;
      canvas.width = parent ? parent.clientWidth : window.innerWidth;
      canvas.height = parent ? parent.clientHeight : window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const motes = Array.from({ length: 26 }, (_, i) => ({
      x: (0.12 + Math.random() * 0.56) * canvas.width,
      y: (0.04 + Math.random() * 0.72) * canvas.height,
      vx: (Math.random() - 0.45) * 0.14,
      vy: 0.08 + Math.random() * 0.16,
      r: 0.7 + (i % 3) * 0.45,
      alpha: 0.12 + Math.random() * 0.24,
      phase: Math.random() * Math.PI * 2,
    }));

    const draw = (t: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const breath = 0.86 + 0.14 * Math.sin(t * 0.00105);
      for (const m of motes) {
        m.x += m.vx + Math.sin(t * 0.0006 + m.phase) * 0.08;
        m.y += m.vy;
        if (m.y > canvas.height * 0.78) {
          m.y = canvas.height * 0.02;
          m.x = (0.14 + Math.random() * 0.5) * canvas.width;
        }
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(242, 212, 148, ${(m.alpha * breath).toFixed(3)})`;
        ctx.fill();
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-80"
    />
  );
}

interface InterrogationSceneStageProps {
  caseId: string;
  suspect: PublicSuspect;
  chairIndex: number;
  portraitOverride?: string;
  demeanorCue: string | null;
  lastVerdict: ConfrontVerdictEvent | null;
  verdictKey: number;
  turnTriggerKey: string;
  turnsCount?: number;
  tellReplayNonce: number;
  sfxMuted: boolean;
  suppressedCutaway?: boolean;
  sideFolderOpen?: boolean;
  isStreaming: boolean;
  onTriggerObserve: () => void;
}

export function InterrogationSceneStage({
  caseId,
  suspect,
  chairIndex,
  portraitOverride,
  demeanorCue,
  lastVerdict,
  verdictKey,
  turnTriggerKey,
  turnsCount,
  tellReplayNonce,
  sfxMuted,
  suppressedCutaway = false,
  sideFolderOpen = false,
  isStreaming,
  onTriggerObserve,
}: InterrogationSceneStageProps) {
  const reducedMotion = useReducedMotion();
  const { activeSrc, fallbackSrc } = useSuspectPortrait(
    caseId,
    suspect,
    portraitOverride
  );
  const idleVideoUrl = useSuspectVideo(
    caseId,
    suspect.id,
    Boolean(!reducedMotion && !suspect.lawyered_up)
  );
  const preset = getSuspectScenePreset(
    suspect,
    chairIndex,
    suspect.visual_tell,
    activeSrc || fallbackSrc
  );

  const motionAnim = reducedMotion
    ? {}
    : suspect.visual_tell === "rattled_crack"
      ? { scale: [1.025, 1.04, 1.025], x: [0, -3, 3, 0], y: [0, -2, 0] }
      : suspect.visual_tell === "eye_dart" || suspect.visual_tell === "hand_tremor"
        ? { scale: [1.015, 1.028, 1.015], x: [0, -1.5, 1.5, 0], y: [0, -2.5, 0] }
        : isStreaming
          ? { scale: [1.015, 1.032, 1.015], y: [0, -3.5, 0] }
          : { scale: [1.01, 1.026, 1.01], y: [0, -3, 0] };

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-obsidian">
      {/* Archetype instant photo (stays rendered cleanly beneath crossfade) */}
      <img
        src={fallbackSrc}
        alt=""
        style={{
          objectPosition: preset.cameraPosition,
          filter: preset.baseFilter,
        }}
        className="absolute inset-0 h-full w-full object-cover select-none"
      />

      {/* Live Cast / Mood Crossfade Layer with Continuous Breathing */}
      <motion.img
        key={`${suspect.id}-${activeSrc}-${suspect.visual_tell}`}
        src={activeSrc}
        alt={`${suspect.name}, ${suspect.role}, seated under interrogation lighting`}
        initial={reducedMotion ? false : { opacity: 0.72 }}
        animate={{ opacity: 1, ...motionAnim }}
        transition={{
          opacity: { duration: 0.55, ease: "easeOut" },
          scale: {
            duration:
              suspect.visual_tell === "rattled_crack"
                ? 0.55
                : isStreaming
                  ? 3.2
                  : 7.5,
            repeat: suspect.visual_tell === "rattled_crack" ? 1 : Infinity,
            ease: "easeInOut",
          },
          x: {
            duration: 0.55,
            repeat: suspect.visual_tell === "rattled_crack" ? 1 : Infinity,
            ease: "easeInOut",
          },
          y: {
            duration: isStreaming ? 3.2 : 6.5,
            repeat: Infinity,
            ease: "easeInOut",
          },
        }}
        style={{
          objectPosition: preset.cameraPosition,
          filter: preset.baseFilter,
        }}
        className="absolute inset-0 h-full w-full object-cover select-none"
      />

      {/* Async Pre-Cached 3s Idle Video Loop (upgrades portrait seamlessly when ready) */}
      {idleVideoUrl && (
        <motion.video
          key={`idle-vid-${suspect.id}-${idleVideoUrl}`}
          src={idleVideoUrl}
          autoPlay
          loop
          muted
          playsInline
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
          style={{
            objectPosition: preset.cameraPosition,
            filter: preset.baseFilter,
          }}
          className="absolute inset-0 h-full w-full object-cover select-none"
        />
      )}

      {/* Mood Wash */}
      <div
        className="absolute inset-0 transition-colors duration-700"
        style={{ backgroundColor: preset.tintOverlay }}
      />

      {/* Subtle Overhead Cone Light & Outer Frame Vignette */}
      <div
        className="noir-spotlight-breath absolute inset-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(ellipse 46% 56% at 36% 28%, ${preset.spotlightColor} 0%, rgba(7,8,11,0) 64%),
            radial-gradient(circle at 46% 40%, transparent 34%, rgba(5,6,8,0.58) 78%, rgba(4,5,7,0.92) 100%)`,
        }}
      />

      {/* Live Tungsten Spotlight Dust Motes */}
      <SpotlightDustCanvas enabled={!reducedMotion} />

      {/* Top Corner Contrast Protection (keeps Polaroids & [B][W][Esc] crisp) */}
      <div
        className="absolute inset-x-0 top-0 h-32"
        style={{
          background:
            "linear-gradient(180deg, rgba(5,6,9,0.78) 0%, rgba(5,6,9,0) 100%)",
        }}
      />

      {/* Bottom Cinema Subtitle Scrim — borderless gradient for high-contrast text */}
      <div
        className="absolute inset-x-0 bottom-0 h-[56%]"
        style={{
          background:
            "linear-gradient(180deg, rgba(6,7,10,0) 0%, rgba(6,7,10,0.62) 34%, rgba(6,7,10,0.94) 72%, rgba(5,6,9,0.99) 100%)",
        }}
      />

      {/* Lawyered-Up Venetian Blinds Shutdown */}
      {suspect.lawyered_up && (
        <div className="noir-blinds absolute inset-0 flex items-center justify-center bg-slate-950/48">
          <div className="border-2 border-oxblood-border bg-obsidian/94 px-8 py-4 text-center shadow-2xl">
            <div className="flex items-center justify-center gap-2 font-mono text-xs font-bold tracking-[0.24em] text-oxblood-border uppercase">
              <Lock className="h-4 w-4" />
              Counsel Invoked
            </div>
            <p className="mt-1 font-serif text-2xl font-semibold text-parchment">
              {suspect.name} has ended questioning.
            </p>
          </div>
        </div>
      )}

      {/* On-Body Diegetic ◎ Observation Reticle (replaces [bracketed] subtitle text) */}
      {!suspect.lawyered_up && (Boolean(demeanorCue) || suspect.visual_tell !== "calm") && (
        <button
          type="button"
          id="suspect-focus-reticle"
          onClick={onTriggerObserve}
          title="Observe suspect body language closely"
          className="group pointer-events-auto absolute top-[49%] left-[33%] z-20 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-2 md:flex cursor-pointer"
        >
          <span className="relative flex h-9 w-9 items-center justify-center rounded-full border border-gold-bright/85 bg-obsidian/55 text-gold-bright shadow-[0_0_20px_rgba(200,155,60,0.45)] backdrop-blur-[1px] transition group-hover:scale-110 group-hover:border-white group-hover:bg-oxblood/85 group-hover:text-white">
            {!reducedMotion && (
              <span className="absolute inset-0 rounded-full border border-gold-bright/55 animate-ping" />
            )}
            <Eye className="h-4 w-4" />
          </span>
          <span className="border border-gold/40 bg-obsidian/88 px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.16em] text-gold-bright uppercase opacity-0 transition group-hover:opacity-100">
            Observe Tell
          </span>
        </button>
      )}

      {/* Mid-Right Observation Lens + Pre-Cached Tell Cutaway */}
      <TellCutawayInsert
        caseId={caseId}
        suspectId={suspect.id}
        tell={suspect.visual_tell}
        demeanorCue={demeanorCue}
        fallbackPortraitSrc={activeSrc || fallbackSrc}
        turnTriggerKey={turnTriggerKey}
        turnNumber={turnsCount}
        replayNonce={tellReplayNonce}
        sfxMuted={sfxMuted}
        suppressed={suppressedCutaway}
        sideFolderOpen={sideFolderOpen}
      />

      {/* Dramatic Contradiction / Verdict Stamp Slam (Borderless Film Moment) */}
      <AnimatePresence>
        {lastVerdict && (
          <motion.div
            key={verdictKey}
            initial={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 1.45, rotate: -6 }
            }
            animate={{ opacity: 1, scale: 1, rotate: -2 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 360, damping: 24 }}
            className={`absolute top-28 right-8 z-30 border-2 px-6 py-3 shadow-[0_18px_40px_rgba(0,0,0,0.85)] ${
              lastVerdict.outcome === "cracked"
                ? "border-oxblood-border bg-oxblood text-white"
                : "border-gold/70 bg-obsidian/92 text-parchment"
            }`}
          >
            <div className="flex items-center gap-2 font-mono text-sm font-bold tracking-[0.2em] uppercase">
              {lastVerdict.outcome === "cracked" ? (
                <AlertTriangle className="h-4 w-4 text-gold-bright" />
              ) : (
                <Scale className="h-4 w-4 text-gold-bright" />
              )}
              {lastVerdict.outcome === "cracked"
                ? lastVerdict.trap_type === "guilty_knowledge"
                  ? "Guilty Knowledge Slip!"
                  : "Contradiction Exposed"
                : "Alibi Held Firm"}
            </div>
            <div className="mt-0.5 font-mono text-xs font-bold tracking-wider text-parchment/90">
              Decisions Gate: {Math.round(lastVerdict.decision_confidence * 100)}%
              {lastVerdict.outcome !== "cracked" &&
                ` • Patience ${lastVerdict.patience_pips}/2`}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Subtle 35mm Film Grain */}
      <div className="noir-grain absolute inset-0 opacity-[0.045]" />
    </div>
  );
}
