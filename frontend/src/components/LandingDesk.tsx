import { useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  CloudRain,
  FolderClosed,
  FolderOpen,
  Music,
  RefreshCw,
  Scale,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import type { RecentCaseSummary } from "../types/api";
import { NOIR_ASSETS } from "../lib/portraits";
import { WirePaperclip } from "./NoirPaperHardware";

const THEME_PRESETS = [
  "Midnight Bistro Kitchen",
  "Velvet Art Gallery",
  "Winter Conservatory",
  "Snowbound Sleeper Train",
];

type MenuSection = "new" | "archive" | "audio";

interface LandingDeskProps {
  recentCases: RecentCaseSummary[];
  loadingRecent: boolean;
  sfxMuted: boolean;
  ambienceOn: boolean;
  musicOn: boolean;
  error: string | null;
  onToggleSfx: () => void;
  onToggleAmbience: () => void;
  onToggleMusic: () => void;
  onRefreshRecent: () => void;
  onCreateCase: (detectiveName: string, theme: string) => void;
  onStartTutorial: (detectiveName: string) => void;
  onOpenRecentCase: (caseId: string) => void;
}

export function LandingDesk({
  recentCases,
  loadingRecent,
  sfxMuted,
  ambienceOn,
  musicOn,
  error,
  onToggleSfx,
  onToggleAmbience,
  onToggleMusic,
  onRefreshRecent,
  onCreateCase,
  onStartTutorial,
  onOpenRecentCase,
}: LandingDeskProps) {
  const reducedMotion = useReducedMotion();
  const [section, setSection] = useState<MenuSection>("archive");
  const [detectiveName, setDetectiveName] = useState("");
  const [theme, setTheme] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onCreateCase(detectiveName.trim(), theme.trim());
  };

  return (
    <main className="relative flex min-h-screen w-full items-center overflow-hidden bg-obsidian px-6 py-8 text-parchment sm:h-dvh sm:px-14">
      {/* Full-Bleed Lit Detective Corkboard Photography */}
      <div className="pointer-events-none absolute inset-0">
        <img
          src={NOIR_ASSETS.investigationBoard}
          alt=""
          className="h-full w-full object-cover opacity-65 brightness-95 saturate-85"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(8,9,13,0.88) 0%, rgba(10,11,15,0.58) 52%, rgba(8,9,13,0.78) 100%)",
          }}
        />
        <div className="noir-grain absolute inset-0 opacity-[0.045]" />
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 lg:grid-cols-[0.82fr_1.18fr]">
        {/* Left: Steam Title Menu */}
        <motion.section
          initial={reducedMotion ? false : { opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35 }}
        >
          <div className="font-mono text-xs font-bold tracking-[0.28em] text-gold uppercase">
            Special Homicide Division • Gemini 4
          </div>
          <h1
            className="mt-2 font-bold tracking-[0.18em] text-parchment"
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(3.4rem, 6vw, 5.2rem)",
              lineHeight: 0.95,
            }}
          >
            ALIBI
          </h1>
          <p className="cinema-subtitle mt-4 max-w-md font-serif text-xl italic leading-relaxed text-parchment/88">
            One witness in the chair. Two clues on the table. Break the lie before
            they call counsel.
          </p>

          {/* Borderless Steam Vertical Menu Options */}
          <nav className="mt-9 flex flex-col items-start gap-3.5" aria-label="Main Menu">
            <button
              type="button"
              id="start-tutorial-btn"
              onClick={() => onStartTutorial(detectiveName.trim())}
              className="group flex items-center gap-3 font-serif text-2xl font-bold text-emerald-300 transition hover:translate-x-2 hover:text-white cursor-pointer"
            >
              <span>▸ Guided Tutorial (2 Suspects)</span>
              <span className="rounded-[2px] border border-emerald-400/70 bg-emerald-950/85 px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.16em] text-emerald-300 uppercase">
                Play &amp; Learn
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSection("new")}
              className={`font-serif text-2xl transition cursor-pointer ${
                section === "new"
                  ? "translate-x-2 font-bold text-gold-bright"
                  : "text-parchment/85 hover:translate-x-2 hover:text-parchment"
              }`}
            >
              ▸ New Investigation
            </button>

            <button
              type="button"
              onClick={() => setSection("archive")}
              className={`font-serif text-2xl transition cursor-pointer ${
                section === "archive"
                  ? "translate-x-2 font-bold text-gold-bright"
                  : "text-parchment/85 hover:translate-x-2 hover:text-parchment"
              }`}
            >
              ▸ Precinct Case Archive ({recentCases.length})
            </button>

            <button
              type="button"
              onClick={() => setSection("audio")}
              className={`font-serif text-2xl transition cursor-pointer ${
                section === "audio"
                  ? "translate-x-2 font-bold text-gold-bright"
                  : "text-parchment/85 hover:translate-x-2 hover:text-parchment"
              }`}
            >
              ▸ Audio &amp; Ambience
            </button>
          </nav>

          <div className="mt-6 flex flex-wrap items-center gap-3 font-mono text-xs font-bold tracking-wider uppercase">
            <button
              type="button"
              id="landing-music-btn"
              onClick={onToggleMusic}
              className={`inline-flex items-center gap-1.5 border px-3 py-1.5 transition cursor-pointer ${
                musicOn
                  ? "border-gold/60 bg-gold/15 text-gold-bright hover:bg-gold/25"
                  : "border-white/20 bg-black/40 text-parchment/55 line-through hover:text-parchment"
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              Noir Score: {musicOn ? "ON" : "OFF"}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-6 border-l-3 border-oxblood-border bg-oxblood/25 px-4 py-2.5 font-serif text-base text-white"
            >
              {error}
            </div>
          )}
        </motion.section>

        {/* Right: Scuffed Leather Homicide Portfolio Stage */}
        <div className="flex flex-col justify-center">
          {section === "archive" && (
            <motion.div
              key="menu-archive"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="leather-binder-frame relative w-full max-w-[680px] rounded-[10px] p-5 pr-8 shadow-[0_32px_80px_rgba(0,0,0,0.96)]"
            >
              {/* Right-Side Leather Snap Clasp Tab */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -right-3 z-30 flex h-20 w-9 -translate-y-1/2 items-center justify-center rounded-l-full border border-[#5c3e23] bg-gradient-to-r from-[#281a0e] to-[#170e07] shadow-[0_6px_18px_rgba(0,0,0,0.9)]"
              >
                <span className="h-4 w-4 rounded-full border border-[#4a3210] bg-gradient-to-br from-[#f3da90] via-[#b8862d] to-[#4e340c] shadow-md" />
              </div>

              {/* Top Leather Portfolio Header: Homicide Seal + Brass Plate + Clipped Polaroid & Torn Refresh Note */}
              <div className="relative mb-4 flex items-center justify-between gap-3 border-b border-gold/25 pb-3.5">
                {/* Left: Embossed Gold Homicide Division Seal */}
                <div
                  aria-hidden="true"
                  className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-full border-2 border-gold/55 bg-[#120b06]/80 text-gold shadow-[inset_0_0_12px_rgba(200,155,60,0.22)]"
                >
                  <span className="font-mono text-[7px] font-bold tracking-[0.2em] text-gold/75 uppercase">
                    PRECINCT
                  </span>
                  <Scale className="my-0.5 h-6 w-6 text-gold-bright" />
                  <span className="font-mono text-[7px] font-bold tracking-[0.18em] text-gold/75 uppercase">
                    HOMICIDE
                  </span>
                </div>

                {/* Center: Riveted Brass Plate + Title with Crimson Brush Underline */}
                <div className="flex flex-col items-center text-center">
                  <div className="relative inline-flex items-center gap-1.5 rounded-[3px] border border-[#5a3e12] bg-gradient-to-b from-[#eed388] via-[#c7983b] to-[#8f661c] px-3.5 py-0.5 font-mono text-[10px] font-extrabold tracking-[0.18em] text-[#1a1106] uppercase shadow-md">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#3d2808]" />
                    <Zap className="h-3 w-3 fill-current" />
                    <span>Instant Play • 0s Wait</span>
                    <span className="h-1.5 w-1.5 rounded-full bg-[#3d2808]" />
                  </div>
                  <h2 className="mt-1.5 font-serif text-3xl font-bold tracking-wide text-parchment">
                    Open Case Archive
                  </h2>
                  <span
                    aria-hidden="true"
                    className="mt-1 h-[3px] w-44 rounded-full bg-gradient-to-r from-transparent via-oxblood-border to-transparent opacity-90"
                  />
                </div>

                {/* Right: Wire-Paperclipped Sepia Scene Photo + Torn Refresh Slip */}
                <div className="relative flex shrink-0 items-end pt-1">
                  <div className="polaroid-card relative hidden h-16 w-22 -rotate-3 p-1 pb-2 shadow-lg sm:block">
                    <WirePaperclip
                      size="sm"
                      className="pointer-events-none absolute -top-3 left-2 z-20 -rotate-6"
                    />
                    <div className="h-full w-full overflow-hidden border border-paper-border bg-obsidian">
                      <img
                        src={NOIR_ASSETS.evidenceLatch}
                        alt=""
                        className="h-full w-full object-cover sepia-[0.35] contrast-115"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onRefreshRecent}
                    disabled={loadingRecent}
                    className="torn-note-slip relative z-20 -ml-3 rotate-2 inline-flex items-center gap-1.5 px-3 py-1.5 font-serif text-sm font-bold text-[#1e150b] transition hover:scale-105 hover:bg-[#f6e8ba] cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-oxblood ${
                        loadingRecent ? "animate-spin" : ""
                      }`}
                    />
                    Refresh
                  </button>
                </div>
              </div>

              {/* Inner Portfolio Pocket with Stacked Parchment Case Dossiers */}
              <div className="relative rounded-[4px] border border-[#3e2916] bg-[#0b0704]/85 p-3.5 pr-5 shadow-inner">
                {/* Stacked Parchment Backing Edges at Bottom */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 bottom-1.5 h-4 translate-y-1 rounded-b-[2px] border border-[#967c52] bg-[#c4ac82]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-3 bottom-2 h-4 translate-y-0.5 rounded-b-[2px] border border-[#a98e62] bg-[#d4be96]"
                />

                {/* Right Pen/Divider Channel */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3 right-1.5 bottom-3 w-2 rounded-full border border-[#3a2817] bg-gradient-to-b from-[#2b2016] via-[#15100b] to-[#2b2016] shadow-inner"
                />

                <div className="relative z-10 max-h-[55vh] space-y-3.5 overflow-y-auto pr-1 pb-2">
                  {recentCases.length === 0 ? (
                    <div className="parchment-dossier rounded-[2px] py-10 text-center font-serif text-base text-ink-muted">
                      {loadingRecent
                        ? "Pulling precinct files..."
                        : "No archived cases found — select New Investigation."}
                    </div>
                  ) : (
                    recentCases.map((item, idx) => {
                      const isActive = !item.closed;
                      return (
                        <button
                          key={item.case_id}
                          type="button"
                          onClick={() => onOpenRecentCase(item.case_id)}
                          className={`parchment-dossier group relative block w-full overflow-hidden rounded-[2px] p-4 text-left transition duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(0,0,0,0.85)] cursor-pointer ${
                            isActive
                              ? "border-y-2 border-y-oxblood/75"
                              : "border border-[#a88e64]"
                          }`}
                        >
                          {/* Subtle Coffee-Mug Stain on Closed / Older Files */}
                          {idx % 2 === 1 && (
                            <span
                              aria-hidden="true"
                              className="coffee-ring-stain pointer-events-none absolute -right-2 -bottom-3 h-20 w-20 opacity-75"
                            />
                          )}

                          <div className="relative z-10 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 font-mono text-xs font-bold tracking-wider text-[#3a2b18] uppercase">
                              <FolderOpen className="h-3.5 w-3.5 text-oxblood" />
                              <FolderClosed className="h-3.5 w-3.5 text-[#6b5331]" />
                              <span>#{item.case_id.toUpperCase()}</span>
                            </span>

                            <span
                              className={`rounded-[3px] px-3 py-0.5 font-mono text-[11px] font-extrabold tracking-[0.14em] uppercase shadow-xs ${
                                isActive
                                  ? "bg-oxblood text-white"
                                  : "border border-[#9c8258] bg-[#cfb68a] text-[#332412]"
                              }`}
                            >
                              {isActive ? "Active" : "Closed"}
                            </span>
                          </div>

                          <h3 className="relative z-10 mt-1 font-serif text-[22px] font-bold leading-snug text-[#17110a] group-hover:text-oxblood">
                            {item.title}
                          </h3>

                          <p className="relative z-10 mt-0.5 line-clamp-2 font-serif text-[15px] leading-snug text-[#382b1c]">
                            {item.hook_line || `${item.victim_name} • ${item.setting}`}
                          </p>

                          <div className="relative z-10 mt-2.5 flex items-center gap-3 font-mono text-xs font-semibold text-[#2d2113]">
                            <span className="inline-flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5 text-oxblood" />
                              {item.suspect_count} suspects
                            </span>
                            <span className="text-[#8c734b]">|</span>
                            <span className="inline-flex items-center gap-1.5">
                              <FolderClosed className="h-3.5 w-3.5 text-oxblood" />
                              {item.total_evidence_count} exhibits
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {section === "new" && (
            <motion.form
              key="menu-new"
              onSubmit={handleSubmit}
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="leather-binder-frame w-full max-w-xl rounded-[10px] p-5 shadow-2xl"
            >
              <div className="parchment-dossier rounded-[2px] p-6">
                <span className="font-mono text-xs font-bold tracking-[0.2em] text-oxblood uppercase">
                  Commission New Homicide Dossier
                </span>
                <h2 className="mt-1 font-serif text-3xl font-bold text-ink">
                  Open Fresh Investigation
                </h2>

                <div className="mt-5">
                  <span className="block font-mono text-xs font-bold tracking-wider text-ink uppercase">
                    Venue Preset
                  </span>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {THEME_PRESETS.map((preset) => {
                      const active = theme === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setTheme(active ? "" : preset)}
                          className={`border px-3 py-1.5 font-mono text-xs font-bold uppercase transition cursor-pointer ${
                            active
                              ? "border-oxblood bg-oxblood text-white"
                              : "border-[#7d6138] bg-[#e5d2ad] text-ink hover:bg-white"
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-mono text-xs font-bold text-ink uppercase">
                      Detective Name
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={detectiveName}
                      onChange={(e) => setDetectiveName(e.target.value)}
                      placeholder="e.g. Det. Nora Vance"
                      className="mt-1.5 w-full border-b-2 border-[#7c5f34] bg-transparent py-2 font-serif text-lg text-ink placeholder:text-[#5c4829]/65 focus:border-oxblood focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="font-mono text-xs font-bold text-ink uppercase">
                      Custom Venue
                    </span>
                    <input
                      type="text"
                      maxLength={200}
                      value={theme}
                      onChange={(e) => setTheme(e.target.value)}
                      placeholder="Any noir setting..."
                      className="mt-1.5 w-full border-b-2 border-[#7c5f34] bg-transparent py-2 font-serif text-lg text-ink placeholder:text-[#5c4829]/65 focus:border-oxblood focus:outline-none"
                    />
                  </label>
                </div>

                <div className="mt-7 flex items-center justify-end gap-3">
                  <button
                    type="submit"
                    className="border border-oxblood-border bg-oxblood px-6 py-3 font-mono text-xs font-bold tracking-wider text-white uppercase shadow-lg hover:bg-oxblood-bright cursor-pointer"
                  >
                    Open Fresh Case →
                  </button>
                </div>
              </div>
            </motion.form>
          )}

          {section === "audio" && (
            <motion.div
              key="menu-audio"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="leather-binder-frame w-full max-w-xl rounded-[10px] p-5 shadow-2xl"
            >
              <div className="parchment-dossier rounded-[2px] p-6">
                <span className="font-mono text-xs font-bold tracking-[0.18em] text-oxblood uppercase">
                  Atmospheric Mix
                </span>
                <h2 className="mt-1 font-serif text-3xl font-bold text-ink">
                  Audio &amp; Ambience
                </h2>
                <div className="mt-6 space-y-4">
                  <button
                    type="button"
                    onClick={onToggleMusic}
                    className="flex w-full items-center justify-between border border-paper-border bg-white/65 px-4 py-3.5 font-serif text-lg font-semibold text-ink hover:border-oxblood cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Music className="h-5 w-5 text-oxblood" />
                      Noir Jazz Soundtrack (Lyria)
                    </span>
                    <span className="font-mono text-xs font-bold text-oxblood uppercase">
                      {musicOn ? "ON" : "OFF"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleAmbience}
                    className="flex w-full items-center justify-between border border-paper-border bg-white/65 px-4 py-3.5 font-serif text-lg font-semibold text-ink hover:border-oxblood cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <CloudRain className="h-5 w-5 text-oxblood" />
                      Precinct Rain &amp; Room Hum
                    </span>
                    <span className="font-mono text-xs font-bold text-oxblood uppercase">
                      {ambienceOn ? "ON" : "OFF"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSfx}
                    className="flex w-full items-center justify-between border border-paper-border bg-white/65 px-4 py-3.5 font-serif text-lg font-semibold text-ink hover:border-oxblood cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      {sfxMuted ? (
                        <VolumeX className="h-5 w-5 text-ink-muted" />
                      ) : (
                        <Volume2 className="h-5 w-5 text-oxblood" />
                      )}
                      Typewriter, Paper &amp; Stamp SFX
                    </span>
                    <span className="font-mono text-xs font-bold text-oxblood uppercase">
                      {sfxMuted ? "MUTED" : "ON"}
                    </span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </main>
  );
}
