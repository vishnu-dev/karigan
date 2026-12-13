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
    <div className="absolute inset-0 z-40 bg-black/45 flex flex-col justify-end">
      <div className="bg-[#faf7f2] rounded-t-3xl max-h-[88dvh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-200">
          <h3 className="font-bold text-base text-indigo-950">{ui.settings}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-200 text-stone-600"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Daily Quota Meter */}
          {usage && (
            <section className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-stone-900 uppercase tracking-wide text-[11px]">
                  {ui.quotaLabel}
                </h4>
                <span className="font-bold text-indigo-900">
                  {usage.remaining} / {usage.dailyAiLimit} left
                </span>
              </div>
              <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    pctUsed >= 90 ? "bg-rose-500" : pctUsed >= 70 ? "bg-amber-500" : "bg-emerald-500"
                  }`}
                  style={{ width: `${pctUsed}%` }}
                />
              </div>
              <p className="text-[11px] text-stone-500">
                If daily cloud quota is reached, Karigan seamlessly falls back to browser speech &amp; built-in rules.
              </p>
            </section>
          )}

          {/* Engine status */}
          <section className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
            <h4 className="font-bold text-stone-900 uppercase tracking-wide text-[11px]">
              Speech &amp; Understanding Engines
            </h4>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-stone-800">Speech-to-Text &amp; TTS</div>
                <div className="text-stone-500">
                  {health.voiceEngine === "gemini"
                    ? `Gemini ${health.sttModel} + ${health.ttsModel}${health.liveEnabled ? " + Live API" : ""}`
                    : health.voiceEngine === "sarvam"
                      ? `Sarvam ${health.sttModel} + ${health.ttsModel}`
                      : "Using browser speech recognition and voices (fallback)"}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full font-bold shrink-0 ${
                  health.voiceEngine && health.voiceEngine !== "browser"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {health.voiceEngine === "gemini" ? "Gemini" : health.voiceEngine === "sarvam" ? "Sarvam" : "Fallback"}
              </span>
            </div>

            <div className="flex items-start justify-between gap-2 pt-2 border-t border-stone-100">
              <div>
                <div className="font-semibold text-stone-800">Understanding (NLU)</div>
                <div className="text-stone-500">
                  {health.gemini
                    ? "Gemini structured JSON extraction (with rule fallback)"
                    : "Built-in multilingual rule parser"}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full font-bold shrink-0 ${
                  health.gemini ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                }`}
              >
                {health.gemini ? "Gemini" : "Rules"}
              </span>
            </div>

            {health.voiceEngine && health.voiceEngine !== "browser" && health.speakers.length > 0 && (
              <div className="pt-2 border-t border-stone-100">
                <label className="block font-semibold text-stone-800 mb-1">
                  {health.voiceEngine === "gemini" ? "Gemini Voice" : "Sarvam TTS Voice"}
                </label>
                <select
                  value={ttsSpeaker}
                  onChange={(e) => onChangeSpeaker(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium capitalize"
                >
                  {health.speakers.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* Hands-free loop */}
          <section className="rounded-2xl bg-white border border-stone-200 p-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-semibold text-stone-900">Hands-free conversation loop</div>
                <div className="text-stone-500">
                  Re-opens mic automatically after Karigan finishes speaking (pauses after 30 s silence).
                </div>
              </div>
              <input
                type="checkbox"
                checked={handsFree}
                onChange={(e) => onToggleHandsFree(e.target.checked)}
                className="w-5 h-5 accent-saffron-600"
              />
            </label>
          </section>

          {/* Default measurement unit (Leader-only) */}
          {member.role === "leader" && (
            <section className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
              <div className="font-semibold text-stone-900">{ui.defaultUnit}</div>
              <div className="grid grid-cols-5 gap-1.5">
                {(["in", "cm", "ft", "m", "mm"] as MeasurementUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onUnitChange(u)}
                    className={`min-h-[38px] rounded-xl font-bold border ${
                      workshop.default_unit === u
                        ? "bg-indigo-900 text-white border-indigo-900"
                        : "bg-stone-50 text-stone-700 border-stone-200"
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
            <section className="rounded-2xl bg-rose-50 border border-rose-200 p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-rose-900">
                <ShieldAlert className="w-4 h-4" />
                <span>Demo Sandbox Controls</span>
              </div>
              <p className="text-rose-800/80">
                Changes stay inside your temporary demo session and never affect real workshops.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleReset}
                  className="min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  {resetting ? "Resetting..." : "Reset Demo"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onExitDemo();
                  }}
                  className="min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl bg-white border border-stone-300 text-stone-800 font-bold"
                >
                  <LogOut className="w-4 h-4" />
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
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-2xl bg-white border border-stone-300 hover:bg-stone-100 text-stone-800 font-bold"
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
