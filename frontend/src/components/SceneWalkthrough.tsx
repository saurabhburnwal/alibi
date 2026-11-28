import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  CheckCircle2,
  FolderOpen,
  ShieldAlert,
} from "lucide-react";
import type { PublicCaseView } from "../types/api";
import { sfx } from "../lib/audio";
import { NOIR_ASSETS } from "../lib/portraits";
import { useCasePortraitMap } from "../lib/useSuspectPortrait";
import { EvidenceThumbnail } from "./EvidenceThumbnail";
import { WirePaperclip } from "./NoirPaperHardware";

interface SceneWalkthroughProps {
  caseData: PublicCaseView;
  onComplete: () => void;
}

export function SceneWalkthrough({ caseData, onComplete }: SceneWalkthroughProps) {
  const reducedMotion = useReducedMotion();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [baggedIds, setBaggedIds] = useState<string[]>([]);

  const starterWitness =
    caseData.suspects.find((s) => s.id === caseData.recommended_first_suspect_id) ||
    caseData.suspects[0];
  const portraitMap = useCasePortraitMap(caseData.case_id, caseData.suspects);

  const allStarterBagged =
    caseData.evidence.length > 0 &&
    caseData.evidence.every((ev) => baggedIds.includes(ev.id));

  const handleBagAll = () => {
    sfx.paperFlip();
    setBaggedIds(caseData.evidence.map((e) => e.id));
  };

  const handleBagSingle = (id: string) => {
    if (baggedIds.includes(id)) return;
    sfx.paperFlip();
    setBaggedIds((prev) => [...prev, id]);
  };

  return (
    <main className="relative flex min-h-screen w-full flex-col justify-between overflow-hidden bg-black text-parchment md:h-dvh">
      {/* Top Widescreen Letterbox Bar */}
      <div className="relative z-20 flex h-14 items-center justify-between border-b border-white/10 bg-black px-6 sm:px-10">
        <span className="font-mono text-xs font-bold tracking-[0.22em] text-gold uppercase">
          Reel 0{step} / 03 • File #{caseData.case_id.toUpperCase()}
        </span>
        <button
          type="button"
          onClick={() => {
            sfx.paperFlip();
            onComplete();
          }}
          className="font-mono text-xs font-bold tracking-wider text-parchment-muted uppercase hover:text-gold-bright cursor-pointer"
        >
          Skip Intro →
        </button>
      </div>

      {/* Center Film Frame */}
      <div className="relative flex flex-1 items-center justify-center overflow-y-auto bg-obsidian px-4 py-4 sm:px-10">
        {step !== 3 && (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={NOIR_ASSETS.investigationBoard}
              alt=""
              className="h-full w-full object-cover opacity-68 brightness-95 contrast-105"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 50% 45%, rgba(34, 25, 16, 0.28) 0%, rgba(8, 9, 13, 0.72) 92%)",
              }}
            />
            <div className="noir-grain absolute inset-0 opacity-[0.04]" />
          </div>
        )}

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.section
              key="shot-1"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="relative z-10 w-full max-w-3xl text-center"
            >
              <div className="border border-gold/45 bg-[#161310]/95 px-8 py-8 shadow-[0_26px_70px_rgba(0,0,0,0.88)] sm:px-12 sm:py-10">
                <div className="mx-auto mb-5 h-0.5 w-20 bg-gold" />
                <span className="font-mono text-xs font-bold tracking-[0.24em] text-gold-bright uppercase">
                  Homicide Dispatch • {caseData.setting}
                </span>
                <h1
                  className="mt-3 font-bold tracking-wider text-parchment"
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "clamp(2.3rem, 4.2vw, 3.6rem)",
                    lineHeight: 1.05,
                  }}
                >
                  {caseData.title}
                </h1>
                <p className="mt-4 font-serif text-xl leading-relaxed text-parchment/95 sm:text-2xl">
                  {caseData.hook_line || caseData.crime_summary}
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3 font-serif text-base text-parchment/90">
                  <span>
                    Victim: <strong className="text-gold-bright">{caseData.victim_name}</strong>
                  </span>
                  <span className="text-white/30">•</span>
                  <span className="inline-flex items-center gap-1.5 bg-oxblood/90 px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-white uppercase">
                    <ShieldAlert className="h-3.5 w-3.5 text-gold-bright" />
                    Cause of death SEALED from witnesses
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sfx.paperFlip();
                    setStep(2);
                  }}
                  className="mt-8 inline-flex items-center gap-2 border border-gold-bright/70 bg-gold px-7 py-3 font-mono text-xs font-bold tracking-[0.18em] text-obsidian uppercase shadow-lg hover:bg-gold-bright cursor-pointer"
                >
                  Step Inside Crime Scene
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.section>
          )}

          {step === 2 && (
            <motion.section
              key="shot-2"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="relative z-10 my-auto w-full max-w-5xl text-center"
            >
              <div className="mx-auto inline-block border border-gold/35 bg-[#161310]/94 px-6 py-2.5 shadow-xl">
                <span className="font-mono text-xs font-bold tracking-[0.2em] text-gold-bright uppercase">
                  Starter Evidence • {baggedIds.length}/{caseData.evidence.length} Placed in Folder
                </span>
                <h2 className="mt-1 font-serif text-2xl font-bold text-parchment sm:text-3xl">
                  Inspect &amp; Slide Starter Exhibits Into Your Folder
                </h2>
              </div>

              <div
                className={`mt-4 grid gap-4 ${
                  caseData.evidence.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 max-w-3xl mx-auto"
                }`}
              >
                {caseData.evidence.map((ev, idx) => {
                  const isBagged = baggedIds.includes(ev.id);
                  const dense = caseData.evidence.length >= 4;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => handleBagSingle(ev.id)}
                      className={`polaroid-card relative flex flex-col justify-between p-3.5 text-left transition cursor-pointer ${
                        idx % 2 === 0 ? "-rotate-1" : "rotate-1"
                      } ${
                        isBagged
                          ? "ring-3 ring-oxblood scale-[1.01]"
                          : "hover:scale-[1.02]"
                      }`}
                    >
                      <WirePaperclip
                        size="sm"
                        className="pointer-events-none absolute -top-2.5 right-4 z-30 rotate-3"
                      />
                      <div>
                        <div
                          className={`relative overflow-hidden border border-paper-border bg-obsidian ${
                            dense ? "h-20" : "h-28"
                          }`}
                        >
                          <EvidenceThumbnail
                            caseId={caseData.case_id}
                            evidence={ev}
                            index={idx}
                          />
                          <span className="absolute top-1.5 left-1.5 z-30 bg-obsidian/92 px-2 py-0.5 font-mono text-[10px] font-bold text-gold-bright uppercase">
                            Marker #{idx + 1} • {ev.found_at}
                          </span>
                          {isBagged && (
                            <span className="absolute top-1.5 right-1.5 z-30 inline-flex items-center gap-1 bg-oxblood px-2 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                              <CheckCircle2 className="h-3 w-3" />
                              Bagged
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2 font-serif text-lg font-bold leading-snug text-ink">
                          {ev.title}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 font-serif text-sm leading-snug text-ink-muted">
                          {ev.description}
                        </p>
                      </div>
                      <div className="mt-2 font-mono text-[11px] font-bold text-oxblood uppercase">
                        {isBagged ? "✓ Placed Inside Case Folder" : "Click Polaroid to Bag"}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
                {!allStarterBagged && (
                  <button
                    type="button"
                    onClick={handleBagAll}
                    className="inline-flex items-center gap-2 border border-gold/50 bg-[#1b1713]/95 px-5 py-2.5 font-mono text-xs font-bold text-parchment uppercase shadow-lg hover:border-gold-bright hover:text-gold-bright cursor-pointer"
                  >
                    <FolderOpen className="h-4 w-4 text-gold" />
                    Bag All Exhibits
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleBagAll();
                    setStep(3);
                  }}
                  className="inline-flex items-center gap-2 border border-oxblood-border bg-oxblood px-6 py-3 font-mono text-xs font-bold tracking-wider text-white uppercase shadow-lg hover:bg-oxblood-bright cursor-pointer"
                >
                  Enter Interrogation Room 01
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.section>
          )}

          {step === 3 && starterWitness && (
            <motion.section
              key="shot-3"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="relative flex h-full w-full items-end justify-center overflow-hidden"
            >
              <img
                src={
                  portraitMap[starterWitness.id] || NOIR_ASSETS.gameScreen
                }
                alt={starterWitness.name}
                className="absolute inset-0 h-full w-full object-cover brightness-105 contrast-105"
                style={{ objectPosition: "36% 24%" }}
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(8,9,12,0.06) 0%, rgba(8,9,12,0.45) 58%, rgba(7,8,11,0.88) 100%)",
                }}
              />

              <div className="relative z-10 mx-auto mb-4 w-full max-w-3xl border border-gold/40 bg-[#15120f]/95 px-8 py-6 text-center shadow-2xl">
                <div className="font-mono text-xs font-bold tracking-[0.22em] text-gold-bright uppercase">
                  Room 01 • {starterWitness.name} — {starterWitness.role}
                </div>
                <blockquote className="mt-3 font-serif text-2xl italic leading-relaxed text-parchment sm:text-[25px]">
                  &ldquo;{starterWitness.opening_statement}&rdquo;
                </blockquote>
                <p className="mt-2 font-mono text-xs text-parchment-muted uppercase">
                  Click any suspect quote inside the room to challenge it against your exhibits
                </p>
                <button
                  type="button"
                  onClick={() => {
                    sfx.chairUnlock();
                    onComplete();
                  }}
                  className="mt-5 inline-flex items-center gap-2 border border-oxblood-border bg-oxblood px-7 py-3 font-mono text-xs font-bold tracking-[0.18em] text-white uppercase shadow-lg hover:bg-oxblood-bright cursor-pointer"
                >
                  Begin Interrogation
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Widescreen Letterbox Bar */}
      <div className="relative z-20 flex h-12 items-center justify-center border-t border-white/10 bg-black px-6 font-mono text-xs text-parchment-muted uppercase">
        One witness at a time • Additional suspects summon as testimony cracks
      </div>
    </main>
  );
}
