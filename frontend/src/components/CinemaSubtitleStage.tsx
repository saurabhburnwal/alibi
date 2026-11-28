import { useEffect, useRef, useState, type FormEvent } from "react";
import { useReducedMotion } from "motion/react";
import { Mic, MicOff, ScrollText, Volume2 } from "lucide-react";
import type { PublicSuspect, TranscriptTurnView, VisualTell } from "../types/api";
import {
  findMentionedSuspectNames,
  splitIntoPinnableSentences,
} from "../lib/sentences";
import { sfx } from "../lib/audio";

export interface StreamingDraft {
  mode: "ask" | "confront";
  suspectId: string;
  question?: string;
  pinnedQuote?: string;
  evidenceTitle?: string;
  verdict?: {
    outcome: "cracked" | "held_firm";
    decision_confidence: number;
    trap_type: "contradiction" | "guilty_knowledge";
    patience_pips: number;
    lawyered_up: boolean;
  };
  text: string;
}

const WHISPER_BY_TELL: Record<VisualTell, string> = {
  calm: "Breathing measured; holds steady eye contact across the oak table.",
  eye_dart: "Glances sharply toward the corridor door as timelines narrow.",
  hand_tremor: "Knuckles whiten against the chair spindle under pressure.",
  sweat_nervous: "Swallows hard beneath the overhead lamp; collar dampens.",
  defensive_glare: "Jaws tighten; leans back sharply against the chair.",
  rattled_crack: "Voice fractures; scrambles to patch the exposed contradiction.",
  lawyered_up: "Folds arms flat across chest; refuses another word.",
};

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface CinemaSubtitleStageProps {
  suspect: PublicSuspect;
  allSuspects: PublicSuspect[];
  turns: TranscriptTurnView[];
  demeanorTell: string | null;
  probes: string[];
  pinnedQuote: string | null;
  pinnedSuspectId: string | null;
  streaming: StreamingDraft | null;
  busy: boolean;
  onPinQuote: (sentence: string) => void;
  onAsk: (question: string) => void;
  onSpeakText: (text: string) => void;
  onReplayTell?: () => void;
  onOpenHistory: () => void;
}

export function CinemaSubtitleStage({
  suspect,
  allSuspects,
  turns,
  demeanorTell,
  probes,
  pinnedQuote,
  pinnedSuspectId,
  streaming,
  busy,
  onPinQuote,
  onAsk,
  onSpeakText,
  onReplayTell,
  onOpenHistory,
}: CinemaSubtitleStageProps) {
  const reducedMotion = useReducedMotion();
  const [customOpen, setCustomOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [listening, setListening] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const latestTurn = turns.length ? turns[turns.length - 1] : null;
  const activeStreaming =
    streaming && streaming.suspectId === suspect.id ? streaming : null;

  const displayText = activeStreaming
    ? activeStreaming.text
    : latestTurn
      ? latestTurn.reply
      : suspect.opening_statement || "";

  const revealKey = activeStreaming
    ? `stream-${suspect.id}-${activeStreaming.mode}`
    : latestTurn
      ? `turn-${suspect.id}-${latestTurn.turn_number}`
      : `open-${suspect.id}`;

  const [revealedChars, setRevealedChars] = useState<number>(
    reducedMotion ? Number.MAX_SAFE_INTEGER : 0
  );

  useEffect(() => {
    if (reducedMotion || activeStreaming) {
      setRevealedChars(Number.MAX_SAFE_INTEGER);
      return;
    }
    const total = displayText.length;
    setRevealedChars(Math.min(34, total));
    if (total <= 34) return;

    const timer = window.setInterval(() => {
      setRevealedChars((prev) => {
        if (prev >= total) {
          window.clearInterval(timer);
          return total;
        }
        sfx.typeTick();
        return Math.min(total, prev + 4);
      });
    }, 18);

    return () => window.clearInterval(timer);
  }, [revealKey, reducedMotion, activeStreaming, displayText]);

  const isTypingFinished =
    Boolean(activeStreaming) || revealedChars >= displayText.length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (busy || suspect.lawyered_up) return;
      if (e.key === "/") {
        e.preventDefault();
        setCustomOpen(true);
        window.setTimeout(() => inputRef.current?.focus(), 30);
      } else if (["1", "2", "3"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (probes[idx]) {
          e.preventDefault();
          onAsk(probes[idx]);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [probes, busy, suspect.lawyered_up, onAsk]);

  const handleSubmitCustom = (e: FormEvent) => {
    e.preventDefault();
    const clean = question.trim();
    if (!clean || busy || suspect.lawyered_up) return;
    onAsk(clean);
    setQuestion("");
    setCustomOpen(false);
  };

  const handleMic = () => {
    const SR =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecLike })
        .webkitSpeechRecognition;
    if (!SR) return;

    const rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    setCustomOpen(true);
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || "";
      if (transcript.trim()) {
        setQuestion(transcript.trim());
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const stageWhisper =
    demeanorTell ||
    WHISPER_BY_TELL[suspect.visual_tell] ||
    WHISPER_BY_TELL.calm;

  const isConfrontation =
    activeStreaming?.mode === "confront" ||
    (!activeStreaming && latestTurn?.entry_type === "confront");

  const renderSubtitleSentences = (text: string) => {
    const sentences = splitIntoPinnableSentences(text);
    return (
      <div className="cinema-subtitle flex flex-wrap justify-center gap-x-2 gap-y-1 text-center text-[22px] leading-[1.52] text-parchment sm:text-[24px]">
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
              title="Click line to challenge in Case Folder"
              className={`cursor-pointer rounded-[2px] px-1.5 py-0.5 text-center transition ${
                isPinned
                  ? "oxblood-pin-highlight underline decoration-oxblood-border underline-offset-4"
                  : mentioned.length > 0
                    ? "underline decoration-gold-bright/80 decoration-dotted underline-offset-4 hover:bg-oxblood/30 hover:text-white"
                    : "hover:bg-oxblood/28 hover:underline hover:decoration-oxblood-border hover:underline-offset-4"
              }`}
            >
              {sentence}
            </button>
          );
        })}
      </div>
    );
  };

  const hasActiveTellClip =
    !suspect.lawyered_up &&
    [
      "hand_tremor",
      "eye_dart",
      "sweat_nervous",
      "defensive_glare",
      "rattled_crack",
    ].includes(suspect.visual_tell);

  return (
    <div className="relative z-20 mx-auto mt-auto flex w-full max-w-4xl flex-col items-center px-4 pb-5 pt-4 text-center sm:px-8 sm:pb-7">
      {/* Behavioral Cue Whisper + Optional Tell Replay */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <p className="cinema-subtitle font-serif text-[15px] italic text-parchment-muted sm:text-base">
          [{stageWhisper}]
        </p>
        {hasActiveTellClip && onReplayTell && (
          <button
            type="button"
            id="replay-tell-btn"
            onClick={onReplayTell}
            title="Replay suspect physical tell close-up"
            className="hidden font-mono text-[11px] font-bold tracking-[0.14em] text-gold uppercase transition hover:text-gold-bright md:inline-block cursor-pointer drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
          >
            [Replay Tell]
          </button>
        )}
      </div>

      {/* Borderless Speaker Label + Inline Audio/Log Triggers */}
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-3 font-mono text-xs font-bold tracking-[0.2em] uppercase">
        <span className="text-gold-bright drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
          {suspect.name}
        </span>
        <span className="text-white/30">•</span>
        <span className="text-parchment-muted">{suspect.role}</span>

        {displayText && (
          <button
            type="button"
            onClick={() => onSpeakText(displayText)}
            title="Play suspect voice"
            className="inline-flex items-center gap-1 text-parchment-muted hover:text-gold-bright cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          id="open-history-btn"
          onClick={onOpenHistory}
          className="inline-flex items-center gap-1 text-gold/90 hover:text-gold-bright cursor-pointer"
        >
          <ScrollText className="h-3.5 w-3.5" />
          [T] Log ({turns.length + (suspect.opening_statement ? 1 : 0)})
        </button>
      </div>

      {/* Confrontation Challenged Quote Recap (if active or latest turn) */}
      {isConfrontation && (
        <div className="cinema-subtitle mt-2 max-w-2xl font-serif text-[15px] italic text-red-200/90">
          Challenged &ldquo;
          {activeStreaming
            ? activeStreaming.pinnedQuote
            : latestTurn?.pinned_quote}
          &rdquo; with{" "}
          <span className="font-mono text-xs not-italic font-bold text-gold-bright uppercase">
            [{activeStreaming ? activeStreaming.evidenceTitle : latestTurn?.evidence_title}]
          </span>
        </div>
      )}

      {/* Borderless Cinema Subtitle Lines */}
      <div
        onClick={() => {
          if (!isTypingFinished) setRevealedChars(displayText.length);
        }}
        className="mt-2.5 max-w-3xl"
      >
        {activeStreaming ? (
          <p className="cinema-subtitle text-center text-[22px] leading-[1.52] text-parchment sm:text-[24px]">
            {activeStreaming.text || "..."}
            <span className="ml-1 inline-block h-5 w-1.5 animate-pulse bg-gold-bright align-middle" />
          </p>
        ) : isTypingFinished ? (
          renderSubtitleSentences(displayText)
        ) : (
          <p className="cinema-subtitle text-center text-[22px] leading-[1.52] text-parchment sm:text-[24px]">
            {displayText.slice(0, revealedChars)}
            <span className="ml-1 inline-block h-5 w-1.5 animate-pulse bg-gold-bright align-middle" />
          </p>
        )}
      </div>

      {/* Numbered Dialogue Options (Zero Boxes — L.A. Noire / Disco Elysium List) */}
      {!suspect.lawyered_up && (
        <div className="mt-4 w-full max-w-2xl border-t border-white/12 pt-3">
          {probes.length > 0 && (
            <div className="flex flex-col items-start gap-1 text-left">
              {probes.slice(0, 3).map((probe, idx) => (
                <button
                  key={`${idx}-${probe}`}
                  type="button"
                  disabled={busy}
                  onClick={() => onAsk(probe)}
                  className="group cinema-subtitle flex w-full items-baseline gap-2.5 py-0.5 text-left transition disabled:opacity-45 cursor-pointer"
                >
                  <span className="shrink-0 font-mono text-xs font-bold tracking-wider text-gold group-hover:text-gold-bright">
                    [{idx + 1}]
                  </span>
                  <span className="font-serif text-[17.5px] leading-snug text-parchment/88 transition group-hover:translate-x-1 group-hover:text-gold-bright sm:text-[18.5px]">
                    {probe}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Minimal Bottom Prompt Actions */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-5 font-mono text-xs font-bold tracking-[0.14em] uppercase">
            <button
              type="button"
              onClick={() => {
                setCustomOpen((v) => !v);
                if (!customOpen) {
                  window.setTimeout(() => inputRef.current?.focus(), 30);
                }
              }}
              className={`transition cursor-pointer ${
                customOpen
                  ? "text-gold-bright"
                  : "text-parchment-muted hover:text-parchment"
              }`}
            >
              <span className="text-gold">[/]</span>{" "}
              {customOpen ? "Hide Custom Line" : "Ask Custom Question"}
            </button>

            <button
              type="button"
              onClick={handleMic}
              disabled={busy}
              className={`inline-flex items-center gap-1.5 transition cursor-pointer ${
                listening
                  ? "text-oxblood-border"
                  : "text-parchment-muted hover:text-parchment"
              }`}
            >
              {listening ? (
                <MicOff className="h-3.5 w-3.5" />
              ) : (
                <Mic className="h-3.5 w-3.5 text-gold" />
              )}
              {listening ? "Listening..." : "Speak Aloud"}
            </button>

            <span className="hidden text-parchment-muted/75 sm:inline">
              • Hover subtitle &amp; click to challenge lie
            </span>
          </div>

          {/* On-Demand Minimal Single-Underline Custom Typewriter Prompt */}
          {customOpen && (
            <form
              onSubmit={handleSubmitCustom}
              className="mt-2.5 flex items-center gap-3 border-b border-gold/65 pb-1.5"
            >
              <span className="font-mono text-sm font-bold text-gold">&gt;</span>
              <input
                ref={inputRef}
                id="question-input"
                type="text"
                maxLength={2000}
                disabled={busy}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Type your own question and press Enter..."
                className="min-w-0 flex-1 bg-transparent font-serif text-lg text-parchment placeholder:text-parchment-muted/60 focus:outline-none"
              />
              <button
                id="ask-submit-btn"
                type="submit"
                disabled={busy || !question.trim()}
                className="font-mono text-xs font-bold tracking-wider text-gold-bright uppercase hover:text-white disabled:opacity-40 cursor-pointer"
              >
                Ask →
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
