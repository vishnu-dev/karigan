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
    <div className="absolute inset-0 z-40 bg-black/65 backdrop-blur-sm flex flex-col justify-end">
      <div className="glass-surface-strong rounded-t-3xl max-h-[88dvh] flex flex-col border-t border-white/[0.1] animate-sheet-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <h3 className="font-editorial text-xl text-[#F4F4F5]">{ui.team}</h3>
          <div className="flex items-center gap-2">
            {isLeader && (
              <button
                type="button"
                onClick={() => setAddOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/35 text-sky-200 text-xs font-semibold tactile-press"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{ui.addWorker}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center tactile-press"
              aria-label="Close team drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {addOpen && isLeader && (
          <form onSubmit={handleAddWorker} className="p-4 bg-white/[0.03] border-b border-white/[0.06] space-y-3 text-xs">
            <p className="text-[11px] text-[#A1A1AA]">
              Add your worker&apos;s phone number. When they sign in with OTP, they join <strong className="text-[#F4F4F5]">{workshop.name}</strong> automatically.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Worker name *"
                className="px-3 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-sky-400/50"
              />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile *"
                className="px-3 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-sky-400/50"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Lang)}
                className="px-3 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#F4F4F5] focus:outline-none"
              >
                {(Object.keys(LANG_LABELS) as Lang[]).map((code) => (
                  <option key={code} value={code} className="bg-[#121216] text-[#F4F4F5]">
                    {LANG_LABELS[code].native} ({LANG_LABELS[code].name})
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-3.5 py-2 rounded-full glass-surface text-[#A1A1AA] hover:text-[#F4F4F5] font-medium tactile-press"
                >
                  {ui.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-full bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-400/35 text-emerald-200 font-semibold tactile-press disabled:opacity-40"
                >
                  {saving ? "Saving…" : ui.save}
                </button>
              </div>
            </div>
          </form>
        )}

        {error && (
          <div className="mx-6 mt-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => void loadTeam()} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 space-y-3 no-scrollbar">
          {teams.length > 0 && (
            <div className="rounded-2xl glass-surface p-3.5 text-xs text-[#A1A1AA]">
              <span className="font-semibold text-[#F4F4F5]">Teams: </span>
              {teams.map((t) => t.name).join(", ")}
            </div>
          )}

          {loading ? (
            <p className="text-center text-xs text-[#71717A] py-10">Loading team…</p>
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
                  className="rounded-2xl glass-surface p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          m.role === "leader"
                            ? "bg-amber-400/15 text-amber-300 border border-amber-400/30"
                            : "bg-white/[0.06] text-[#E4E4E7] border border-white/[0.1]"
                        }`}
                      >
                        {m.role === "leader" ? <Crown className="w-4 h-4" /> : <User className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[#F4F4F5] truncate">{m.name}</div>
                        <div className="text-[11px] text-[#A1A1AA] truncate">
                          <span className="capitalize">{m.role}</span>
                          {m.phone ? ` · ${m.phone}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-1.5 text-[10px] font-medium shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-amber-400/10 text-amber-300 border border-amber-400/20">
                        {m.counts.pending} pend
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-sky-400/10 text-sky-300 border border-sky-400/20">
                        {m.counts.inProgress} active
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-400/10 text-emerald-300 border border-emerald-400/20">
                        {m.counts.completed} done
                      </span>
                    </div>
                  </div>

                  {isLeader && m.id !== member.id && (
                    <div className="flex items-center gap-2 pt-2.5 border-t border-white/[0.06]">
                      {inviteUrl && (
                        <a
                          href={inviteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-400/15 hover:bg-emerald-400/25 border border-emerald-400/30 text-emerald-200 text-[11px] font-medium tactile-press"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{ui.inviteWhatsApp}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeactivate(m.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-[11px] font-medium ml-auto tactile-press"
                      >
                        <UserMinus className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  )}

                  {m.tasks.length > 0 && (
                    <div className="space-y-1.5 pt-2.5 border-t border-white/[0.06]">
                      {m.tasks.map((tk) => (
                        <div key={tk.id} className="flex items-center justify-between text-xs text-[#A1A1AA]">
                          <span className="truncate">
                            {tk.order_code} · <span className="capitalize text-[#F4F4F5]">{tk.stage}</span> ({tk.customer_name})
                          </span>
                          <span className="text-[10px] font-medium text-[#71717A] shrink-0 ml-2">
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
