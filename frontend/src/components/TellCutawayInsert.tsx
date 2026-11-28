import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { VisualTell } from "../types/api";
import { sfx } from "../lib/audio";
import handTremorClip from "../assets/noir/tells/hand_tremor.mp4";
import eyeDartClip from "../assets/noir/tells/eye_dart.mp4";
import sweatNervousClip from "../assets/noir/tells/sweat_nervous.mp4";
import defensiveGlareClip from "../assets/noir/tells/defensive_glare.mp4";
import rattledCrackClip from "../assets/noir/tells/rattled_crack.mp4";

export const ACTIVE_TELL_META: Partial<
  Record<VisualTell, { src: string; tag: string; crimson?: boolean }>
> = {
  hand_tremor: { src: handTremorClip, tag: "TELL • HAND TREMOR" },
  eye_dart: { src: eyeDartClip, tag: "TELL • EVASIVE GLANCE" },
  sweat_nervous: { src: sweatNervousClip, tag: "TELL • NERVOUS SWEAT" },
  defensive_glare: { src: defensiveGlareClip, tag: "TELL • DEFENSIVE SLAM" },
  rattled_crack: {
    src: rattledCrackClip,
    tag: "TELL • SHATTERED COMPOSURE",
    crimson: true,
  },
};

interface TellCutawayInsertProps {
  suspectId: string;
  tell: VisualTell;
  turnTriggerKey: string;
  replayNonce: number;
  sfxMuted: boolean;
}

export function TellCutawayInsert({
  suspectId,
  tell,
  turnTriggerKey,
  replayNonce,
  sfxMuted,
}: TellCutawayInsertProps) {
  const reducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const prevTriggerRef = useRef<string>(turnTriggerKey);
  const prevReplayRef = useRef<number>(replayNonce);
  const timerRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const meta = ACTIVE_TELL_META[tell];

  useEffect(() => {
    const triggerChanged = prevTriggerRef.current !== turnTriggerKey;
    const replayRequested =
      replayNonce > 0 && prevReplayRef.current !== replayNonce;
    prevTriggerRef.current = turnTriggerKey;
    prevReplayRef.current = replayNonce;

    if (!meta) {
      setVisible(false);
      return;
    }

    if (triggerChanged || replayRequested) {
      sfx.playTellFoley(tell);
      setVisible(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setVisible(false);
      }, 4000);
    }
  }, [suspectId, tell, turnTriggerKey, replayNonce, meta]);

  useEffect(() => {
    const el = videoRef.current;
    if (!visible || !el) return;
    el.volume = 0.72;
    el.muted = sfxMuted;
    if (!reducedMotion) {
      el.play().catch(() => {
        el.muted = true;
        void el.play().catch(() => {});
      });
    }
  }, [visible, sfxMuted, reducedMotion, meta?.src]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <AnimatePresence>
      {visible && meta && (
        <motion.div
          key={`${suspectId}-${tell}-${replayNonce}-${turnTriggerKey}`}
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0, x: 18, scale: 0.96 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 12 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
          aria-label={meta.tag}
          data-tell-cutaway={tell}
          className={`pointer-events-none fixed right-6 top-[27%] z-25 hidden aspect-video w-[256px] overflow-hidden border bg-obsidian shadow-[0_22px_50px_rgba(0,0,0,0.92)] md:block lg:right-9 lg:w-[296px] ${
            meta.crimson ? "border-oxblood-border" : "border-gold/65"
          }`}
        >
          <video
            ref={videoRef}
            src={meta.src}
            autoPlay={!reducedMotion}
            loop={!reducedMotion}
            muted={sfxMuted}
            playsInline
            className="h-full w-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 50% 45%, transparent 45%, rgba(4,5,7,0.68) 100%)",
            }}
          />
          <div
            className={`absolute bottom-2 left-2 px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.18em] uppercase ${
              meta.crimson
                ? "bg-oxblood text-white"
                : "bg-obsidian/88 text-gold-bright"
            }`}
          >
            {meta.tag}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
