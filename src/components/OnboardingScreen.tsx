"use client";

import { useState } from "react";
import { Hammer, Paintbrush, Scissors, Sparkles, BrickWall, CheckCircle2 } from "lucide-react";
import { getUi } from "@/shared/i18n/ui";
import { LANG_LABELS, type Lang, type MeasurementUnit, type Trade } from "@/shared/types";

const TRADES: Array<{ id: Trade; label: string; defaultUnit: MeasurementUnit; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "tailoring", label: "Tailoring", defaultUnit: "in", icon: Scissors },
  { id: "carpentry", label: "Carpentry", defaultUnit: "ft", icon: Hammer },
  { id: "masonry", label: "Masonry", defaultUnit: "ft", icon: BrickWall },
  { id: "painting", label: "Painting", defaultUnit: "ft", icon: Paintbrush },
  { id: "decoration", label: "Decoration", defaultUnit: "ft", icon: Sparkles },
];

export function OnboardingScreen({
  phone,
  onCreated,
  onSignOut,
}: {
  phone: string | null;
  onCreated: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const [workshopName, setWorkshopName] = useState("");
  const [city, setCity] = useState("");
  const [leaderName, setLeaderName] = useState("");
  const [trade, setTrade] = useState<Trade>("tailoring");
  const [defaultLanguage, setDefaultLanguage] = useState<Lang>("en");
  const [defaultUnit, setDefaultUnit] = useState<MeasurementUnit>("in");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ui = getUi(defaultLanguage);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (workshopName.trim().length < 2 || city.trim().length < 2 || leaderName.trim().length < 2) {
      setError("Please fill in your workshop name, city, and your name.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workshopName: workshopName.trim(),
          city: city.trim(),
          trade,
          defaultLanguage,
          defaultUnit,
          leaderName: leaderName.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not create workshop.");
      } else {
        await onCreated();
      }
    } catch {
      setError("Network error. Please retry.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#09090B] text-[#F4F4F5]">
      <header className="sticky top-0 z-30 shrink-0 bg-[#09090B]/80 backdrop-blur-xl border-b border-white/[0.06] px-6 sm:px-8 pt-8 pb-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-sky-400/90">
              Karigan Onboarding
            </p>
            <h1 className="font-editorial text-2xl tracking-[-0.02em] mt-1">{ui.createWorkshopTitle}</h1>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
          >
            {ui.signOut}
          </button>
        </div>
        <p className="mt-1.5 text-xs text-[#A1A1AA]">
          {ui.createWorkshopSubtitle} {phone ? `(${phone})` : ""}
        </p>
      </header>

      <form onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto px-6 sm:px-8 py-6 space-y-5 no-scrollbar">
        <section className="rounded-3xl glass-surface p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">{ui.leaderName}</label>
            <input
              type="text"
              required
              value={leaderName}
              onChange={(e) => setLeaderName(e.target.value)}
              placeholder="e.g., Murugan"
              className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-white/[0.1] bg-white/[0.03] text-[#F4F4F5] placeholder:text-[#71717A] focus:bg-white/[0.05] focus:border-sky-400/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">{ui.workshopName}</label>
            <input
              type="text"
              required
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              placeholder="e.g., Sri Murugan Tailors"
              className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-white/[0.1] bg-white/[0.03] text-[#F4F4F5] placeholder:text-[#71717A] focus:bg-white/[0.05] focus:border-sky-400/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">{ui.city}</label>
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g., Chennai"
              className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-white/[0.1] bg-white/[0.03] text-[#F4F4F5] placeholder:text-[#71717A] focus:bg-white/[0.05] focus:border-sky-400/50 focus:outline-none"
            />
          </div>
        </section>

        <section className="rounded-3xl glass-surface p-5 space-y-3">
          <label className="block text-[11px] font-medium uppercase tracking-[0.14em] text-[#A1A1AA]">
            {ui.trade}
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            {TRADES.map((t) => {
              const Icon = t.icon;
              const active = trade === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTrade(t.id);
                    setDefaultUnit(t.defaultUnit);
                  }}
                  className={`flex items-center gap-2.5 px-3.5 py-3 rounded-2xl border text-xs font-medium tactile-press ${
                    active
                      ? "bg-[#F4F4F5] text-[#09090B] border-[#F4F4F5]"
                      : "bg-white/[0.03] text-[#A1A1AA] border-white/[0.08] hover:bg-white/[0.06] hover:text-[#F4F4F5]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-3xl glass-surface p-5 space-y-4">
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.14em] text-[#A1A1AA] mb-2.5">
              {ui.defaultLanguage}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setDefaultLanguage(code)}
                  className={`py-2.5 px-2 rounded-2xl border text-xs font-medium tactile-press ${
                    defaultLanguage === code
                      ? "bg-[#F4F4F5] text-[#09090B] border-[#F4F4F5]"
                      : "bg-white/[0.03] text-[#A1A1AA] border-white/[0.08] hover:text-[#F4F4F5]"
                  }`}
                >
                  {LANG_LABELS[code].native}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.14em] text-[#A1A1AA] mb-2.5">
              {ui.defaultUnit}
            </label>
            <div className="grid grid-cols-5 gap-2">
              {(["in", "cm", "ft", "m", "mm"] as MeasurementUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setDefaultUnit(u)}
                  className={`py-2.5 rounded-2xl border text-xs font-semibold tactile-press ${
                    defaultUnit === u
                      ? "bg-[#F4F4F5] text-[#09090B] border-[#F4F4F5]"
                      : "bg-white/[0.03] text-[#A1A1AA] border-white/[0.08] hover:text-[#F4F4F5]"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </section>

        {error && <p className="text-xs font-medium text-rose-300 px-1">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[50px] flex items-center justify-center gap-2 rounded-full bg-sky-400/20 hover:bg-sky-400/30 border border-sky-400/40 text-sky-200 text-sm font-semibold tactile-press disabled:opacity-40"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{busy ? "Creating…" : ui.createWorkshopCta}</span>
        </button>
      </form>
    </div>
  );
}
