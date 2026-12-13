"use client";

import { useState } from "react";
import { LogOut, RotateCcw, ShieldAlert, X } from "lucide-react";
import { getUi } from "@/shared/i18n/ui";
import type { MeasurementUnit, Member, UsageQuotaInfo, Workshop } from "@/shared/types";

export function SettingsModal({
  workshop,
  member,
  health,
  usage,
  isDemo,
  handsFree,
  ttsSpeaker,
  onToggleHandsFree,
  onChangeSpeaker,
  onUnitChange,
  onResetDemo,
  onExitDemo,
  onSignOut,
  onClose,
}: {
  workshop: Workshop;
  member: Member;
  health: {
    voiceEngine?: "gemini" | "sarvam" | "browser";
    liveEnabled?: boolean;
    sarvam: boolean;
    gemini: boolean;
    speakers: string[];
    sttModel: string;
    ttsModel: string;
  };
  usage: UsageQuotaInfo | null;
  isDemo: boolean;
  handsFree: boolean;
  ttsSpeaker: string;
  onToggleHandsFree: (v: boolean) => void;
  onChangeSpeaker: (s: string) => void;
  onUnitChange: (unit: MeasurementUnit) => void;
  onResetDemo: () => Promise<void>;
  onExitDemo: () => void;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}) {
  const ui = getUi(member.language);
  const [resetting, setResetting] = useState(false);

  const handleReset = async () => {
    setResetting(true);
    await onResetDemo();
    setResetting(false);
    onClose();
  };

  const usedCount = usage ? Math.max(0, usage.dailyAiLimit - usage.remaining) : 0;
  const pctUsed = usage && usage.dailyAiLimit > 0 ? Math.min(100, Math.round((usedCount / usage.dailyAiLimit) * 100)) : 0;

  return (
    <div className="absolute inset-0 z-40 bg-black/65 backdrop-blur-sm flex flex-col justify-end">
      <div className="glass-surface-strong rounded-t-3xl max-h-[88dvh] flex flex-col border-t border-white/[0.1] animate-sheet-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <h3 className="font-editorial text-xl text-[#F4F4F5]">{ui.settings}</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center tactile-press"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs no-scrollbar">
          {/* Daily Quota Meter */}
          {usage && (
            <section className="rounded-2xl glass-surface p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-medium text-[#A1A1AA] uppercase tracking-[0.14em] text-[10px]">
                  {ui.quotaLabel}
                </h4>
                <span className="font-semibold text-[#F4F4F5]">
                  {usage.remaining} / {usage.dailyAiLimit} left
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    pctUsed >= 90 ? "bg-rose-400" : pctUsed >= 70 ? "bg-amber-400" : "bg-emerald-400"
                  }`}
                  style={{ width: `${pctUsed}%` }}
                />
              </div>
              <p className="text-[11px] text-[#71717A] leading-relaxed">
                If daily cloud quota is reached, Karigan seamlessly falls back to browser speech &amp; built-in rules.
              </p>
            </section>
          )}

          {/* Engine status */}
          <section className="rounded-2xl glass-surface p-4 space-y-3">
            <h4 className="font-medium text-[#A1A1AA] uppercase tracking-[0.14em] text-[10px]">
              Speech &amp; Understanding Engines
            </h4>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-medium text-[#F4F4F5]">Speech-to-Text &amp; TTS</div>
                <div className="text-[#A1A1AA] mt-0.5">
                  {health.voiceEngine === "gemini"
                    ? `Gemini ${health.sttModel} + ${health.ttsModel}${health.liveEnabled ? " + Live API" : ""}`
                    : health.voiceEngine === "sarvam"
                      ? `Sarvam ${health.sttModel} + ${health.ttsModel}`
                      : "Using browser speech recognition and voices (fallback)"}
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-medium border shrink-0 ${
                  health.voiceEngine && health.voiceEngine !== "browser"
                    ? "bg-emerald-400/10 text-emerald-300 border-emerald-400/25"
                    : "bg-amber-400/10 text-amber-300 border-amber-400/25"
                }`}
              >
                {health.voiceEngine === "gemini" ? "Gemini" : health.voiceEngine === "sarvam" ? "Sarvam" : "Fallback"}
              </span>
            </div>

            <div className="flex items-start justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <div>
                <div className="font-medium text-[#F4F4F5]">Understanding (NLU)</div>
                <div className="text-[#A1A1AA] mt-0.5">
                  {health.gemini
                    ? "Gemini structured JSON extraction (with rule fallback)"
                    : "Built-in multilingual rule parser"}
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-medium border shrink-0 ${
                  health.gemini
                    ? "bg-emerald-400/10 text-emerald-300 border-emerald-400/25"
                    : "bg-amber-400/10 text-amber-300 border-amber-400/25"
                }`}
              >
                {health.gemini ? "Gemini" : "Rules"}
              </span>
            </div>

            {health.voiceEngine && health.voiceEngine !== "browser" && health.speakers.length > 0 && (
              <div className="pt-3 border-t border-white/[0.06]">
                <label className="block font-medium text-[#A1A1AA] mb-1.5">
                  {health.voiceEngine === "gemini" ? "Gemini Voice" : "Sarvam TTS Voice"}
                </label>
                <select
                  value={ttsSpeaker}
                  onChange={(e) => onChangeSpeaker(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#F4F4F5] px-3 py-2 text-xs font-medium capitalize focus:outline-none focus:border-sky-400/50"
                >
                  {health.speakers.map((s) => (
                    <option key={s} value={s} className="bg-[#121216] text-[#F4F4F5]">
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* Hands-free loop */}
          <section className="rounded-2xl glass-surface p-4">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="font-medium text-[#F4F4F5]">Hands-free conversation loop</div>
                <div className="text-[#A1A1AA] mt-0.5 leading-relaxed">
                  Re-opens mic automatically after Karigan finishes speaking (pauses after 30 s silence).
                </div>
              </div>
              <input
                type="checkbox"
                checked={handsFree}
                onChange={(e) => onToggleHandsFree(e.target.checked)}
                className="w-5 h-5 accent-sky-400 rounded cursor-pointer"
              />
            </label>
          </section>

          {/* Default measurement unit (Leader-only) */}
          {member.role === "leader" && (
            <section className="rounded-2xl glass-surface p-4 space-y-2.5">
              <div className="font-medium text-[#A1A1AA] uppercase tracking-[0.14em] text-[10px]">
                {ui.defaultUnit}
              </div>
              <div className="grid grid-cols-5 gap-2">
                {(["in", "cm", "ft", "m", "mm"] as MeasurementUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onUnitChange(u)}
                    className={`min-h-[38px] rounded-xl font-semibold border tactile-press ${
                      workshop.default_unit === u
                        ? "bg-[#F4F4F5] text-[#09090B] border-[#F4F4F5]"
                        : "bg-white/[0.03] text-[#A1A1AA] border-white/[0.08] hover:text-[#F4F4F5]"
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Demo sandbox reset OR Sign Out */}
          {isDemo ? (
            <section className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-rose-200">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <span>Demo Sandbox Controls</span>
              </div>
              <p className="text-rose-200/75 leading-relaxed">
                Changes stay inside your temporary demo session and never affect real workshops.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleReset}
                  className="min-h-[42px] flex items-center justify-center gap-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-rose-200 font-semibold tactile-press disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {resetting ? "Resetting…" : "Reset Demo"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onExitDemo();
                  }}
                  className="min-h-[42px] flex items-center justify-center gap-1.5 rounded-full glass-surface hover:bg-white/[0.08] text-[#F4F4F5] font-medium tactile-press"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {ui.exitDemo}
                </button>
              </div>
            </section>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                void onSignOut();
              }}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-full glass-surface hover:bg-white/[0.08] text-[#F4F4F5] font-medium tactile-press"
            >
              <LogOut className="w-4 h-4" />
              <span>{ui.signOut}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
