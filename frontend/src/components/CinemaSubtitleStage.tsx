import { useEffect, useRef, useState, type FormEvent } from "react";
import { useReducedMotion } from "motion/react";
import { Eye, Mic, MicOff, ScrollText, Volume2 } from "lucide-react";
import type { PublicSuspect, TranscriptTurnView } from "../types/api";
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
  sideFolderOpen?: boolean;
  tutorialHighlightSentence?: string | null;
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
  sideFolderOpen = false,
  tutorialHighlightSentence = null,
  busy,
  onPinQuote,
  onAsk,
  onSpeakText,
  onReplayTell,
  onOpenHistory,
}: CinemaSubtitleStageProps) {
  const reducedMotion = useReducedMotion();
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
        window.setTimeout(() => inputRef.current?.focus(), 20);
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

  const hasObserveCue =
    !suspect.lawyered_up &&
    (Boolean(demeanorTell && demeanorTell.trim()) || suspect.visual_tell !== "calm");

  const isConfrontation =
    activeStreaming?.mode === "confront" ||
    (!activeStreaming && latestTurn?.entry_type === "confront");

  const renderSubtitleSentences = (text: string) => {
    const sentences = splitIntoPinnableSentences(text);
    return (
      <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 text-left font-serif text-[20px] leading-[1.45] text-parchment sm:text-[22px]">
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
              title="Click sentence to challenge in Case Folder"
              className={`cursor-pointer rounded-[2px] px-1 py-0.5 text-left transition ${
                isPinned
                  ? "oxblood-pin-highlight underline decoration-oxblood-border underline-offset-4"
                  : isTutorialTarget
                    ? "ring-2 ring-emerald-400 bg-emerald-950/75 text-white shadow-[0_0_20px_rgba(16,185,129,0.55)]"
                    : mentioned.length > 0
                      ? "underline decoration-gold-bright/80 decoration-dotted underline-offset-4 hover:bg-oxblood/30 hover:text-white"
                      : "hover:bg-oxblood/28 hover:underline hover:decoration-oxblood-border hover:underline-offset-4"
              }`}
            >
              {isTutorialTarget && (
                <span className="mr-1.5 inline-block rounded-[2px] bg-emerald-400 px-1.5 py-0.5 align-middle font-mono text-[10px] font-extrabold tracking-wider text-obsidian uppercase animate-pulse">
                  ★ Click Lie
                </span>
              )}
              {sentence}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className={`relative z-20 mt-auto flex w-full flex-col items-stretch px-4 pb-4 pt-3 transition-[padding] duration-200 md:pl-6 ${
        sideFolderOpen
          ? "md:pr-[calc(clamp(420px,46vw,690px)+2rem)]"
          : "md:pr-[296px]"
      }`}
    >
      {/* Framed Noir Witness Speech Slate Box */}
      <div className="w-full rounded-[3px] border border-gold/30 bg-[#0b0d12]/92 px-4 py-3 text-left shadow-[0_18px_44px_rgba(0,0,0,0.92)] backdrop-blur-[2px]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5 font-mono text-[11px] font-bold tracking-[0.18em] uppercase">
          <div className="flex items-center gap-2">
            <span className="text-gold-bright">{suspect.name}</span>
            <span className="text-white/30">•</span>
            <span className="text-parchment-muted">Turn {turns.length}</span>
          </div>

          <div className="flex items-center gap-3">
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

            {hasObserveCue && onReplayTell && (
              <button
                type="button"
                id="observe-suspect-btn"
                onClick={onReplayTell}
                title="Inspect suspect body language close-up"
                className="hidden items-center gap-1 text-gold/90 transition hover:text-gold-bright md:inline-flex cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                Observe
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
        </div>

        {/* Confrontation Challenged Quote Recap (if active or latest turn) */}
        {isConfrontation && (
          <div className="mt-2 border-l-2 border-oxblood-border bg-oxblood/15 px-2.5 py-1 font-serif text-[14px] italic text-red-200/95">
            Challenged &ldquo;
            {activeStreaming
              ? activeStreaming.pinnedQuote
              : latestTurn?.pinned_quote}
            &rdquo; with{" "}
            <span className="font-mono text-[11px] not-italic font-bold text-gold-bright uppercase">
              [{activeStreaming ? activeStreaming.evidenceTitle : latestTurn?.evidence_title}]
            </span>
          </div>
        )}

        {/* Pinnable Witness Lines */}
        <div
          onClick={() => {
            if (!isTypingFinished) setRevealedChars(displayText.length);
          }}
          className="mt-2"
        >
          {activeStreaming ? (
            <p className="text-left font-serif text-[20px] leading-[1.45] text-parchment sm:text-[22px]">
              {activeStreaming.text || "..."}
              <span className="ml-1 inline-block h-5 w-1.5 animate-pulse bg-gold-bright align-middle" />
            </p>
          ) : isTypingFinished ? (
            renderSubtitleSentences(displayText)
          ) : (
            <p className="text-left font-serif text-[20px] leading-[1.45] text-parchment sm:text-[22px]">
              {displayText.slice(0, revealedChars)}
              <span className="ml-1 inline-block h-5 w-1.5 animate-pulse bg-gold-bright align-middle" />
            </p>
          )}
        </div>
      </div>

      {/* Framed (1) (2) (3) Interrogation Choice Bars */}
      {!suspect.lawyered_up && (
        <>
          {probes.length > 0 && (
            <div className="mt-2 flex w-full flex-col gap-1.5">
              {probes.slice(0, 3).map((probe, idx) => (
                <button
                  key={`${idx}-${probe}`}
                  type="button"
                  disabled={busy}
                  onClick={() => onAsk(probe)}
                  className={`group flex w-full items-center gap-3 rounded-[3px] border px-3.5 py-2 text-left transition disabled:opacity-45 cursor-pointer ${
                    idx === 0
                      ? "border-gold/65 bg-[#16130f]/94 shadow-[0_0_16px_rgba(200,155,60,0.14)] hover:border-gold-bright"
                      : "border-white/15 bg-[#0d0f14]/92 hover:border-gold-bright/75 hover:bg-[#171410]/95"
                  }`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-gold/55 font-mono text-[11px] font-bold text-gold-bright group-hover:border-gold-bright group-hover:bg-gold group-hover:text-obsidian">
                    {idx + 1}
                  </span>
                  <span className="font-serif text-[16.5px] leading-snug text-parchment group-hover:text-white">
                    {probe}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Always-Visible Custom Question Bar */}
          <form
            onSubmit={handleSubmitCustom}
            className="mt-2 flex w-full items-stretch gap-1.5"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-[3px] border border-white/18 bg-[#090b0f]/94 px-3 py-1.5 focus-within:border-gold/75">
              <span className="font-mono text-xs font-bold text-gold/80">✎</span>
              <input
                ref={inputRef}
                id="question-input"
                type="text"
                maxLength={2000}
                disabled={busy}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Type your own interrogation question..."
                className="min-w-0 flex-1 bg-transparent font-serif text-[16px] text-parchment placeholder:text-parchment-muted/65 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleMic}
              disabled={busy}
              title={listening ? "Listening..." : "Speak Aloud"}
              aria-label={listening ? "Listening..." : "Speak Aloud"}
              className={`inline-flex items-center justify-center rounded-[3px] border px-2.5 transition cursor-pointer ${
                listening
                  ? "border-oxblood-border bg-oxblood/25 text-oxblood-border"
                  : "border-gold/35 bg-[#141210]/94 text-gold hover:border-gold-bright hover:text-gold-bright"
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>

            <button
              id="ask-submit-btn"
              type="submit"
              disabled={busy || !question.trim()}
              className="rounded-[3px] border border-gold-bright/80 bg-gold px-4 py-1.5 font-mono text-xs font-bold tracking-[0.14em] text-obsidian uppercase hover:bg-gold-bright disabled:opacity-45 cursor-pointer"
            >
              Ask
            </button>
          </form>
        </>
      )}
    </div>
  );
}
