"use client";

import { useState } from "react";
import { Hammer, Paintbrush, Scissors, Sparkles, BrickWall, Crown, User, ChevronRight } from "lucide-react";
import { LANG_LABELS, type Lang, type Member, type Team, type Trade, type Workshop } from "@/shared/types";

export interface WorkshopWithRoster extends Workshop {
  members: Member[];
  teams: Team[];
}

const TRADE_META: Record<Trade, { icon: React.ComponentType<{ className?: string }>; accent: string }> = {
  tailoring: { icon: Scissors, accent: "bg-saffron-100 text-saffron-700" },
  carpentry: { icon: Hammer, accent: "bg-amber-100 text-amber-800" },
  masonry: { icon: BrickWall, accent: "bg-stone-200 text-stone-800" },
  painting: { icon: Paintbrush, accent: "bg-indigo-100 text-indigo-800" },
  decoration: { icon: Sparkles, accent: "bg-pink-100 text-pink-700" },
};

export function PersonaPicker({
  workshops,
  health,
  onSelect,
}: {
  workshops: WorkshopWithRoster[];
  health: { sarvam: boolean; gemini: boolean };
  onSelect: (workshopId: string, memberId: string, lang: Lang) => void;
}) {
  const [selectedWsId, setSelectedWsId] = useState<string>(workshops[0]?.id ?? "");
  const selectedWs = workshops.find((w) => w.id === selectedWsId) ?? workshops[0];
  const [selectedLang, setSelectedLang] = useState<Lang>(selectedWs?.default_language ?? "en");

  const handleWsPick = (ws: WorkshopWithRoster) => {
    setSelectedWsId(ws.id);
    setSelectedLang(ws.default_language);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#faf7f2]">
      <header className="bg-indigo-900 text-white px-5 pt-7 pb-6 rounded-b-3xl shadow-md">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-saffron-500">
              Voice-First Artisan Assistant
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">Karigan</h1>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                health.sarvam
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                  : "bg-amber-500/20 text-amber-200 border border-amber-400/30"
              }`}
            >
              {health.sarvam ? "Sarvam STT+TTS" : "Browser Speech (key not set)"}
            </span>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                health.gemini
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                  : "bg-amber-500/20 text-amber-200 border border-amber-400/30"
              }`}
            >
              {health.gemini ? "Gemini NLU" : "Rule Parser (key not set)"}
            </span>
          </div>
        </div>
        <p className="mt-2 text-xs text-indigo-200 leading-relaxed">
          Who&apos;s speaking? Pick your workshop, your name, and your preferred language.
        </p>
      </header>

      <main className="flex-1 px-4 py-5 space-y-5 overflow-y-auto">
        {/* Step 1: Workshop */}
        <section>
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-2.5">
            1. Select Workshop
          </h2>
          <div className="space-y-2">
            {workshops.map((ws) => {
              const meta = TRADE_META[ws.trade];
              const Icon = meta.icon;
              const active = ws.id === selectedWs?.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => handleWsPick(ws)}
                  className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition-all ${
                    active
                      ? "bg-white border-saffron-600 ring-2 ring-saffron-500/20 shadow-sm"
                      : "bg-white/70 border-stone-200 hover:bg-white"
                  }`}
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-stone-900 truncate">{ws.name}</div>
                    <div className="text-xs text-stone-500 capitalize">
                      {ws.trade} · {ws.city} · {LANG_LABELS[ws.default_language].native}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 2: Language */}
        <section>
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
            2. Reply Language
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedLang(code)}
                className={`min-h-[42px] px-2 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                  selectedLang === code
                    ? "bg-indigo-900 text-white border-indigo-900"
                    : "bg-white text-stone-700 border-stone-200 hover:border-indigo-300"
                }`}
              >
                <div>{LANG_LABELS[code].native}</div>
                <div className={`text-[10px] ${selectedLang === code ? "text-indigo-200" : "text-stone-400"}`}>
                  {LANG_LABELS[code].name}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Step 3: Member */}
        {selectedWs && (
          <section>
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-2.5">
              3. Who&apos;s Speaking?
            </h2>
            <div className="space-y-2">
              {selectedWs.members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelect(selectedWs.id, m.id, selectedLang)}
                  className="w-full min-h-[54px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-white border border-stone-200 hover:border-saffron-500 hover:shadow-sm transition-all text-left"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm ${
                        m.role === "leader"
                          ? "bg-saffron-600 text-white"
                          : "bg-indigo-100 text-indigo-900"
                      }`}
                    >
                      {m.role === "leader" ? <Crown className="w-4 h-4" /> : <User className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-stone-900 flex items-center gap-2">
                        <span>{m.name}</span>
                        {m.role === "leader" && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-saffron-100 text-saffron-700">
                            Leader
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-stone-500">
                        {m.role === "leader" ? "Create orders, assign work, summaries" : "View my tasks & report progress"}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-stone-400" />
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
