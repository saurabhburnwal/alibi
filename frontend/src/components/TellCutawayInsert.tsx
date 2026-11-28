import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Eye, X } from "lucide-react";
import type { VisualTell } from "../types/api";
import { sfx } from "../lib/audio";
import { WirePaperclip } from "./NoirPaperHardware";
import handTremorClip from "../assets/noir/tells/hand_tremor.mp4";
import eyeDartClip from "../assets/noir/tells/eye_dart.mp4";
import sweatNervousClip from "../assets/noir/tells/sweat_nervous.mp4";
import defensiveGlareClip from "../assets/noir/tells/defensive_glare.mp4";
import rattledCrackClip from "../assets/noir/tells/rattled_crack.mp4";

export const ACTIVE_TELL_META: Partial<
  Record<VisualTell, { src: string; tag: string; crimson?: boolean; cue: string }>
> = {
  hand_tremor: {
    src: handTremorClip,
    tag: "OBSERVED • HAND TREMOR",
    cue: "Knuckles whiten against the chair spindle under pressure.",
  },
  eye_dart: {
    src: eyeDartClip,
    tag: "OBSERVED • EVASIVE GLANCE",
    cue: "Glances sharply toward the corridor door as timelines narrow.",
  },
  sweat_nervous: {
    src: sweatNervousClip,
    tag: "OBSERVED • NERVOUS TENSION",
    cue: "Restless hands crumple a white linen handkerchief.",
  },
  defensive_glare: {
    src: defensiveGlareClip,
    tag: "OBSERVED • DEFENSIVE SLAM",
    cue: "Fists clench tightly along the interrogation table edge.",
  },
  rattled_crack: {
    src: rattledCrackClip,
    tag: "OBSERVED • SHATTERED COMPOSURE",
    crimson: true,
    cue: "Jolts against the wood table, sending ripples across the water glass.",
  },
};

const loadedObsPhotos = new Map<string, string>();

function formatHandwrittenChin(
  cue: string,
  tell: VisualTell,
  turnNumber?: number
): string {
  const turnTag = `Turn ${typeof turnNumber === "number" ? turnNumber : 0}`;
  let short = cue
    .replace(/^\[|\]$/g, "")
    .replace(/[.]+$/, "")
    .trim();
  if (!short) {
    short = tell.replace(/_/g, " ");
  }
  short = short.charAt(0).toUpperCase() + short.slice(1);
  return `${short} — ${turnTag}`;
}

interface TellCutawayInsertProps {
  caseId: string;
  suspectId: string;
  tell: VisualTell;
  demeanorCue: string | null;
  fallbackPortraitSrc: string;
  turnTriggerKey: string;
  turnNumber?: number;
  replayNonce: number;
  sfxMuted: boolean;
  suppressed?: boolean;
  sideFolderOpen?: boolean;
  onDismiss?: () => void;
}

export function TellCutawayInsert({
  caseId,
  suspectId,
  tell,
  demeanorCue,
  fallbackPortraitSrc,
  turnTriggerKey,
  turnNumber,
  replayNonce,
  sfxMuted,
  suppressed = false,
  sideFolderOpen = false,
  onDismiss,
}: TellCutawayInsertProps) {
  const reducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [viewMode, setViewMode] = useState<"motion" | "detail">("motion");
  const prevTriggerRef = useRef<string>(turnTriggerKey);
  const prevReplayRef = useRef<number>(replayNonce);
  const timerRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const tellMeta = ACTIVE_TELL_META[tell];
  const cleanCue = (demeanorCue || "").replace(/^\[|\]$/g, "").trim();
  const effectiveCue = cleanCue || tellMeta?.cue || "";

  const obsUrl =
    caseId && suspectId && effectiveCue
      ? `/cases/${caseId}/suspects/${suspectId}/observation-photo?cue=${encodeURIComponent(
          effectiveCue
        )}`
      : "";

  const [loadedObsUrl, setLoadedObsUrl] = useState<string | null>(() =>
    obsUrl && loadedObsPhotos.has(obsUrl) ? obsUrl : null
  );

  // Preload custom gemini-3.1-flash-lite-image close-up macro of the exact cue detail
  useEffect(() => {
    if (!obsUrl) {
      setLoadedObsUrl(null);
      return;
    }
    if (loadedObsPhotos.has(obsUrl)) {
      setLoadedObsUrl(obsUrl);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      loadedObsPhotos.set(obsUrl, obsUrl);
      if (!cancelled) setLoadedObsUrl(obsUrl);
    };
    img.onerror = () => {
      if (!cancelled) setLoadedObsUrl(null);
    };
    img.src = obsUrl;

    return () => {
      cancelled = true;
    };
  }, [obsUrl]);

  const prevCueRef = useRef<string>(cleanCue);

  useEffect(() => {
    const triggerChanged = prevTriggerRef.current !== turnTriggerKey;
    const cueArrived = Boolean(cleanCue && prevCueRef.current !== cleanCue);
    const replayRequested =
      replayNonce > 0 && prevReplayRef.current !== replayNonce;
    prevTriggerRef.current = turnTriggerKey;
    prevReplayRef.current = replayNonce;
    prevCueRef.current = cleanCue;

    if (!tellMeta && !effectiveCue) {
      setVisible(false);
      return;
    }

    if (triggerChanged || cueArrived || replayRequested) {
      if (tellMeta) sfx.playTellFoley(tell);
      if (!tellMeta) setViewMode("detail");
      else if (triggerChanged) setViewMode("motion");
      setVisible(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(
        () => {
          setVisible(false);
        },
        replayRequested ? 6500 : 4500
      );
    }
  }, [suspectId, tell, turnTriggerKey, replayNonce, tellMeta, effectiveCue, cleanCue]);

  useEffect(() => {
    if (suppressed && visible) {
      setVisible(false);
    }
  }, [suppressed, visible]);

  useEffect(() => {
    const el = videoRef.current;
    if (!visible || !el || !tellMeta || viewMode !== "motion") return;
    el.volume = 0.72;
    el.muted = sfxMuted;
    if (!reducedMotion) {
      el.play().catch(() => {
        el.muted = true;
        void el.play().catch(() => {});
      });
    }
  }, [visible, sfxMuted, reducedMotion, tellMeta, viewMode]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const showVideo = Boolean(tellMeta && viewMode === "motion");
  const isCrimson = Boolean(tellMeta?.crimson);
  const tagLabel = tellMeta?.tag || "OBSERVATION • LIVE DETAIL";
  const captionText = effectiveCue || "Subtle posture shift noted.";
  const handwrittenNote = formatHandwrittenChin(captionText, tell, turnNumber);

  return (
    <AnimatePresence>
      {visible && !suppressed && (tellMeta || effectiveCue) && (
        <motion.div
          key={`${suspectId}-${tell}-${replayNonce}-${turnTriggerKey}`}
          initial={
            reducedMotion
              ? { opacity: 1 }
              : { opacity: 0, x: 18, scale: 0.96, rotate: 3 }
          }
          animate={{ opacity: 1, x: 0, scale: 1, rotate: 1.5 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 12 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
          aria-label={tagLabel}
          data-tell-cutaway={tell}
          className={`polaroid-card pointer-events-auto fixed top-[16%] z-[90] block w-[296px] p-2.5 pb-3.5 shadow-[0_28px_68px_rgba(0,0,0,0.95)] lg:w-[328px] ${
            sideFolderOpen
              ? "right-4 md:right-auto md:left-[38%] lg:left-[39%]"
              : "right-4 md:right-6 lg:right-9"
          } ${isCrimson ? "ring-2 ring-oxblood" : ""}`}
        >
          <WirePaperclip className="pointer-events-none absolute -top-3.5 right-16 z-30 rotate-3" />

          {/* Close-Up Lens Media Area */}
          <div className="relative aspect-video w-full overflow-hidden border border-paper-border bg-obsidian">
            {showVideo && tellMeta ? (
              <video
                ref={videoRef}
                src={tellMeta.src}
                autoPlay={!reducedMotion}
                loop={!reducedMotion}
                muted={sfxMuted}
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <motion.img
                src={loadedObsUrl || fallbackPortraitSrc}
                alt={captionText}
                initial={reducedMotion ? false : { scale: loadedObsUrl ? 1.0 : 1.35 }}
                animate={
                  reducedMotion
                    ? undefined
                    : { scale: loadedObsUrl ? [1.0, 1.07, 1.02] : [1.35, 1.46, 1.38] }
                }
                transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
                style={{
                  objectPosition: loadedObsUrl ? "50% 50%" : "36% 62%",
                  filter: "contrast(1.12) sepia(0.1)",
                }}
                className="h-full w-full object-cover"
              />
            )}

            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 50% 45%, transparent 45%, rgba(4,5,7,0.68) 100%)",
              }}
            />

            {/* Top Controls: Switch Detail Photo / Motion Clip + Dismiss */}
            <div className="absolute top-2 right-2 left-2 flex items-center justify-between gap-2">
              <span
                className={`px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.14em] uppercase ${
                  isCrimson
                    ? "bg-oxblood text-white"
                    : "bg-obsidian/88 text-gold-bright"
                }`}
              >
                <Eye className="mr-1 inline h-3 w-3" />
                {tagLabel}
              </span>

              <div className="flex items-center gap-1">
                {tellMeta && loadedObsUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setViewMode((m) => (m === "motion" ? "detail" : "motion"))
                    }
                    className="border border-gold/45 bg-obsidian/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-gold-bright uppercase hover:bg-gold hover:text-obsidian cursor-pointer"
                  >
                    {viewMode === "motion" ? "Detail" : "Motion"}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close observation lens"
                  onClick={() => {
                    setVisible(false);
                    onDismiss?.();
                  }}
                  className="bg-obsidian/85 p-1 text-parchment-muted hover:text-white cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Polaroid Bottom Chin with Handwritten Marker Note */}
          <div className="px-1 pt-2" title={captionText}>
            <p className="font-hand text-[19px] font-semibold leading-snug text-[#261a0e]">
              {handwrittenNote}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
