"use client";

import { Mic, MicOff } from "lucide-react";

export type VoicePhase = "idle" | "listening" | "thinking" | "speaking";

export function VoiceOrb({
  phase,
  level,
  online,
  label,
  ariaLabel,
  onTap,
}: {
  phase: VoicePhase;
  level: number;
  online: boolean;
  label: string;
  ariaLabel: string;
  onTap: () => void;
}) {
  const clampedLevel = Math.max(0, Math.min(1, level));
  const dynamicScale =
    phase === "listening"
      ? 1 + clampedLevel * 0.16
      : phase === "speaking"
        ? 1.04 + clampedLevel * 0.1
        : 1;

  return (
    <div className="flex flex-col items-center select-none">
      <div className="relative flex items-center justify-center">
        {/* Ambient radial aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-40 h-40 rounded-full blur-2xl transition-all duration-700 ease-out"
          style={{
            background:
              phase === "listening"
                ? "radial-gradient(circle, rgba(14, 165, 233, 0.28) 0%, rgba(14, 165, 233, 0) 70%)"
                : phase === "thinking"
                  ? "radial-gradient(circle, rgba(14, 165, 233, 0.16) 0%, rgba(245, 158, 11, 0.12) 45%, transparent 75%)"
                  : phase === "speaking"
                    ? "radial-gradient(circle, rgba(16, 185, 129, 0.24) 0%, rgba(14, 165, 233, 0.08) 55%, transparent 75%)"
                    : "radial-gradient(circle, rgba(24, 24, 27, 0.07) 0%, transparent 70%)",
            transform: `scale(${phase === "listening" ? 1 + clampedLevel * 0.25 : 1})`,
          }}
        />

        {/* Organic expanding ripple for active voice states */}
        {(phase === "listening" || phase === "speaking") && (
          <>
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute w-[78px] h-[78px] rounded-full border animate-orb-ripple ${
                phase === "listening" ? "border-sky-500/45" : "border-emerald-500/40"
              }`}
            />
            <span
              aria-hidden="true"
              style={{ animationDelay: "0.9s" }}
              className={`pointer-events-none absolute w-[78px] h-[78px] rounded-full border animate-orb-ripple ${
                phase === "listening" ? "border-sky-500/25" : "border-emerald-500/25"
              }`}
            />
          </>
        )}

        {/* Primary Orb Trigger */}
        <button
          type="button"
          onClick={onTap}
          disabled={phase === "thinking"}
          aria-label={ariaLabel}
          style={{
            transform: `scale(${dynamicScale})`,
            transition:
              "transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 360ms ease, border-color 300ms ease",
          }}
          className={`relative w-[76px] h-[76px] rounded-full flex items-center justify-center overflow-hidden active:scale-[0.94] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70 focus-visible:ring-offset-4 focus-visible:ring-offset-[#FAF8F5] disabled:cursor-wait ${
            phase === "listening"
              ? "border border-sky-500/55 bg-sky-50/90 shadow-[0_8px_32px_rgba(14,165,233,0.28)]"
              : phase === "thinking"
                ? "border border-zinc-900/15 bg-white/85 shadow-[0_8px_28px_rgba(24,24,27,0.08)]"
                : phase === "speaking"
                  ? "border border-emerald-500/50 bg-emerald-50/90 shadow-[0_8px_32px_rgba(16,185,129,0.24)]"
                  : "border border-zinc-900/12 bg-white/85 hover:bg-white hover:border-zinc-900/22 shadow-[0_8px_28px_rgba(24,24,27,0.06)]"
          } backdrop-blur-xl`}
        >
          {/* Inner iridescent / morphing layer */}
          {phase === "thinking" && (
            <span
              aria-hidden="true"
              className="absolute inset-1.5 animate-orb-morph opacity-85"
              style={{
                background:
                  "conic-gradient(from 90deg, rgba(228,228,231,0.85), rgba(56,189,248,0.65), rgba(245,158,11,0.5), rgba(228,228,231,0.85))",
                filter: "blur(6px)",
              }}
            />
          )}

          {phase === "idle" && (
            <span
              aria-hidden="true"
              className="absolute inset-2 rounded-full bg-gradient-to-b from-zinc-900/[0.04] to-transparent animate-orb-breathe"
            />
          )}

          {/* Organic waveform / glyph */}
          <span className="relative z-10 flex items-center justify-center">
            {phase === "listening" ? (
              <svg
                viewBox="0 0 48 48"
                className="w-8 h-8 text-sky-600"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d={
                    clampedLevel > 0.15
                      ? `M8 24 Q14 ${14 - clampedLevel * 8} 20 24 T32 24 T40 24`
                      : "M8 24 Q16 18 24 24 T40 24"
                  }
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  className="transition-all duration-150"
                />
                <path
                  d={
                    clampedLevel > 0.15
                      ? `M12 24 Q18 ${34 + clampedLevel * 6} 24 24 T36 24`
                      : "M12 24 Q18 30 24 24 T36 24"
                  }
                  stroke="currentColor"
                  strokeOpacity="0.45"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  className="transition-all duration-150"
                />
              </svg>
            ) : phase === "speaking" ? (
              <svg
                viewBox="0 0 48 48"
                className="w-8 h-8 text-emerald-600 animate-speaking-cadence"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="24" cy="24" r="6" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="24" cy="24" r="12" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.4" />
                <circle cx="24" cy="24" r="18" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.2" />
              </svg>
            ) : phase === "thinking" ? (
              <span className="w-3 h-3 rounded-full bg-zinc-800/80 shadow-[0_0_12px_rgba(24,24,27,0.25)] animate-orb-breathe" />
            ) : !online ? (
              <MicOff className="w-6 h-6 text-[#71717A]" strokeWidth={1.6} />
            ) : (
              <Mic className="w-6 h-6 text-[#27272A]" strokeWidth={1.6} />
            )}
          </span>
        </button>
      </div>

      <span className="mt-3 text-[11px] font-medium tracking-[0.14em] uppercase text-[#71717A]">
        {label}
      </span>
    </div>
  );
}
