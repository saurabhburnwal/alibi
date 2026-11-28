import { Sparkles, CheckCircle2, ArrowRight, Lightbulb } from "lucide-react";
import type { PublicCaseView, TranscriptTurnView } from "../types/api";

export interface TutorialGuideState {
  stepNumber: 1 | 2 | 3 | 4 | 5 | 6;
  totalSteps: 6;
  title: string;
  actionText: string;
  reasoningText: string;
  highlightSentence: string | null;
  highlightEvidenceId: string | null;
  highlightConfrontBtn: boolean;
  highlightSuspectTabId: string | null;
  highlightWarrantBtn: boolean;
  warrantRecommendedSuspectId: string;
  warrantRecommendedEvidenceIds: string[];
  warrantAvoidEvidenceId: string;
  warrantSuggestedTheory: string;
}

const CLARA_TARGET_SENTENCE =
  "I never once stepped into the darkroom corridor tonight.";
const MARCUS_TARGET_SENTENCE =
  "How could I have poisoned his peppermint tea with cyanide when I didn't even have a darkroom key?";
const TUTORIAL_MOTIVE_THEORY =
  "Marcus Vance poisoned Arthur Pendelton's peppermint tea thermos with potassium cyanide fixer salts at 21:10 to stop Arthur from publishing the audit proving Marcus forged the harbor customs negatives.";

export function computeTutorialGuide(
  caseData: PublicCaseView | null,
  activeSuspectId: string | null,
  transcripts: Record<string, TranscriptTurnView[]>,
  pinnedQuote: string | null,
  pinnedSuspectId: string | null,
  selectedEvidenceId: string | null,
  provenIds: string[],
  warrantOpen: boolean
): TutorialGuideState | null {
  if (!caseData || !caseData.case_id.startsWith("tutorial")) {
    return null;
  }

  const base = {
    totalSteps: 6 as const,
    highlightSentence: null as string | null,
    highlightEvidenceId: null as string | null,
    highlightConfrontBtn: false,
    highlightSuspectTabId: null as string | null,
    highlightWarrantBtn: false,
    warrantRecommendedSuspectId: "suspect_2",
    warrantRecommendedEvidenceIds: ["ev_2", "ev_3"],
    warrantAvoidEvidenceId: "ev_1",
    warrantSuggestedTheory: TUTORIAL_MOTIVE_THEORY,
  };

  const claraTurns = transcripts["suspect_1"] || [];
  const marcusTurns = transcripts["suspect_2"] || [];
  const claraCracked =
    provenIds.includes("ev_1") ||
    claraTurns.some((t) => t.entry_type === "confront" && t.outcome === "cracked");
  const marcusCracked =
    provenIds.includes("ev_2") ||
    provenIds.includes("ev_3") ||
    marcusTurns.some((t) => t.entry_type === "confront" && t.outcome === "cracked");
  const marcusUnlocked = caseData.suspects.some((s) => s.id === "suspect_2");

  // PHASE 1-3: Crack Clara Lin's alibi contradiction
  if (!claraCracked && !marcusUnlocked) {
    const claraLinePinned =
      pinnedSuspectId === "suspect_1" &&
      Boolean(pinnedQuote && pinnedQuote.toLowerCase().includes("corridor"));

    if (!claraLinePinned) {
      return {
        ...base,
        stepNumber: 1,
        title: "Step 1 / 6 • Spot the Alibi Contradiction",
        actionText:
          'Click Clara\'s highlighted sentence below: "I never once stepped into the darkroom corridor tonight."',
        reasoningText:
          "Compare her statement with Exhibit E-01 (Corridor Keycard Log): her assistant badge unlocked the darkroom corridor at 21:12! Clicking any false sentence pins it for confrontation.",
        highlightSentence: CLARA_TARGET_SENTENCE,
      };
    }

    if (selectedEvidenceId !== "ev_1") {
      return {
        ...base,
        stepNumber: 2,
        title: "Step 2 / 6 • Pair the Contradicting Clue",
        actionText:
          'Click the highlighted "Pair Clue" button on E-01: Corridor Keycard Log inside the Case File.',
        reasoningText:
          "Each suspect has only 2 Patience Diamonds (◆ ◆). Presenting the wrong clue costs 1 diamond, and at 0 they invoke a lawyer! E-01 directly disproves Clara's corridor claim.",
        highlightEvidenceId: "ev_1",
      };
    }

    return {
      ...base,
      stepNumber: 3,
      title: "Step 3 / 6 • Present Proof & Crack Her Alibi",
      actionText:
        'Click the highlighted "Present Proof" button in the pinned quote bar.',
      reasoningText:
        "Innocent witnesses often lie to hide a personal embarrassment. Cracking Clara's alibi forces her to reveal who she saw leaving the darkroom at 21:12—unlocking Suspect #2 and a hidden exhibit!",
      highlightConfrontBtn: true,
    };
  }

  // PHASE 4: Switch to Marcus Vance once unlocked
  if (activeSuspectId !== "suspect_2" && !marcusCracked) {
    return {
      ...base,
      stepNumber: 4,
      title: "Step 4 / 6 • Summon the Second Suspect",
      actionText:
        "Click Marcus Vance's highlighted Polaroid clip in the top-left corner to bring him to the chair.",
      reasoningText:
        "Clara confessed she only hid a dropped pawn ticket—and revealed she saw Marcus Vance hurry out of the darkroom at 21:12 with a stained rag! That clears Clara and unlocks Marcus Vance + Exhibit E-03.",
      highlightSuspectTabId: "suspect_2",
    };
  }

  // PHASE 5: Spring the Guilty Knowledge trap on Marcus Vance
  if (!marcusCracked) {
    const marcusLinePinned =
      pinnedSuspectId === "suspect_2" &&
      Boolean(
        pinnedQuote &&
          (pinnedQuote.toLowerCase().includes("cyanide") ||
            pinnedQuote.toLowerCase().includes("peppermint"))
      );

    if (!marcusLinePinned) {
      return {
        ...base,
        stepNumber: 5,
        title: 'Step 5 / 6 • Catch the "Guilty Knowledge" Slip',
        actionText:
          'Click Marcus\'s highlighted sentence: "How could I have poisoned his peppermint tea with cyanide..."',
        reasoningText:
          "Look closely! The police briefing SEALED the cause of death. Yet Marcus just blurted out that the peppermint tea was poisoned with cyanide! Only the killer could know that unreleased detail.",
        highlightSentence: MARCUS_TARGET_SENTENCE,
      };
    }

    if (selectedEvidenceId !== "ev_2" && selectedEvidenceId !== "ev_3") {
      return {
        ...base,
        stepNumber: 5,
        title: "Step 5 / 6 • Pair the Sealed Autopsy Report",
        actionText:
          'Click "Pair Clue" on E-02: Sealed Autopsy & Tea Lab Report inside the Case File.',
        reasoningText:
          "E-02 proves the cyanide-in-peppermint-tea detail was under CONFIDENTIAL POLICE SEAL. Pairing it with Marcus's slip-up traps him in a Guilty Knowledge contradiction!",
        highlightEvidenceId: "ev_2",
      };
    }

    return {
      ...base,
      stepNumber: 5,
      title: "Step 5 / 6 • Slam the Guilty-Knowledge Trap",
      actionText:
        'Click the highlighted "Present Proof" button to expose Marcus Vance!',
      reasoningText:
        "You caught the killer slipping a sealed forensic fact only the murderer could know. Present Proof to shatter his composure!",
      highlightConfrontBtn: true,
    };
  }

  // PHASE 6: File the Arrest Warrant
  return {
    ...base,
    stepNumber: 6,
    title: "Step 6 / 6 • Issue the Arrest Warrant",
    actionText: warrantOpen
      ? "Select Marcus Vance, check ONLY E-02 & E-03 (leave Clara's E-01 unchecked!), click Auto-Fill Motive, and Stamp Warrant."
      : 'Click the highlighted "[W] Warrant" button in the top-right bar to arrest Marcus Vance.',
    reasoningText:
      "Scoring awards 45 pts for the true culprit (Marcus), 40 pts for citing the culprit's proof (E-02 & E-03—don't attach innocent Clara's E-01 or you lose precision!), and 15 pts for Motive & Method.",
    highlightWarrantBtn: !warrantOpen,
  };
}

interface TutorialCoachBannerProps {
  guide: TutorialGuideState;
}

export function TutorialCoachBanner({ guide }: TutorialCoachBannerProps) {
  return (
    <aside
      aria-label="Interactive Tutorial Coach"
      className="pointer-events-auto fixed top-[134px] left-5 z-[85] max-w-[360px] rounded-[4px] border-2 border-emerald-400/85 bg-[#0a1310]/95 p-3.5 text-parchment shadow-[0_20px_50px_rgba(0,0,0,0.92),0_0_24px_rgba(16,185,129,0.28)] backdrop-blur-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-emerald-400/25 pb-1.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold tracking-[0.16em] text-emerald-300 uppercase">
          <Sparkles className="h-3.5 w-3.5 text-gold-bright" />
          {guide.title}
        </span>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <span
              key={n}
              className={`h-1.5 w-3 rounded-full ${
                n < guide.stepNumber
                  ? "bg-emerald-400"
                  : n === guide.stepNumber
                    ? "bg-gold-bright animate-pulse"
                    : "bg-white/20"
              }`}
            />
          ))}
        </div>
      </div>

      <div className="mt-2 flex items-start gap-2">
        <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-gold-bright" />
        <p className="font-serif text-[15.5px] font-bold leading-snug text-white">
          {guide.actionText}
        </p>
      </div>

      <div className="mt-2 rounded-[2px] border-l-2 border-gold-bright bg-white/[0.04] px-2.5 py-1.5">
        <div className="flex items-center gap-1 font-mono text-[10px] font-bold tracking-wider text-gold-bright uppercase">
          <Lightbulb className="h-3 w-3" />
          Detective Reasoning (Why)
        </div>
        <p className="mt-0.5 font-serif text-[13.5px] leading-snug text-parchment/90">
          {guide.reasoningText}
        </p>
      </div>

      {guide.stepNumber === 6 && (
        <div className="mt-2 flex items-center gap-1.5 font-mono text-[10px] font-bold text-emerald-300 uppercase">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Both suspects interrogated • Ready to close case
        </div>
      )}
    </aside>
  );
}
