import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { NOIR_ASSETS } from "../lib/portraits";

const BEATS = [
  "Securing crime scene perimeter...",
  "Casting witnesses for Room 01...",
  "Sealing autopsy & guilty-knowledge traps...",
  "Wiring chair unlock leads & forensic drops...",
  "Verifying solvability DAG & locking Firestore...",
];

export function CaseGenLoader() {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const id = window.setInterval(() => {
      setElapsedMs(performance.now() - start);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const beatIndex = Math.floor(elapsedMs / 4500) % BEATS.length;

  return (
    <main className="relative flex h-dvh w-screen flex-col justify-between overflow-hidden bg-black text-parchment">
      <div className="flex h-14 items-center justify-between border-b border-white/10 px-8 font-mono text-xs font-bold tracking-[0.2em] text-gold uppercase">
        <span>Case Director • Gemini 4 Neon</span>
        <span>{(elapsedMs / 1000).toFixed(1)}s</span>
      </div>

      <div className="relative flex flex-1 items-center justify-center px-6">
        <img
          src={NOIR_ASSETS.gameScreen}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-58 brightness-92"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 45%, rgba(20,16,12,0.28) 0%, rgba(6,7,10,0.78) 92%)",
          }}
        />
        <div className="noir-grain absolute inset-0 opacity-[0.045]" />

        <div className="relative z-10 max-w-xl border border-gold/40 bg-[#15120f]/95 px-9 py-7 text-center shadow-2xl">
          <h2 className="font-serif text-4xl font-bold text-parchment">
            Assembling Homicide File
          </h2>
          <div className="mt-5 flex items-center justify-center gap-3 font-serif text-xl italic text-gold-bright">
            <Loader2 className="h-5 w-5 animate-spin text-oxblood-border" />
            <span>{BEATS[beatIndex]}</span>
          </div>
          <p className="mt-4 font-serif text-base text-parchment-muted">
            Validating sole culprit, sealing unrevealed forensic traps, and locking
            ground truth inside Firestore before Room 01 opens.
          </p>
        </div>
      </div>

      <div className="h-14 border-t border-white/10" />
    </main>
  );
}
