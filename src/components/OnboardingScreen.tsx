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
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#faf7f2]">
      <header className="sticky top-0 z-30 shrink-0 bg-indigo-900 text-white px-5 pt-7 pb-5 rounded-b-3xl shadow-md">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-saffron-500">
              Karigan Onboarding
            </p>
            <h1 className="text-xl font-extrabold mt-0.5">{ui.createWorkshopTitle}</h1>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-xs font-semibold text-indigo-200 hover:text-white underline"
          >
            {ui.signOut}
          </button>
        </div>
        <p className="mt-1.5 text-xs text-indigo-200">
          {ui.createWorkshopSubtitle} {phone ? `(${phone})` : ""}
        </p>
      </header>

      <form onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 space-y-4">
        <section className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">{ui.leaderName}</label>
            <input
              type="text"
              required
              value={leaderName}
              onChange={(e) => setLeaderName(e.target.value)}
              placeholder="e.g., Murugan"
              className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50 focus:bg-white focus:border-indigo-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">{ui.workshopName}</label>
            <input
              type="text"
              required
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              placeholder="e.g., Sri Murugan Tailors"
              className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50 focus:bg-white focus:border-indigo-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">{ui.city}</label>
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g., Chennai"
              className="w-full px-3 py-2 text-sm rounded-xl border border-stone-300 bg-stone-50 focus:bg-white focus:border-indigo-600 focus:outline-none"
            />
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-stone-200 p-4 space-y-2.5">
          <label className="block text-xs font-bold uppercase tracking-wider text-stone-500">
            {ui.trade}
          </label>
          <div className="grid grid-cols-2 gap-2">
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
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? "bg-indigo-900 text-white border-indigo-900"
                      : "bg-stone-50 text-stone-700 border-stone-200"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
              {ui.defaultLanguage}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setDefaultLanguage(code)}
                  className={`py-2 px-1 rounded-xl border text-xs font-semibold ${
                    defaultLanguage === code
                      ? "bg-indigo-900 text-white border-indigo-900"
                      : "bg-stone-50 text-stone-700 border-stone-200"
                  }`}
                >
                  {LANG_LABELS[code].native}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
              {ui.defaultUnit}
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {(["in", "cm", "ft", "m", "mm"] as MeasurementUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setDefaultUnit(u)}
                  className={`py-2 rounded-xl border text-xs font-bold ${
                    defaultUnit === u
                      ? "bg-indigo-900 text-white border-indigo-900"
                      : "bg-stone-50 text-stone-700 border-stone-200"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </section>

        {error && <p className="text-xs font-semibold text-rose-700 px-1">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-saffron-600 hover:bg-saffron-700 text-white text-sm font-bold shadow-md disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{busy ? "Creating..." : ui.createWorkshopCta}</span>
        </button>
      </form>
    </div>
  );
}
