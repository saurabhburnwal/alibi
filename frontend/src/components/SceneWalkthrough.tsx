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
import {
  NOIR_ASSETS,
  getDistinctArchetypePortraitMap,
  getEvidenceArtifactImage,
} from "../lib/portraits";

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
  const portraitMap = getDistinctArchetypePortraitMap(caseData.suspects);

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
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-obsidian px-4 py-6 sm:px-10">
        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.section
              key="shot-1"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="relative flex h-full w-full max-w-5xl flex-col items-center justify-center text-center"
            >
              <img
                src={NOIR_ASSETS.investigationBoard}
                alt=""
                className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-20 brightness-60"
              />
              <div className="noir-grain pointer-events-none fixed inset-0 opacity-[0.04]" />

              <div className="relative z-10 max-w-3xl">
                <span className="font-mono text-xs font-bold tracking-[0.26em] text-oxblood-border uppercase">
                  Homicide Dispatch • {caseData.setting}
                </span>
                <h1
                  className="mt-3 font-bold tracking-wider text-parchment"
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "clamp(2.4rem, 4.4vw, 3.8rem)",
                    lineHeight: 1.05,
                  }}
                >
                  {caseData.title}
                </h1>
                <p className="cinema-subtitle mt-4 font-serif text-2xl leading-relaxed text-parchment/92">
                  {caseData.hook_line || caseData.crime_summary}
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-4 font-serif text-base text-parchment-muted">
                  <span>
                    Victim: <strong className="text-parchment">{caseData.victim_name}</strong>
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1.5 text-red-200">
                    <ShieldAlert className="h-4 w-4 text-oxblood-border" />
                    Cause of death SEALED from witnesses
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sfx.paperFlip();
                    setStep(2);
                  }}
                  className="mt-8 inline-flex items-center gap-2 border border-gold/60 bg-gold px-7 py-3 font-mono text-xs font-bold tracking-[0.18em] text-obsidian uppercase hover:bg-gold-bright cursor-pointer"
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
              className="relative z-10 w-full max-w-4xl text-center"
            >
              <span className="font-mono text-xs font-bold tracking-[0.2em] text-gold uppercase">
                Starter Evidence • {baggedIds.length}/{caseData.evidence.length} Placed in Folder
              </span>
              <h2 className="mt-2 font-serif text-3xl font-bold text-parchment">
                Inspect &amp; Slide Starter Exhibits Into Your Folder
              </h2>

              <div className="mt-6 grid gap-6 sm:grid-cols-2">
                {caseData.evidence.map((ev, idx) => {
                  const isBagged = baggedIds.includes(ev.id);
                  const art = getEvidenceArtifactImage(ev.category);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => handleBagSingle(ev.id)}
                      className={`polaroid-card flex flex-col justify-between p-4 text-left transition cursor-pointer ${
                        idx === 0 ? "-rotate-1" : "rotate-1"
                      } ${
                        isBagged
                          ? "ring-3 ring-oxblood scale-[1.01]"
                          : "hover:scale-[1.02]"
                      }`}
                    >
                      <div>
                        <div className="relative h-32 overflow-hidden border border-paper-border bg-obsidian">
                          <img
                            src={art.src}
                            alt={ev.title}
                            style={{ objectPosition: art.objectPosition, filter: art.filter }}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute top-2 left-2 bg-obsidian/90 px-2 py-0.5 font-mono text-[11px] font-bold text-gold-bright uppercase">
                            Marker #{idx + 1} • {ev.found_at}
                          </span>
                          {isBagged && (
                            <span className="absolute top-2 right-2 inline-flex items-center gap-1 bg-oxblood px-2 py-0.5 font-mono text-[11px] font-bold text-white uppercase">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Bagged
                            </span>
                          )}
                        </div>
                        <h3 className="mt-3 font-serif text-xl font-bold text-ink">
                          {ev.title}
                        </h3>
                        <p className="mt-1 font-serif text-[15px] leading-snug text-ink-muted">
                          {ev.description}
                        </p>
                      </div>
                      <div className="mt-3 font-mono text-xs font-bold text-oxblood uppercase">
                        {isBagged ? "✓ Placed Inside Case Folder" : "Click Polaroid to Bag"}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
                {!allStarterBagged && (
                  <button
                    type="button"
                    onClick={handleBagAll}
                    className="inline-flex items-center gap-2 border border-white/25 bg-charcoal px-5 py-2.5 font-mono text-xs font-bold text-parchment uppercase hover:border-gold cursor-pointer"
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
                  className="inline-flex items-center gap-2 border border-oxblood-border bg-oxblood px-6 py-3 font-mono text-xs font-bold tracking-wider text-white uppercase hover:bg-oxblood-bright cursor-pointer"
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
                className="absolute inset-0 h-full w-full object-cover"
                style={{ objectPosition: "36% 24%" }}
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(6,7,10,0.2) 0%, rgba(6,7,10,0.88) 72%, rgba(5,6,8,0.98) 100%)",
                }}
              />

              <div className="relative z-10 mx-auto max-w-3xl pb-8 text-center">
                <div className="font-mono text-xs font-bold tracking-[0.22em] text-gold uppercase">
                  Room 01 • {starterWitness.name} — {starterWitness.role}
                </div>
                <blockquote className="cinema-subtitle mt-3 font-serif text-2xl italic leading-relaxed text-parchment sm:text-[26px]">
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
                  className="mt-6 inline-flex items-center gap-2 border border-oxblood-border bg-oxblood px-7 py-3.5 font-mono text-xs font-bold tracking-[0.18em] text-white uppercase hover:bg-oxblood-bright cursor-pointer"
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
