"use client";

import { useCallback, useEffect, useState } from "react";
import { Crown, MessageCircle, Plus, User, UserMinus, X } from "lucide-react";
import { buildApiHeaders, type DemoContextHeaders } from "@/client/api";
import { getUi } from "@/shared/i18n/ui";
import { buildWhatsAppWorkerInviteUrl } from "@/shared/phone";
import { LANG_LABELS, type Lang, type Member, type TaskRecord, type Team, type Workshop } from "@/shared/types";

interface MemberWithStats extends Member {
  counts: { pending: number; inProgress: number; completed: number };
  tasks: TaskRecord[];
}

export function TeamDrawer({
  workshop,
  member,
  demo,
  onClose,
}: {
  workshop: Workshop;
  member: Member;
  demo?: DemoContextHeaders | null;
  onClose: () => void;
}) {
  const ui = getUi(member.language);
  const isLeader = member.role === "leader";

  const [members, setMembers] = useState<MemberWithStats[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [language, setLanguage] = useState<Lang>(workshop.default_language);
  const [saving, setSaving] = useState(false);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/members", { headers: buildApiHeaders(demo) });
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as { members?: MemberWithStats[]; teams?: Team[] };
      setMembers(data.members ?? []);
      setTeams(data.teams ?? []);
    } catch {
      setError("Could not load team. Tap retry.");
    } finally {
      setLoading(false);
    }
  }, [demo]);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  const handleAddWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/members", {
        method: "POST",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          role: "worker",
          language,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not add worker");
      } else {
        setName("");
        setPhone("");
        setAddOpen(false);
        await loadTeam();
      }
    } catch {
      setError("Network error adding worker.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (targetId: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/members/${encodeURIComponent(targetId)}`, {
        method: "PATCH",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({ is_active: false }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Could not remove worker");
      } else {
        await loadTeam();
      }
    } catch {
      setError("Network error.");
    }
  };

  const appUrl = typeof window !== "undefined" ? window.location.origin : "https://karigan.app";

  return (
    <div className="absolute inset-0 z-40 bg-black/40 flex flex-col justify-end">
      <div className="bg-[#faf7f2] rounded-t-3xl max-h-[88dvh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-200">
          <h3 className="font-bold text-base text-indigo-950">{ui.team}</h3>
          <div className="flex items-center gap-2">
            {isLeader && (
              <button
                type="button"
                onClick={() => setAddOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-saffron-600 hover:bg-saffron-700 text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{ui.addWorker}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full hover:bg-stone-200 text-stone-600"
              aria-label="Close team drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {addOpen && isLeader && (
          <form onSubmit={handleAddWorker} className="p-3 bg-amber-50/70 border-b border-amber-200 space-y-2 text-xs">
            <p className="text-[11px] text-amber-900">
              Add your worker&apos;s phone number. When they sign in with OTP, they join <strong>{workshop.name}</strong> automatically.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Worker name *"
                className="px-2.5 py-2 rounded-xl border border-stone-300 bg-white"
              />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile *"
                className="px-2.5 py-2 rounded-xl border border-stone-300 bg-white"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Lang)}
                className="px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white"
              >
                {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
                  <option key={code} value={code}>
                    {LANG_LABELS[code].native} ({LANG_LABELS[code].name})
                  </option>
                ))}
              </select>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-stone-300 text-stone-700 font-semibold"
                >
                  {ui.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-bold disabled:opacity-50"
                >
                  {saving ? "Saving..." : ui.save}
                </button>
              </div>
            </div>
          </form>
        )}

        {error && (
          <div className="mx-3 mt-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => void loadTeam()} className="font-bold underline">
              Retry
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {teams.length > 0 && (
            <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-2.5 text-xs text-indigo-900">
              <span className="font-bold">Teams: </span>
              {teams.map((t) => t.name).join(", ")}
            </div>
          )}

          {loading ? (
            <p className="text-center text-xs text-stone-500 py-8">Loading team...</p>
          ) : (
            members.map((m) => {
              const inviteUrl = buildWhatsAppWorkerInviteUrl({
                phone: m.phone,
                workerName: m.name,
                workshopName: workshop.name,
                appUrl,
              });
              return (
                <div
                  key={m.id}
                  className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          m.role === "leader"
                            ? "bg-saffron-600 text-white"
                            : "bg-indigo-100 text-indigo-900"
                        }`}
                      >
                        {m.role === "leader" ? <Crown className="w-4 h-4" /> : <User className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-stone-900 truncate">{m.name}</div>
                        <div className="text-[11px] text-stone-500 truncate">
                          <span className="capitalize">{m.role}</span>
                          {m.phone ? ` · ${m.phone}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-1 text-[10px] font-semibold shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">
                        {m.counts.pending} pend
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-800">
                        {m.counts.inProgress} active
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800">
                        {m.counts.completed} done
                      </span>
                    </div>
                  </div>

                  {isLeader && m.id !== member.id && (
                    <div className="flex items-center gap-2 pt-1.5 border-t border-stone-100">
                      {inviteUrl && (
                        <a
                          href={inviteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{ui.inviteWhatsApp}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeactivate(m.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold ml-auto"
                      >
                        <UserMinus className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  )}

                  {m.tasks.length > 0 && (
                    <div className="space-y-1 pt-1.5 border-t border-stone-100">
                      {m.tasks.map((tk) => (
                        <div key={tk.id} className="flex items-center justify-between text-xs text-stone-700">
                          <span className="truncate">
                            {tk.order_code} · <span className="capitalize">{tk.stage}</span> ({tk.customer_name})
                          </span>
                          <span className="text-[10px] font-semibold text-stone-500 shrink-0 ml-2">
                            {tk.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
