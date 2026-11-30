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
    <div className="absolute inset-0 z-40 bg-black/45 flex flex-col justify-end">
      <div className="bg-[#faf7f2] rounded-t-3xl max-h-[88dvh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-200">
          <div>
            <h3 className="font-bold text-base text-indigo-950">Demo Journey</h3>
            <p className="text-[11px] text-stone-500">
              Tap any step to switch persona and send the sample utterance (works without a mic).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-200 text-stone-600"
            aria-label="Close demo journey"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-3 py-2.5 flex gap-1.5 overflow-x-auto border-b border-stone-200 bg-white">
          {(Object.keys(DEMO_JOURNEYS) as Trade[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTrade(t)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold capitalize shrink-0 ${
                trade === t ? "bg-saffron-600 text-white" : "bg-stone-100 text-stone-700"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          <div className="text-xs font-bold text-indigo-900 px-1">{journey.title}</div>
          {journey.steps.map((step, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-white border border-stone-200 p-3 flex items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-stone-900">{step.title}</div>
                <div className="text-[11px] font-semibold text-indigo-800 mt-0.5">
                  As {step.memberLabel}
                </div>
                <p className="mt-1 text-xs text-stone-700 bg-stone-50 rounded-lg px-2 py-1.5 border border-stone-100">
                  &ldquo;{step.utterance}&rdquo;
                </p>
                <p className="mt-1 text-[11px] text-stone-500">{step.note}</p>
              </div>
              <button
                type="button"
                disabled={runningIdx !== null}
                onClick={() => handlePlay(idx, step)}
                className="min-h-[42px] px-3 rounded-xl bg-saffron-600 hover:bg-saffron-700 text-white text-xs font-bold flex items-center gap-1 shrink-0 disabled:opacity-50"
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
