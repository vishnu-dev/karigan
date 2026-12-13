"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Edit3, MessageCircle, Plus, Search, Trash2, UserPlus, X } from "lucide-react";
import { buildApiHeaders, type DemoContextHeaders } from "@/client/api";
import type { WorkshopWithRoster } from "@/components/PersonaPicker";
import { getUi } from "@/shared/i18n/ui";
import { buildWhatsAppOrderUrl } from "@/shared/phone";
import type { Lang, Member, OrderRecord, OrderStatus, TaskStatus } from "@/shared/types";

const STATUSES: Array<"all" | OrderStatus> = [
  "all",
  "New",
  "Assigned",
  "In Progress",
  "Completed",
  "Delivered",
  "Cancelled",
];

const NEXT_TASK_STATUS: Record<TaskStatus, TaskStatus> = {
  Pending: "In Progress",
  "In Progress": "Completed",
  Completed: "Pending",
};

export function OrdersDrawer({
  workshop,
  member,
  demo,
  onClose,
}: {
  workshop: WorkshopWithRoster;
  member: Member;
  demo?: DemoContextHeaders | null;
  onClose: () => void;
}) {
  const ui = getUi(member.language as Lang);
  const isLeader = member.role === "leader";

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [status, setStatus] = useState<"all" | OrderStatus>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // New Order touch form state
  const [createOpen, setCreateOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [product, setProduct] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [materials, setMaterials] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<"normal" | "high">("normal");
  const [savingNew, setSavingNew] = useState(false);

  // Edit Order inline state
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editProduct, setEditProduct] = useState("");
  const [editQty, setEditQty] = useState(1);
  const [editMaterials, setEditMaterials] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editPriority, setEditPriority] = useState<"normal" | "high">("normal");
  const [editPhone, setEditPhone] = useState("");

  // Assign Task inline state
  const [assigningOrderId, setAssigningOrderId] = useState<string | null>(null);
  const [assignStage, setAssignStage] = useState("work");
  const [assignMemberId, setAssignMemberId] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status !== "all") params.set("status", status);
      if (debouncedSearch) params.set("search", debouncedSearch);
      const res = await fetch(`/api/orders?${params.toString()}`, {
        headers: buildApiHeaders(demo),
      });
      if (!res.ok) throw new Error("Failed to load orders");
      const data = (await res.json()) as { orders?: OrderRecord[] };
      setOrders(data.orders ?? []);
    } catch {
      setError("Could not load orders. Tap retry.");
    } finally {
      setLoading(false);
    }
  }, [status, debouncedSearch, demo]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !product.trim()) return;
    setSavingNew(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || null,
          product: product.trim(),
          quantity,
          materials: materials.trim() || null,
          dueDate: dueDate || null,
          priority,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not create order");
      } else {
        setCustomerName("");
        setCustomerPhone("");
        setProduct("");
        setQuantity(1);
        setMaterials("");
        setDueDate("");
        setPriority("normal");
        setCreateOpen(false);
        await loadOrders();
      }
    } catch {
      setError("Network error creating order.");
    } finally {
      setSavingNew(false);
    }
  };

  const handleSaveEdit = async (orderId: string) => {
    if (!editProduct.trim()) return;
    setBusyId(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: "PATCH",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          product: editProduct.trim(),
          quantity: editQty,
          materials: editMaterials.trim() || null,
          dueDate: editDueDate || null,
          priority: editPriority,
          customerPhone: editPhone.trim() || null,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Could not update order");
      } else {
        setEditingOrderId(null);
        await loadOrders();
      }
    } catch {
      setError("Network error updating order.");
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignTask = async (orderId: string) => {
    if (!assignStage.trim() || !assignMemberId) return;
    setBusyId(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: "PATCH",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          assignTask: {
            stage: assignStage.trim(),
            assigneeMemberId: assignMemberId,
          },
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Could not assign task");
      } else {
        setAssigningOrderId(null);
        await loadOrders();
      }
    } catch {
      setError("Network error assigning task.");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleTask = async (orderId: string, taskId: string, current: TaskStatus) => {
    setBusyId(taskId);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: "PATCH",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({ taskUpdate: { taskId, status: NEXT_TASK_STATUS[current] } }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Could not update task");
      } else {
        await loadOrders();
      }
    } catch {
      setError("Network error updating task.");
    } finally {
      setBusyId(null);
    }
  };

  const handleOrderStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setBusyId(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: "PATCH",
        headers: buildApiHeaders(demo, { "Content-Type": "application/json" }),
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Could not update order");
      } else {
        await loadOrders();
      }
    } catch {
      setError("Network error updating order.");
    } finally {
      setBusyId(null);
    }
  };

  const workers = workshop.members.filter((m) => m.is_active);

  return (
    <div className="absolute inset-0 z-40 bg-zinc-950/30 backdrop-blur-sm flex flex-col justify-end">
      <div className="glass-surface-strong rounded-t-3xl max-h-[90dvh] flex flex-col border-t border-zinc-900/[0.08] animate-sheet-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-900/[0.06]">
          <h3 className="font-editorial text-xl text-[#18181B]">{ui.orders}</h3>
          <div className="flex items-center gap-2">
            {isLeader && (
              <button
                type="button"
                onClick={() => setCreateOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#18181B] hover:bg-zinc-800 text-white text-xs font-semibold tactile-press"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{ui.newOrder}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-zinc-900/[0.04] hover:bg-zinc-900/[0.08] border border-zinc-900/[0.08] text-[#52525B] hover:text-[#18181B] flex items-center justify-center tactile-press"
              aria-label="Close orders"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {createOpen && isLeader && (
          <form onSubmit={handleCreateOrder} className="p-4 bg-zinc-900/[0.02] border-b border-zinc-900/[0.06] space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer name *"
                className="px-3 py-2 rounded-xl border border-zinc-900/[0.1] bg-white/80 text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-sky-500/60"
              />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone (for WhatsApp)"
                className="px-3 py-2 rounded-xl border border-zinc-900/[0.1] bg-white/80 text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-sky-500/60"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                placeholder="Item / Product *"
                className="col-span-2 px-3 py-2 rounded-xl border border-zinc-900/[0.1] bg-white/80 text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-sky-500/60"
              />
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                placeholder="Qty"
                className="px-3 py-2 rounded-xl border border-zinc-900/[0.1] bg-white/80 text-[#18181B] focus:outline-none focus:border-sky-500/60"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={materials}
                onChange={(e) => setMaterials(e.target.value)}
                placeholder="Materials"
                className="px-3 py-2 rounded-xl border border-zinc-900/[0.1] bg-white/80 text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-sky-500/60"
              />
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-zinc-900/[0.1] bg-white/80 text-[#18181B] focus:outline-none"
              />
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as "normal" | "high")}
                className="px-2.5 py-2 rounded-xl border border-zinc-900/[0.1] bg-white/80 text-[#18181B] focus:outline-none"
              >
                <option value="normal" className="bg-white">Normal</option>
                <option value="high" className="bg-white">Urgent</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-3.5 py-2 rounded-full glass-surface text-[#52525B] hover:text-[#18181B] font-medium tactile-press"
              >
                {ui.cancel}
              </button>
              <button
                type="submit"
                disabled={savingNew}
                className="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold tactile-press disabled:opacity-40"
              >
                {savingNew ? "Saving…" : ui.save}
              </button>
            </div>
          </form>
        )}

        <div className="px-6 py-3 space-y-3 border-b border-zinc-900/[0.06]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, product, or code…"
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-full border border-zinc-900/[0.08] bg-white/70 text-[#18181B] placeholder:text-[#71717A] focus:bg-white focus:outline-none focus:border-sky-500/50"
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 tactile-press border ${
                  status === s
                    ? "bg-[#18181B] text-white border-[#18181B]"
                    : "bg-white/60 text-[#52525B] border-zinc-900/[0.08] hover:text-[#18181B]"
                }`}
              >
                {s === "all" ? "All" : s}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 px-4 py-2.5 text-xs text-rose-800 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => void loadOrders()} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 space-y-3.5 no-scrollbar">
          {loading ? (
            <p className="text-center text-xs text-[#71717A] py-10">Loading orders…</p>
          ) : orders.length === 0 ? (
            <p className="text-center text-xs text-[#71717A] py-10">No orders match this filter.</p>
          ) : (
            orders.map((o) => {
              const waUrl = buildWhatsAppOrderUrl({
                phone: o.customer_phone,
                customerName: o.customer_name,
                product: o.product,
                orderCode: o.code,
                workshopName: workshop.name,
                status: o.status,
                dueDate: o.due_date,
                lang: member.language,
              });
              const isEditing = editingOrderId === o.id;
              const isAssigning = assigningOrderId === o.id;

              return (
                <div
                  key={o.id}
                  className="rounded-2xl glass-surface p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-sky-700">{o.code}</span>
                        {o.priority === "high" && (
                          <span className="text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-700 border border-rose-500/25">
                            Urgent
                          </span>
                        )}
                      </div>
                      <h4 className="font-semibold text-sm text-[#18181B] capitalize mt-1">
                        {o.customer_name}&apos;s {o.product}
                        {o.quantity > 1 ? ` ×${o.quantity}` : ""}
                      </h4>
                    </div>
                    <span className="text-[10px] font-medium uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-zinc-900/[0.04] text-[#3F3F46] border border-zinc-900/[0.08]">
                      {o.status}
                    </span>
                  </div>

                  <div className="text-xs text-[#52525B] flex flex-wrap gap-x-3 gap-y-0.5">
                    {o.materials && <span>Material: {o.materials}</span>}
                    {o.due_date && <span className="font-medium text-sky-700">Due: {o.due_date}</span>}
                  </div>

                  {o.measurements.length > 0 && (
                    <div className="text-[11px] text-[#52525B] bg-zinc-900/[0.02] border border-zinc-900/[0.06] rounded-xl px-3 py-2">
                      {o.measurements.map((m) => `${m.name}: ${m.value} ${m.unit ?? ""}`).join(" · ")}
                    </div>
                  )}

                  {isEditing && isLeader && (
                    <div className="rounded-xl bg-zinc-900/[0.02] border border-zinc-900/[0.08] p-3 space-y-2.5 text-xs">
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={editProduct}
                          onChange={(e) => setEditProduct(e.target.value)}
                          placeholder="Product"
                          className="col-span-2 px-2.5 py-1.5 rounded-lg border border-zinc-900/[0.1] bg-white/80 text-[#18181B]"
                        />
                        <input
                          type="number"
                          min={1}
                          value={editQty}
                          onChange={(e) => setEditQty(Math.max(1, Number(e.target.value) || 1))}
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-900/[0.1] bg-white/80 text-[#18181B]"
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={editMaterials}
                          onChange={(e) => setEditMaterials(e.target.value)}
                          placeholder="Materials"
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-900/[0.1] bg-white/80 text-[#18181B]"
                        />
                        <input
                          type="date"
                          value={editDueDate}
                          onChange={(e) => setEditDueDate(e.target.value)}
                          className="px-2 py-1.5 rounded-lg border border-zinc-900/[0.1] bg-white/80 text-[#18181B]"
                        />
                        <select
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as "normal" | "high")}
                          className="px-2 py-1.5 rounded-lg border border-zinc-900/[0.1] bg-white/80 text-[#18181B]"
                        >
                          <option value="normal" className="bg-white">Normal</option>
                          <option value="high" className="bg-white">Urgent</option>
                        </select>
                      </div>
                      <input
                        type="tel"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="Customer phone (for WhatsApp)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-900/[0.1] bg-white/80 text-[#18181B]"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingOrderId(null)}
                          className="px-3 py-1.5 rounded-full glass-surface text-[#52525B] font-medium"
                        >
                          {ui.cancel}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => void handleSaveEdit(o.id)}
                          className="px-3.5 py-1.5 rounded-full bg-emerald-600 text-white font-semibold"
                        >
                          {ui.save}
                        </button>
                      </div>
                    </div>
                  )}

                  {isAssigning && isLeader && (
                    <div className="rounded-xl bg-sky-500/[0.06] border border-sky-500/20 p-3 space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={assignStage}
                          onChange={(e) => setAssignStage(e.target.value)}
                          placeholder="Stage (e.g. cutting)"
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-900/[0.1] bg-white/80 text-[#18181B]"
                        />
                        <select
                          value={assignMemberId}
                          onChange={(e) => setAssignMemberId(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-900/[0.1] bg-white/80 text-[#18181B]"
                        >
                          <option value="" className="bg-white">Select worker…</option>
                          {workers.map((w) => (
                            <option key={w.id} value={w.id} className="bg-white">
                              {w.name} ({w.role})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setAssigningOrderId(null)}
                          className="px-3 py-1.5 rounded-full glass-surface text-[#52525B] font-medium"
                        >
                          {ui.cancel}
                        </button>
                        <button
                          type="button"
                          disabled={!assignMemberId || busyId === o.id}
                          onClick={() => void handleAssignTask(o.id)}
                          className="px-3.5 py-1.5 rounded-full bg-[#18181B] text-white font-semibold disabled:opacity-40"
                        >
                          {ui.assignWorker}
                        </button>
                      </div>
                    </div>
                  )}

                  {o.tasks.length > 0 && (
                    <div className="space-y-1.5 pt-2.5 border-t border-zinc-900/[0.06]">
                      {o.tasks.map((tk) => {
                        const canToggle =
                          o.status !== "Delivered" &&
                          o.status !== "Cancelled" &&
                          (isLeader ||
                            tk.assignee_member_id === member.id ||
                            (member.team_id !== null && tk.assignee_team_id === member.team_id));
                        return (
                          <div key={tk.id} className="flex items-center justify-between text-xs gap-2">
                            <span className="capitalize text-[#52525B] truncate">
                              {tk.stage} → <strong className="text-[#18181B] font-medium">{tk.assignee_name}</strong>
                            </span>
                            <button
                              type="button"
                              disabled={!canToggle || busyId === tk.id}
                              onClick={() => void handleToggleTask(o.id, tk.id, tk.status)}
                              title={canToggle ? "Tap to cycle status" : undefined}
                              className={`text-[10px] font-medium px-2.5 py-0.5 rounded-full border shrink-0 transition-colors ${
                                tk.status === "Completed"
                                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/25"
                                  : tk.status === "In Progress"
                                    ? "bg-amber-500/10 text-amber-800 border-amber-500/25"
                                    : "bg-zinc-900/[0.04] text-[#52525B] border-zinc-900/[0.08]"
                              } ${canToggle ? "cursor-pointer hover:bg-zinc-900/[0.08]" : "opacity-60 cursor-default"}`}
                            >
                              {tk.status}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick action bar */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-zinc-900/[0.06]">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600/10 hover:bg-emerald-600/15 border border-emerald-600/25 text-emerald-800 text-[11px] font-medium tactile-press"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{ui.notifyWhatsApp}</span>
                      </a>
                    )}
                    {isLeader && o.status !== "Delivered" && o.status !== "Cancelled" && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAssigningOrderId(isAssigning ? null : o.id);
                            setAssignStage(o.tasks[0]?.stage ?? "work");
                            setAssignMemberId("");
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full glass-surface hover:bg-white text-[#18181B] text-[11px] font-medium tactile-press"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Assign</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOrderId(isEditing ? null : o.id);
                            setEditProduct(o.product);
                            setEditQty(o.quantity);
                            setEditMaterials(o.materials ?? "");
                            setEditDueDate(o.due_date ?? "");
                            setEditPriority(o.priority);
                            setEditPhone(o.customer_phone ?? "");
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full glass-surface hover:bg-white text-[#18181B] text-[11px] font-medium tactile-press"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{ui.edit}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => void handleOrderStatus(o.id, "Delivered")}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-sky-500/10 hover:bg-sky-500/15 border border-sky-500/25 text-sky-700 text-[11px] font-medium tactile-press disabled:opacity-40"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{ui.deliver}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => void handleOrderStatus(o.id, "Cancelled")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/25 text-rose-700 text-[11px] font-medium ml-auto tactile-press disabled:opacity-40"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{ui.cancel}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
