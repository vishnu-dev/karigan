"use client";

import { useState } from "react";
import { Play, X } from "lucide-react";
import { DEMO_JOURNEYS, type DemoStep } from "@/client/demoScripts";
import type { Trade } from "@/shared/types";

export function DemoJourneyModal({
  currentTrade,
  onRunStep,
  onClose,
}: {
  currentTrade: Trade;
  onRunStep: (workshopId: string, step: DemoStep) => Promise<void>;
  onClose: () => void;
}) {
  const [trade, setTrade] = useState<Trade>(currentTrade);
  const [runningIdx, setRunningIdx] = useState<number | null>(null);
  const journey = DEMO_JOURNEYS[trade];

  const handlePlay = async (idx: number, step: DemoStep) => {
    setRunningIdx(idx);
    await onRunStep(journey.workshopId, step);
    setRunningIdx(null);
    onClose();
  };

  return (
    <div className="absolute inset-0 z-40 bg-black/65 backdrop-blur-sm flex flex-col justify-end">
      <div className="glass-surface-strong rounded-t-3xl max-h-[88dvh] flex flex-col border-t border-white/[0.1] animate-sheet-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <div>
            <h3 className="font-editorial text-xl text-[#F4F4F5]">Demo Journey</h3>
            <p className="text-[11px] text-[#A1A1AA] mt-0.5">
              Tap any step to switch persona and send the sample utterance (works without a mic).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center tactile-press shrink-0"
            aria-label="Close demo journey"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-3 flex gap-2 overflow-x-auto no-scrollbar border-b border-white/[0.06]">
          {(Object.keys(DEMO_JOURNEYS) as Trade[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTrade(t)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize shrink-0 tactile-press border ${
                trade === t
                  ? "bg-[#F4F4F5] text-[#09090B] border-[#F4F4F5]"
                  : "bg-white/[0.03] text-[#A1A1AA] border-white/[0.08] hover:text-[#F4F4F5]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3 no-scrollbar">
          <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-sky-400/90 px-1">
            {journey.title}
          </div>
          {journey.steps.map((step, idx) => (
            <div
              key={idx}
              className="rounded-2xl glass-surface p-4 flex items-start justify-between gap-4"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="text-xs font-semibold text-[#F4F4F5]">{step.title}</div>
                <div className="text-[11px] font-medium text-sky-300/90">
                  As {step.memberLabel}
                </div>
                <p className="font-editorial italic text-sm text-[#E4E4E7] bg-white/[0.03] rounded-xl px-3 py-2 border border-white/[0.06]">
                  &ldquo;{step.utterance}&rdquo;
                </p>
                <p className="text-[11px] text-[#71717A]">{step.note}</p>
              </div>
              <button
                type="button"
                disabled={runningIdx !== null}
                onClick={() => handlePlay(idx, step)}
                className="min-h-[42px] px-4 rounded-full bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 text-xs font-semibold flex items-center gap-1.5 shrink-0 tactile-press disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Play
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
