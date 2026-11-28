interface BrassBulldogClipProps {
  className?: string;
}

export function BrassBulldogClip({ className = "" }: BrassBulldogClipProps) {
  return (
    <svg
      aria-hidden="true"
      width="92"
      height="46"
      viewBox="0 0 92 46"
      fill="none"
      className={className}
    >
      <defs>
        <linearGradient id="brassClipMetal" x1="0" y1="0" x2="92" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f3da90" />
          <stop offset="38%" stopColor="#c89b3c" />
          <stop offset="72%" stopColor="#8c631c" />
          <stop offset="100%" stopColor="#4b330b" />
        </linearGradient>
        <linearGradient id="brassClipJaw" x1="46" y1="16" x2="46" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f7e2a0" />
          <stop offset="50%" stopColor="#b6842d" />
          <stop offset="100%" stopColor="#593d10" />
        </linearGradient>
        <filter id="brassClipShadow" x="-10%" y="-10%" width="120%" height="140%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.2" floodColor="#000000" floodOpacity="0.65" />
        </filter>
      </defs>
      <g filter="url(#brassClipShadow)">
        {/* Top hanger ear + circular hang hole */}
        <path
          d="M32 18V12C32 5.37 38.27 2 46 2C53.73 2 60 5.37 60 12V18"
          fill="url(#brassClipMetal)"
          stroke="#4b330b"
          strokeWidth="1.2"
        />
        <circle cx="46" cy="10" r="4.2" fill="#18110a" stroke="#f3da90" strokeWidth="1.2" />
        {/* Main bulldog clamp plate */}
        <rect
          x="10"
          y="16"
          width="72"
          height="24"
          rx="4"
          fill="url(#brassClipJaw)"
          stroke="#4b330b"
          strokeWidth="1.4"
        />
        {/* Bevel ridge */}
        <line x1="13" y1="21" x2="79" y2="21" stroke="#f8e8b0" strokeOpacity="0.55" strokeWidth="1" />
        <line x1="12" y1="35" x2="80" y2="35" stroke="#3a2607" strokeOpacity="0.7" strokeWidth="1.2" />
        {/* Rivets */}
        <circle cx="20" cy="28" r="2.6" fill="#4b330b" stroke="#f3da90" strokeWidth="0.8" />
        <circle cx="72" cy="28" r="2.6" fill="#4b330b" stroke="#f3da90" strokeWidth="0.8" />
        <rect x="34" y="24" width="24" height="7" rx="2" fill="#6b4a13" stroke="#d8ad52" strokeWidth="0.8" />
      </g>
    </svg>
  );
}

interface WirePaperclipProps {
  className?: string;
  size?: "sm" | "md";
}

export function WirePaperclip({ className = "", size = "md" }: WirePaperclipProps) {
  const width = size === "sm" ? 16 : 22;
  const height = size === "sm" ? 32 : 44;

  return (
    <svg
      aria-hidden="true"
      width={width}
      height={height}
      viewBox="0 0 22 44"
      fill="none"
      className={className}
    >
      <defs>
        <linearGradient id="steelWireGrad" x1="2" y1="2" x2="20" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e5e7eb" />
          <stop offset="45%" stopColor="#9ca3af" />
          <stop offset="80%" stopColor="#d1d5db" />
          <stop offset="100%" stopColor="#4b5563" />
        </linearGradient>
      </defs>
      {/* Subtle drop shadow under wire */}
      <path
        d="M15 11V31C15 35.4 11.9 39 8 39C4.1 39 1 35.4 1 31V9C1 5.1 4.1 2 8 2C11.9 2 15 5.1 15 9V27C15 29.8 12.8 32 10 32C7.2 32 5 29.8 5 27V11"
        transform="translate(2 2)"
        stroke="#000000"
        strokeOpacity="0.45"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Metallic steel loop */}
      <path
        d="M15 11V31C15 35.4 11.9 39 8 39C4.1 39 1 35.4 1 31V9C1 5.1 4.1 2 8 2C11.9 2 15 5.1 15 9V27C15 29.8 12.8 32 10 32C7.2 32 5 29.8 5 27V11"
        transform="translate(3 1)"
        stroke="url(#steelWireGrad)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BinderRingsColumn() {
  const rings = [0, 1, 2, 3, 4, 5];
  return (
    <div
      aria-hidden="true"
      className="relative z-20 flex h-full w-[44px] shrink-0 flex-col items-center justify-evenly bg-gradient-to-r from-[#1a1109] via-[#0e0905] to-[#1a1109] py-6 shadow-[inset_0_0_16px_rgba(0,0,0,0.95)]"
    >
      {/* Vertical center metal spine bar */}
      <div className="pointer-events-none absolute inset-y-4 left-1/2 w-1.5 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#6c4f1d] via-[#d7ad53] to-[#4e350d] opacity-75" />
      {rings.map((idx) => (
        <div key={idx} className="relative flex w-full items-center justify-between px-0.5">
          {/* Punched page hole left */}
          <span className="h-3 w-3 rounded-full bg-[#120b06] ring-1 ring-[#6c5231]/60 shadow-inner" />
          {/* 3D Brass Ring */}
          <svg
            width="38"
            height="16"
            viewBox="0 0 38 16"
            fill="none"
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 drop-shadow-[0_3px_4px_rgba(0,0,0,0.85)]"
          >
            <defs>
              <linearGradient id={`ringBrass-${idx}`} x1="0" y1="0" x2="0" y2="16" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#694a15" />
                <stop offset="35%" stopColor="#f5de96" />
                <stop offset="62%" stopColor="#c79538" />
                <stop offset="100%" stopColor="#462f09" />
              </linearGradient>
            </defs>
            <rect
              x="2"
              y="3"
              width="34"
              height="9.5"
              rx="4.75"
              fill={`url(#ringBrass-${idx})`}
              stroke="#3b2607"
              strokeWidth="1"
            />
            <line x1="6" y1="6" x2="32" y2="6" stroke="#fff4c4" strokeOpacity="0.6" strokeWidth="1" />
          </svg>
          {/* Punched page hole right */}
          <span className="h-3 w-3 rounded-full bg-[#120b06] ring-1 ring-[#6c5231]/60 shadow-inner" />
        </div>
      ))}
    </div>
  );
}

interface RubberStampProps {
  text: string;
  variant?: "red" | "ink";
  className?: string;
}

export function RubberStamp({
  text,
  variant = "red",
  className = "",
}: RubberStampProps) {
  const palette =
    variant === "red"
      ? "border-[#9e1c24]/80 text-[#9e1c24]/88 bg-[#9e1c24]/[0.05]"
      : "border-[#2a2014]/70 text-[#2a2014]/82 bg-[#2a2014]/[0.04]";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none inline-block -rotate-6 select-none border-2 px-2.5 py-0.5 font-mono text-[11px] font-extrabold tracking-[0.22em] uppercase mix-blend-multiply shadow-xs ${palette} ${className}`}
    >
      <div className="border border-current/55 px-1.5 py-0.5 leading-tight">
        {text}
      </div>
    </div>
  );
}
