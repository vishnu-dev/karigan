"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import type { OrderRecord, OrderStatus } from "@/shared/types";

const STATUSES: Array<"all" | OrderStatus> = [
  "all",
  "New",
  "Assigned",
  "In Progress",
  "Completed",
  "Delivered",
];

export function OrdersDrawer({
  workshopId,
  onClose,
}: {
  workshopId: string;
  onClose: () => void;
}) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [status, setStatus] = useState<"all" | OrderStatus>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const params = new URLSearchParams({ workshopId });
      if (status !== "all") params.set("status", status);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/orders?${params.toString()}`);
      const data = (await res.json()) as { orders?: OrderRecord[] };
      if (active) {
        setOrders(data.orders ?? []);
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [workshopId, status, search]);

  return (
    <div className="absolute inset-0 z-40 bg-black/40 flex flex-col justify-end">
      <div className="bg-[#faf7f2] rounded-t-3xl max-h-[88dvh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-200">
          <h3 className="font-bold text-base text-indigo-950">Workshop Orders</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-200 text-stone-600"
            aria-label="Close orders"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 space-y-2.5 border-b border-stone-200 bg-white">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, product, or code..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 transition-colors ${
                  status === s
                    ? "bg-indigo-900 text-white"
                    : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                }`}
              >
                {s === "all" ? "All" : s}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {loading ? (
            <p className="text-center text-xs text-stone-500 py-8">Loading orders...</p>
          ) : orders.length === 0 ? (
            <p className="text-center text-xs text-stone-500 py-8">No orders match this filter.</p>
          ) : (
            orders.map((o) => (
              <div
                key={o.id}
                className="rounded-2xl bg-white border border-stone-200 p-3 shadow-xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-indigo-900">{o.code}</span>
                      {o.priority === "high" && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                          Urgent
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-stone-900 capitalize mt-0.5">
                      {o.customer_name}&apos;s {o.product}
                      {o.quantity > 1 ? ` ×${o.quantity}` : ""}
                    </h4>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                    {o.status}
                  </span>
                </div>

                <div className="text-xs text-stone-600 flex flex-wrap gap-x-3 gap-y-0.5">
                  {o.materials && <span>Material: {o.materials}</span>}
                  {o.due_date && <span className="font-medium text-indigo-900">Due: {o.due_date}</span>}
                </div>

                {o.measurements.length > 0 && (
                  <div className="text-[11px] text-stone-500 bg-stone-50 rounded-lg px-2.5 py-1.5">
                    {o.measurements.map((m) => `${m.name}: ${m.value} ${m.unit ?? ""}`).join(" · ")}
                  </div>
                )}

                {o.tasks.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-stone-100">
                    {o.tasks.map((tk) => (
                      <div key={tk.id} className="flex items-center justify-between text-xs">
                        <span className="capitalize text-stone-700">
                          {tk.stage} → <strong className="text-stone-900">{tk.assignee_name}</strong>
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            tk.status === "Completed"
                              ? "bg-emerald-50 text-emerald-700"
                              : tk.status === "In Progress"
                                ? "bg-orange-50 text-orange-700"
                                : "bg-stone-100 text-stone-600"
                          }`}
                        >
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
