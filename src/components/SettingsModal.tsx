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
  onResetWorkshop,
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
  onResetWorkshop?: () => Promise<void>;
  onExitDemo: () => void;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}) {
  const ui = getUi(member.language);
  const [resetting, setResetting] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const handleReset = async () => {
    setResetting(true);
    setResetError(null);
    try {
      await onResetDemo();
      onClose();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : "Failed to reset demo.");
    } finally {
      setResetting(false);
    }
  };

  const handleResetWorkshop = async () => {
    if (!onResetWorkshop) return;
    setResetting(true);
    setResetError(null);
    try {
      await onResetWorkshop();
      setConfirmingReset(false);
      onClose();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : "Failed to reset workshop data.");
    } finally {
      setResetting(false);
    }
  };

  const usedCount = usage ? Math.max(0, usage.dailyAiLimit - usage.remaining) : 0;
  const pctUsed = usage && usage.dailyAiLimit > 0 ? Math.min(100, Math.round((usedCount / usage.dailyAiLimit) * 100)) : 0;

  return (
    <div className="absolute inset-0 z-40 bg-zinc-950/30 backdrop-blur-sm flex flex-col justify-end">
      <div className="glass-surface-strong rounded-t-3xl max-h-[88dvh] flex flex-col border-t border-zinc-900/[0.08] animate-sheet-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-900/[0.06]">
          <h3 className="font-editorial text-xl text-[#18181B]">{ui.settings}</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-zinc-900/[0.04] hover:bg-zinc-900/[0.08] border border-zinc-900/[0.08] text-[#52525B] hover:text-[#18181B] flex items-center justify-center tactile-press"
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
                <h4 className="font-medium text-[#71717A] uppercase tracking-[0.14em] text-[10px]">
                  {ui.quotaLabel}
                </h4>
                <span className="font-semibold text-[#18181B]">
                  {usage.remaining} / {usage.dailyAiLimit} left
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-zinc-900/[0.06] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    pctUsed >= 90 ? "bg-rose-500" : pctUsed >= 70 ? "bg-amber-500" : "bg-emerald-500"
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
            <h4 className="font-medium text-[#71717A] uppercase tracking-[0.14em] text-[10px]">
              Speech &amp; Understanding Engines
            </h4>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-medium text-[#18181B]">Speech-to-Text &amp; TTS</div>
                <div className="text-[#52525B] mt-0.5">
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
                    ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/25"
                    : "bg-amber-500/10 text-amber-800 border-amber-500/25"
                }`}
              >
                {health.voiceEngine === "gemini" ? "Gemini" : health.voiceEngine === "sarvam" ? "Sarvam" : "Fallback"}
              </span>
            </div>

            <div className="flex items-start justify-between gap-3 pt-3 border-t border-zinc-900/[0.06]">
              <div>
                <div className="font-medium text-[#18181B]">Understanding (NLU)</div>
                <div className="text-[#52525B] mt-0.5">
                  {health.gemini
                    ? "Gemini structured JSON extraction (with rule fallback)"
                    : "Built-in multilingual rule parser"}
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-medium border shrink-0 ${
                  health.gemini
                    ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/25"
                    : "bg-amber-500/10 text-amber-800 border-amber-500/25"
                }`}
              >
                {health.gemini ? "Gemini" : "Rules"}
              </span>
            </div>

            {health.voiceEngine && health.voiceEngine !== "browser" && health.speakers.length > 0 && (
              <div className="pt-3 border-t border-zinc-900/[0.06]">
                <label className="block font-medium text-[#52525B] mb-1.5">
                  {health.voiceEngine === "gemini" ? "Gemini Voice" : "Sarvam TTS Voice"}
                </label>
                <select
                  value={ttsSpeaker}
                  onChange={(e) => onChangeSpeaker(e.target.value)}
                  className="w-full rounded-xl border border-zinc-900/[0.1] bg-white/75 text-[#18181B] px-3 py-2 text-xs font-medium capitalize focus:outline-none focus:border-sky-500/50"
                >
                  {health.speakers.map((s) => (
                    <option key={s} value={s} className="bg-white text-[#18181B]">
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
                <div className="font-medium text-[#18181B]">Hands-free conversation loop</div>
                <div className="text-[#52525B] mt-0.5 leading-relaxed">
                  Re-opens mic automatically after Karigan finishes speaking (pauses after 30 s silence).
                </div>
              </div>
              <input
                type="checkbox"
                checked={handsFree}
                onChange={(e) => onToggleHandsFree(e.target.checked)}
                className="w-5 h-5 accent-sky-600 rounded cursor-pointer"
              />
            </label>
          </section>

          {/* Default measurement unit (Leader-only) */}
          {member.role === "leader" && (
            <section className="rounded-2xl glass-surface p-4 space-y-2.5">
              <div className="font-medium text-[#71717A] uppercase tracking-[0.14em] text-[10px]">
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
                        ? "bg-[#18181B] text-white border-[#18181B]"
                        : "bg-white/60 text-[#52525B] border-zinc-900/[0.08] hover:text-[#18181B]"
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
            <section className="rounded-2xl bg-rose-500/[0.06] border border-rose-500/20 p-4 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-rose-900">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                <span>Demo Sandbox Controls</span>
              </div>
              <p className="text-rose-800/80 leading-relaxed">
                Changes stay inside your temporary demo session and never affect real workshops.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleReset}
                  className="min-h-[42px] flex items-center justify-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold tactile-press disabled:opacity-40"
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
                  className="min-h-[42px] flex items-center justify-center gap-1.5 rounded-full glass-surface hover:bg-white text-[#18181B] font-medium tactile-press"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {ui.exitDemo}
                </button>
              </div>
            </section>
          ) : (
            <div className="space-y-3">
              {member.role === "leader" && onResetWorkshop && (
                <section className="rounded-2xl bg-rose-500/[0.06] border border-rose-500/20 p-4 space-y-3">
                  <div className="flex items-center gap-2 font-semibold text-rose-900">
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                    <span>{ui.resetWorkshopData}</span>
                  </div>
                  <p className="text-rose-800/80 leading-relaxed">
                    {ui.resetWorkshopDesc}
                  </p>
                  {resetError && (
                    <p className="text-rose-700 font-medium">{resetError}</p>
                  )}
                  {confirmingReset ? (
                    <div className="space-y-2.5">
                      <p className="font-semibold text-rose-900">{ui.resetConfirmPrompt}</p>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={resetting}
                          onClick={() => {
                            setConfirmingReset(false);
                            setResetError(null);
                          }}
                          className="min-h-[42px] flex items-center justify-center rounded-full glass-surface hover:bg-white text-[#18181B] font-medium tactile-press disabled:opacity-40"
                        >
                          {ui.cancel}
                        </button>
                        <button
                          type="button"
                          disabled={resetting}
                          onClick={() => void handleResetWorkshop()}
                          className="min-h-[42px] flex items-center justify-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold tactile-press disabled:opacity-40"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {resetting ? ui.resetting : ui.confirmReset}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={() => {
                        setResetError(null);
                        setConfirmingReset(true);
                      }}
                      className="w-full min-h-[42px] flex items-center justify-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold tactile-press disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{ui.resetWorkshopData}</span>
                    </button>
                  )}
                </section>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  void onSignOut();
                }}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-full glass-surface hover:bg-white text-[#18181B] font-medium tactile-press"
              >
                <LogOut className="w-4 h-4" />
                <span>{ui.signOut}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
