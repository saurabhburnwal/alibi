import { useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  CloudRain,
  FileText,
  FolderOpen,
  Music,
  RefreshCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { RecentCaseSummary } from "../types/api";
import { NOIR_ASSETS } from "../lib/portraits";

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
              "linear-gradient(90deg, rgba(8,9,13,0.86) 0%, rgba(10,11,15,0.56) 52%, rgba(8,9,13,0.74) 100%)",
          }}
        />
        <div className="noir-grain absolute inset-0 opacity-[0.045]" />
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 lg:grid-cols-[0.92fr_1.08fr]">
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
          <p className="cinema-subtitle mt-4 max-w-md font-serif text-xl leading-relaxed text-parchment/88">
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

        {/* Right: Active Menu Stage (Manila Folder Stack / New Case / Audio) */}
        <div className="flex flex-col justify-center">
          {section === "new" && (
            <motion.form
              key="menu-new"
              onSubmit={handleSubmit}
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="manila-folder-cover max-w-xl rounded-[2px] p-7 shadow-2xl"
            >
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
            </motion.form>
          )}

          {section === "archive" && (
            <motion.div
              key="menu-archive"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="parchment-dossier max-h-[76vh] max-w-xl rounded-[2px] p-6"
            >
              <div className="flex items-center justify-between border-b border-paper-border pb-3">
                <div>
                  <span className="font-mono text-xs font-bold tracking-[0.18em] text-oxblood uppercase">
                    Instant Play • 0s Wait
                  </span>
                  <h2 className="font-serif text-2xl font-bold text-ink">
                    Open Case Archive
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onRefreshRecent}
                  disabled={loadingRecent}
                  className="inline-flex items-center gap-1.5 border border-paper-border bg-paper-dark px-3 py-1 font-mono text-xs font-bold text-ink hover:bg-white cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingRecent ? "animate-spin" : ""}`}
                  />
                  Refresh
                </button>
              </div>

              <div className="mt-4 max-h-[54vh] space-y-3 overflow-y-auto pr-1">
                {recentCases.length === 0 ? (
                  <p className="py-8 text-center font-serif text-base text-ink-muted">
                    {loadingRecent
                      ? "Pulling precinct files..."
                      : "No archived cases found — select New Investigation."}
                  </p>
                ) : (
                  recentCases.map((item) => (
                    <button
                      key={item.case_id}
                      type="button"
                      onClick={() => onOpenRecentCase(item.case_id)}
                      className="group w-full border border-paper-border bg-white/65 p-3.5 text-left transition hover:border-oxblood hover:bg-white cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-ink-muted uppercase">
                          <FolderOpen className="h-3.5 w-3.5 text-oxblood" />#
                          {item.case_id}
                        </span>
                        <span
                          className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            item.closed
                              ? "bg-paper-dark text-ink-muted"
                              : "bg-oxblood text-white"
                          }`}
                        >
                          {item.closed ? "Closed" : "Active"}
                        </span>
                      </div>
                      <h3 className="mt-1 font-serif text-xl font-bold text-ink group-hover:text-oxblood">
                        {item.title}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 font-serif text-sm text-ink-muted">
                        {item.hook_line || `${item.victim_name} • ${item.setting}`}
                      </p>
                      <div className="mt-1.5 font-mono text-xs text-ink-muted">
                        <FileText className="mr-1 inline h-3 w-3 text-oxblood" />
                        {item.suspect_count} suspects • {item.total_evidence_count}{" "}
                        exhibits
                      </div>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          )}

          {section === "audio" && (
            <motion.div
              key="menu-audio"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="parchment-dossier max-w-xl rounded-[2px] p-7"
            >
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
            </motion.div>
          )}
        </div>
      </div>
    </main>
  );
}
