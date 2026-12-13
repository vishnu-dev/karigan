"use client";

import { useState } from "react";
import { Hammer, Paintbrush, Scissors, Sparkles, BrickWall, Crown, User, ChevronRight } from "lucide-react";
import { LANG_LABELS, type Lang, type Member, type Team, type Trade, type Workshop } from "@/shared/types";

export interface WorkshopWithRoster extends Workshop {
  members: Member[];
  teams: Team[];
}

const TRADE_META: Record<Trade, { icon: React.ComponentType<{ className?: string }>; accent: string }> = {
  tailoring: { icon: Scissors, accent: "bg-amber-400/15 text-amber-300 border border-amber-400/25" },
  carpentry: { icon: Hammer, accent: "bg-orange-400/15 text-orange-300 border border-orange-400/25" },
  masonry: { icon: BrickWall, accent: "bg-white/[0.08] text-[#E4E4E7] border border-white/[0.12]" },
  painting: { icon: Paintbrush, accent: "bg-sky-400/15 text-sky-300 border border-sky-400/25" },
  decoration: { icon: Sparkles, accent: "bg-pink-400/15 text-pink-300 border border-pink-400/25" },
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
    <div className="flex-1 min-h-0 flex flex-col bg-[#09090B] text-[#F4F4F5] overflow-hidden">
      <header className="px-6 sm:px-8 pt-8 pb-6 border-b border-white/[0.06] bg-[#09090B]/80 backdrop-blur-xl shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-sky-400/90">
              Voice-First Artisan Assistant
            </p>
            <h1 className="font-editorial text-3xl tracking-[-0.02em] mt-1">Karigan</h1>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <span
              className={`text-[10px] font-medium px-2.5 py-0.5 rounded-full border ${
                health.sarvam
                  ? "bg-emerald-400/10 text-emerald-300 border-emerald-400/25"
                  : "bg-amber-400/10 text-amber-300 border-amber-400/25"
              }`}
            >
              {health.sarvam ? "Sarvam STT+TTS" : "Browser Speech"}
            </span>
            <span
              className={`text-[10px] font-medium px-2.5 py-0.5 rounded-full border ${
                health.gemini
                  ? "bg-emerald-400/10 text-emerald-300 border-emerald-400/25"
                  : "bg-amber-400/10 text-amber-300 border-amber-400/25"
              }`}
            >
              {health.gemini ? "Gemini NLU" : "Rule Parser"}
            </span>
          </div>
        </div>
        <p className="mt-2.5 text-xs text-[#A1A1AA] leading-relaxed">
          Who&apos;s speaking? Pick your workshop, language, and speaker profile.
        </p>
      </header>

      <main className="flex-1 px-6 sm:px-8 py-6 space-y-7 overflow-y-auto no-scrollbar">
        {/* Step 1: Workshop */}
        <section>
          <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#71717A] mb-3">
            1. Select Workshop
          </h2>
          <div className="space-y-2.5">
            {workshops.map((ws) => {
              const meta = TRADE_META[ws.trade];
              const Icon = meta.icon;
              const active = ws.id === selectedWs?.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => handleWsPick(ws)}
                  className={`w-full flex items-center gap-3.5 p-3.5 rounded-2xl border text-left tactile-press ${
                    active
                      ? "bg-white/[0.08] border-sky-400/50"
                      : "glass-surface hover:bg-white/[0.06]"
                  }`}
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-[#F4F4F5] truncate">{ws.name}</div>
                    <div className="text-xs text-[#A1A1AA] capitalize">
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
          <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#71717A] mb-3">
            2. Reply Language
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedLang(code)}
                className={`min-h-[46px] px-2.5 py-2 rounded-2xl border text-xs font-medium tactile-press ${
                  selectedLang === code
                    ? "bg-[#F4F4F5] text-[#09090B] border-[#F4F4F5]"
                    : "glass-surface text-[#A1A1AA] hover:text-[#F4F4F5]"
                }`}
              >
                <div>{LANG_LABELS[code].native}</div>
                <div className={`text-[10px] ${selectedLang === code ? "text-[#09090B]/70" : "text-[#71717A]"}`}>
                  {LANG_LABELS[code].name}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Step 3: Member */}
        {selectedWs && (
          <section className="pb-4">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#71717A] mb-3">
              3. Who&apos;s Speaking?
            </h2>
            <div className="space-y-2.5">
              {selectedWs.members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelect(selectedWs.id, m.id, selectedLang)}
                  className="w-full min-h-[58px] flex items-center justify-between gap-3 px-4 py-3 rounded-2xl glass-surface hover:bg-white/[0.08] hover:border-white/[0.16] tactile-press text-left"
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm ${
                        m.role === "leader"
                          ? "bg-amber-400/20 text-amber-300 border border-amber-400/30"
                          : "bg-white/[0.06] text-[#E4E4E7] border border-white/[0.1]"
                      }`}
                    >
                      {m.role === "leader" ? <Crown className="w-4 h-4" /> : <User className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-[#F4F4F5] flex items-center gap-2">
                        <span>{m.name}</span>
                        {m.role === "leader" && (
                          <span className="text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/25">
                            Leader
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#A1A1AA]">
                        {m.role === "leader" ? "Create orders, assign work, summaries" : "View my tasks & report progress"}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#71717A]" />
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
