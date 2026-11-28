import { CloudRain, FolderOpen, Lock, Volume2, VolumeX } from "lucide-react";
import type { DeductionStatus, PublicCaseView } from "../types/api";
import { getArchetypeFallbackSrc } from "../lib/portraits";

const ROTATIONS = ["-rotate-2", "rotate-1", "-rotate-1"];

interface CornerPolaroidRackProps {
  caseData: PublicCaseView;
  activeSuspectId: string | null;
  portraitMap: Record<string, string>;
  deductions: Record<string, DeductionStatus>;
  freshEvidenceCount: number;
  ambienceOn: boolean;
  sfxMuted: boolean;
  onSelectSuspect: (suspectId: string) => void;
  onCycleDeduction: (suspectId: string) => void;
  onToggleAmbience: () => void;
  onToggleSfx: () => void;
  onOpenFolder: () => void;
  onOpenBoard: () => void;
  onOpenWarrant: () => void;
  onOpenMenu: () => void;
}

export function CornerPolaroidRack({
  caseData,
  activeSuspectId,
  portraitMap,
  deductions,
  freshEvidenceCount,
  ambienceOn,
  sfxMuted,
  onSelectSuspect,
  onCycleDeduction,
  onToggleAmbience,
  onToggleSfx,
  onOpenFolder,
  onOpenBoard,
  onOpenWarrant,
  onOpenMenu,
}: CornerPolaroidRackProps) {
  return (
    <>
      {/* TOP-LEFT: Diegetic Clipped Polaroid Mugshot Tabs + Patience Diamonds */}
      <div
        className="pointer-events-auto relative z-30 flex flex-wrap items-start gap-3 px-4 pt-3 sm:fixed sm:top-4 sm:left-5 sm:px-0 sm:pt-0"
        aria-label="Suspect chairs"
      >
        {caseData.suspects.map((suspect, idx) => {
          const active = suspect.id === activeSuspectId;
          const status = deductions[suspect.id] || "";
          const thumbSrc =
            portraitMap[suspect.id] || getArchetypeFallbackSrc(suspect, idx);
          const firstName = suspect.name.split(" ")[0] || suspect.name;

          return (
            <div key={suspect.id} className="flex flex-col items-center">
              <div
                className={`polaroid-card group relative w-[74px] p-1 pb-1.5 transition duration-200 ${
                  ROTATIONS[idx % ROTATIONS.length]
                } ${
                  active
                    ? "scale-105 ring-2 ring-gold-bright shadow-[0_14px_30px_rgba(0,0,0,0.9)]"
                    : "opacity-78 hover:opacity-100 hover:scale-[1.03]"
                }`}
              >
                {/* Silver paperclip notch */}
                <span
                  aria-hidden="true"
                  className="mx-auto mb-0.5 block h-1.5 w-4 rounded-b-sm bg-zinc-400/80 shadow-inner"
                />

                <button
                  type="button"
                  onClick={() => onSelectSuspect(suspect.id)}
                  title={`${suspect.name} — ${suspect.role} (Click to interrogate)`}
                  className="block w-full text-left cursor-pointer"
                >
                  <div className="relative h-[50px] w-full overflow-hidden bg-obsidian">
                    <img
                      src={thumbSrc}
                      alt={suspect.name}
                      style={{ objectPosition: "36% 24%" }}
                      className={`h-full w-full object-cover ${
                        suspect.lawyered_up ? "grayscale brightness-50" : ""
                      }`}
                    />
                    {suspect.lawyered_up && (
                      <span className="absolute inset-x-0 bottom-0 bg-oxblood/95 py-0.5 text-center font-mono text-[9px] font-bold text-white uppercase">
                        SILENT
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-center font-serif text-[12px] font-bold leading-none text-ink">
                    {firstName}
                  </div>
                </button>

                {/* Grease-pencil Prime/Suspect/Cleared stamp */}
                <button
                  type="button"
                  onClick={() => onCycleDeduction(suspect.id)}
                  title="Mark deduction status (Prime / Suspect / Cleared)"
                  className={`mt-1 block w-full text-center font-mono text-[9px] font-bold uppercase tracking-wider transition cursor-pointer ${
                    status === "prime"
                      ? "bg-oxblood text-white"
                      : status === "cleared"
                        ? "bg-emerald-800 text-white"
                        : status === "suspect"
                          ? "bg-amber-700 text-white"
                          : "opacity-0 group-hover:opacity-75 text-ink-muted hover:text-oxblood"
                  }`}
                >
                  {status || "MARK"}
                </button>
              </div>

              {/* Patience Diamonds directly beneath the active Polaroid */}
              {active && (
                <div
                  className="mt-1.5 flex items-center gap-1.5 font-mono text-sm drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                  title="Wrong evidence confronts cost 1 Patience Diamond. At 0, witness invokes counsel."
                >
                  {Array.from({ length: suspect.max_patience_pips || 2 }).map(
                    (_, i) => (
                      <span
                        key={i}
                        className={
                          i < suspect.patience_pips
                            ? "text-gold-bright"
                            : "text-white/25"
                        }
                      >
                        {i < suspect.patience_pips ? "◆" : "◇"}
                      </span>
                    )
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Face-Down Polaroids for Locked Chairs */}
        {Array.from({ length: caseData.locked_suspects_count }).map((_, i) => (
          <div
            key={`locked-${i}`}
            title="Locked Witness — Unlocked by testimony mentions or 2 turns"
            className="flex h-[84px] w-[70px] -rotate-1 flex-col items-center justify-center border border-white/15 bg-charcoal-card/85 p-1.5 text-center opacity-65 shadow-xl"
          >
            <Lock className="h-4 w-4 text-gold-dim" />
            <span className="mt-1.5 font-mono text-[9px] font-bold tracking-wider text-parchment-muted uppercase">
              Locked
            </span>
          </div>
        ))}
      </div>

      {/* TOP-RIGHT: Borderless Film Slate Prompts */}
      <div className="pointer-events-auto relative z-30 flex flex-wrap items-center justify-end gap-3.5 px-4 pt-2 font-mono text-xs font-bold tracking-[0.14em] uppercase sm:fixed sm:top-5 sm:right-6 sm:px-0 sm:pt-0">
        <button
          type="button"
          id="toggle-rain-btn"
          onClick={onToggleAmbience}
          title="Toggle Noir Rain Ambience [R]"
          className={`inline-flex items-center gap-1 transition cursor-pointer drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] ${
            ambienceOn
              ? "text-gold-bright hover:text-white"
              : "text-parchment/45 line-through hover:text-parchment"
          }`}
        >
          <CloudRain className="h-3.5 w-3.5" />
          Rain
        </button>
        <button
          type="button"
          id="toggle-sfx-btn"
          onClick={onToggleSfx}
          title="Toggle Sound Effects [M]"
          className={`inline-flex items-center gap-1 transition cursor-pointer drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] ${
            !sfxMuted
              ? "text-parchment/85 hover:text-gold-bright"
              : "text-red-300/60 line-through hover:text-red-200"
          }`}
        >
          {sfxMuted ? (
            <VolumeX className="h-3.5 w-3.5" />
          ) : (
            <Volume2 className="h-3.5 w-3.5" />
          )}
          SFX
        </button>
        <span className="text-white/25" aria-hidden="true">
          •
        </span>
        <button
          type="button"
          id="open-board-btn"
          onClick={onOpenBoard}
          className="text-parchment/85 transition hover:text-gold-bright cursor-pointer drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
        >
          <span className="text-gold">[B]</span> Corkboard
        </button>
        <span className="text-white/25" aria-hidden="true">
          •
        </span>
        <button
          type="button"
          id="open-warrant-btn"
          onClick={onOpenWarrant}
          className="text-red-300 transition hover:text-white cursor-pointer drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
        >
          <span className="text-oxblood-border">[W]</span> Warrant
        </button>
        <span className="text-white/25" aria-hidden="true">
          •
        </span>
        <button
          type="button"
          id="open-pause-btn"
          onClick={onOpenMenu}
          className="text-parchment/75 transition hover:text-parchment cursor-pointer drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
        >
          <span className="text-gold">[Esc]</span> Menu
        </button>
      </div>

      {/* BOTTOM-RIGHT: Peeking Manila Case Folder Tab */}
      <button
        type="button"
        id="open-folder-btn"
        onClick={onOpenFolder}
        className="manila-folder-cover pointer-events-auto fixed right-4 bottom-0 z-30 hidden translate-y-1 items-center gap-2.5 rounded-t-[3px] px-4 py-2.5 transition duration-200 hover:translate-y-0 md:flex cursor-pointer sm:right-7"
      >
        <FolderOpen className="h-4 w-4 text-oxblood" />
        <span className="font-mono text-xs font-bold tracking-[0.12em] uppercase">
          [E] Case Folder • {caseData.evidence.length}/{caseData.total_evidence_count}
        </span>
        {freshEvidenceCount > 0 && (
          <span
            className="h-2.5 w-2.5 rounded-full bg-oxblood ring-2 ring-white/60 animate-pulse"
            title="New forensic exhibit unsealed"
          />
        )}
      </button>
    </>
  );
}
