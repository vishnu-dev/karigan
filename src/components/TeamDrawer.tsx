"use client";

import { useEffect, useState } from "react";
import { Crown, User, X } from "lucide-react";
import type { Member, TaskRecord, Team } from "@/shared/types";

interface MemberWithStats extends Member {
  counts: { pending: number; inProgress: number; completed: number };
  tasks: TaskRecord[];
}

export function TeamDrawer({
  workshopId,
  onClose,
}: {
  workshopId: string;
  onClose: () => void;
}) {
  const [members, setMembers] = useState<MemberWithStats[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const res = await fetch(`/api/members?workshopId=${encodeURIComponent(workshopId)}`);
      const data = (await res.json()) as { members?: MemberWithStats[]; teams?: Team[] };
      if (active) {
        setMembers(data.members ?? []);
        setTeams(data.teams ?? []);
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [workshopId]);

  return (
    <div className="absolute inset-0 z-40 bg-black/40 flex flex-col justify-end">
      <div className="bg-[#faf7f2] rounded-t-3xl max-h-[85dvh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-200">
          <h3 className="font-bold text-base text-indigo-950">Team &amp; Assignments</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-200 text-stone-600"
            aria-label="Close team drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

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
            members.map((m) => (
              <div
                key={m.id}
                className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center ${
                        m.role === "leader"
                          ? "bg-saffron-600 text-white"
                          : "bg-indigo-100 text-indigo-900"
                      }`}
                    >
                      {m.role === "leader" ? <Crown className="w-4 h-4" /> : <User className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-stone-900">{m.name}</div>
                      <div className="text-[11px] text-stone-500 capitalize">{m.role}</div>
                    </div>
                  </div>
                  <div className="flex gap-1.5 text-[11px] font-semibold">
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
            ))
          )}
        </div>
      </div>
    </div>
  );
}
