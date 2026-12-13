"use client";

import { useCallback, useEffect, useState } from "react";
import { Edit3, MessageCircle, Phone, Plus, Search, UserCheck, X } from "lucide-react";
import { buildApiHeaders, type DemoContextHeaders } from "@/client/api";
import { getUi } from "@/shared/i18n/ui";
import { formatWhatsAppNumber } from "@/shared/phone";
import type { Customer, Member } from "@/shared/types";

export function CustomersDrawer({
  member,
  demo,
  onClose,
}: {
  member: Member;
  demo?: DemoContextHeaders | null;
  onClose: () => void;
}) {
  const ui = getUi(member.language);
  const isLeader = member.role === "leader";

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/customers", { headers: buildApiHeaders(demo) });
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as { customers?: Customer[] };
      setCustomers(data.customers ?? []);
    } catch {
      setError("Could not load customers.");
    } finally {
      setLoading(false);
    }
  }, [demo]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({ name: name.trim(), phone: phone.trim() || null }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not add customer");
      } else {
        setName("");
        setPhone("");
        setAddOpen(false);
        await loadCustomers();
      }
    } catch {
      setError("Network error.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (customerId: string) => {
    if (!editName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}`, {
        method: "PATCH",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({ name: editName.trim(), phone: editPhone.trim() || null }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not update customer");
      } else {
        setEditingId(null);
        await loadCustomers();
      }
    } catch {
      setError("Network error.");
    } finally {
      setSaving(false);
    }
  };

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || (c.phone ?? "").includes(q);
  });

  return (
    <div className="absolute inset-0 z-40 bg-black/65 backdrop-blur-sm flex flex-col justify-end">
      <div className="glass-surface-strong rounded-t-3xl max-h-[88dvh] flex flex-col border-t border-white/[0.1] animate-sheet-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <h3 className="font-editorial text-xl text-[#F4F4F5]">{ui.customers}</h3>
          <div className="flex items-center gap-2">
            {isLeader && (
              <button
                type="button"
                onClick={() => setAddOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/35 text-sky-200 text-xs font-semibold tactile-press"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Customer</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center tactile-press"
              aria-label="Close customers drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {addOpen && isLeader && (
          <form onSubmit={handleAdd} className="p-4 bg-white/[0.03] border-b border-white/[0.06] space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer name *"
                className="px-3 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-sky-400/50"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile (10 digits)"
                className="px-3 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-sky-400/50"
              />
            </div>
            <div className="flex justify-end gap-2">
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
          </form>
        )}

        <div className="px-6 py-3 border-b border-white/[0.06]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customers by name or phone…"
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-full border border-white/[0.08] bg-white/[0.04] text-[#F4F4F5] placeholder:text-[#71717A] focus:bg-white/[0.06] focus:outline-none focus:border-sky-400/40"
            />
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => void loadCustomers()} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 space-y-3 no-scrollbar">
          {loading ? (
            <p className="text-center text-xs text-[#71717A] py-10">Loading customers…</p>
          ) : filtered.length === 0 ? (
            <p className="text-center text-xs text-[#71717A] py-10">No customers found.</p>
          ) : (
            filtered.map((c) => {
              const waNum = formatWhatsAppNumber(c.phone);
              const isEditing = editingId === c.id;
              return (
                <div key={c.id} className="rounded-2xl glass-surface p-4 space-y-2.5">
                  {isEditing ? (
                    <div className="space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="px-3 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#F4F4F5] focus:outline-none"
                        />
                        <input
                          type="tel"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="10-digit mobile"
                          className="px-3 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3.5 py-1.5 rounded-full glass-surface text-[#A1A1AA] hover:text-[#F4F4F5] font-medium"
                        >
                          {ui.cancel}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveEdit(c.id)}
                          className="px-4 py-1.5 rounded-full bg-emerald-400/20 border border-emerald-400/35 text-emerald-200 font-semibold"
                        >
                          {ui.save}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-white/[0.06] border border-white/[0.1] text-[#E4E4E7] flex items-center justify-center shrink-0">
                          <UserCheck className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[#F4F4F5] truncate">{c.name}</div>
                          <div className="text-[11px] text-[#A1A1AA] flex items-center gap-1.5 mt-0.5">
                            <Phone className="w-3 h-3" />
                            <span>{c.phone ?? "No phone saved"}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {waNum && (
                          <a
                            href={`https://wa.me/${waNum}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-9 h-9 rounded-full bg-emerald-400/15 hover:bg-emerald-400/25 border border-emerald-400/30 text-emerald-300 flex items-center justify-center tactile-press"
                            title="Message on WhatsApp"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        {isLeader && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(c.id);
                              setEditName(c.name);
                              setEditPhone(c.phone ?? "");
                            }}
                            className="w-9 h-9 rounded-full glass-surface hover:bg-white/[0.1] text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center tactile-press"
                            title={ui.edit}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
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
