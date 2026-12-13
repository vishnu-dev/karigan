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
    <div className="absolute inset-0 z-40 bg-black/40 flex flex-col justify-end">
      <div className="bg-[#faf7f2] rounded-t-3xl max-h-[88dvh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-200">
          <h3 className="font-bold text-base text-indigo-950">{ui.customers}</h3>
          <div className="flex items-center gap-2">
            {isLeader && (
              <button
                type="button"
                onClick={() => setAddOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-saffron-600 hover:bg-saffron-700 text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Customer</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full hover:bg-stone-200 text-stone-600"
              aria-label="Close customers drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {addOpen && isLeader && (
          <form onSubmit={handleAdd} className="p-3 bg-amber-50/70 border-b border-amber-200 space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer name *"
                className="px-2.5 py-2 rounded-xl border border-stone-300 bg-white"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile (10 digits)"
                className="px-2.5 py-2 rounded-xl border border-stone-300 bg-white"
              />
            </div>
            <div className="flex justify-end gap-2">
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
          </form>
        )}

        <div className="p-3 border-b border-stone-200 bg-white">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customers by name or phone..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {error && (
          <div className="mx-3 mt-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => void loadCustomers()} className="font-bold underline">
              Retry
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {loading ? (
            <p className="text-center text-xs text-stone-500 py-8">Loading customers...</p>
          ) : filtered.length === 0 ? (
            <p className="text-center text-xs text-stone-500 py-8">No customers found.</p>
          ) : (
            filtered.map((c) => {
              const waNum = formatWhatsAppNumber(c.phone);
              const isEditing = editingId === c.id;
              return (
                <div key={c.id} className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
                  {isEditing ? (
                    <div className="space-y-2 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="px-2.5 py-1.5 rounded-xl border border-stone-300"
                        />
                        <input
                          type="tel"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="10-digit mobile"
                          className="px-2.5 py-1.5 rounded-xl border border-stone-300"
                        />
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1 rounded-lg bg-stone-100 text-stone-700 font-semibold"
                        >
                          {ui.cancel}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveEdit(c.id)}
                          className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                        >
                          {ui.save}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-900 flex items-center justify-center shrink-0">
                          <UserCheck className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-stone-900 truncate">{c.name}</div>
                          <div className="text-[11px] text-stone-500 flex items-center gap-1">
                            <Phone className="w-3 h-3" />
                            <span>{c.phone ?? "No phone saved"}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {waNum && (
                          <a
                            href={`https://wa.me/${waNum}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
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
                            className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700"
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
