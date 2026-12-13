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
    <div className="absolute inset-0 z-40 bg-zinc-950/30 backdrop-blur-sm flex flex-col justify-end">
      <div className="glass-surface-strong rounded-t-3xl max-h-[88dvh] flex flex-col border-t border-zinc-900/[0.08] animate-sheet-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-900/[0.06]">
          <div>
            <h3 className="font-editorial text-xl text-[#18181B]">Demo Journey</h3>
            <p className="text-[11px] text-[#52525B] mt-0.5">
              Tap any step to switch persona and send the sample utterance (works without a mic).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-zinc-900/[0.04] hover:bg-zinc-900/[0.08] border border-zinc-900/[0.08] text-[#52525B] hover:text-[#18181B] flex items-center justify-center tactile-press shrink-0"
            aria-label="Close demo journey"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-3 flex gap-2 overflow-x-auto no-scrollbar border-b border-zinc-900/[0.06]">
          {(Object.keys(DEMO_JOURNEYS) as Trade[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTrade(t)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize shrink-0 tactile-press border ${
                trade === t
                  ? "bg-[#18181B] text-white border-[#18181B]"
                  : "bg-white/60 text-[#52525B] border-zinc-900/[0.08] hover:text-[#18181B]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3 no-scrollbar">
          <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-sky-700 px-1">
            {journey.title}
          </div>
          {journey.steps.map((step, idx) => (
            <div
              key={idx}
              className="rounded-2xl glass-surface p-4 flex items-start justify-between gap-4"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="text-xs font-semibold text-[#18181B]">{step.title}</div>
                <div className="text-[11px] font-medium text-sky-700">
                  As {step.memberLabel}
                </div>
                <p className="font-editorial italic text-sm text-[#27272A] bg-zinc-900/[0.03] rounded-xl px-3 py-2 border border-zinc-900/[0.06]">
                  &ldquo;{step.utterance}&rdquo;
                </p>
                <p className="text-[11px] text-[#71717A]">{step.note}</p>
              </div>
              <button
                type="button"
                disabled={runningIdx !== null}
                onClick={() => handlePlay(idx, step)}
                className="min-h-[42px] px-4 rounded-full bg-[#18181B] hover:bg-zinc-800 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 tactile-press disabled:opacity-40"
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
