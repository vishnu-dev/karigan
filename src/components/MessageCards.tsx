"use client";

import { Check, Edit3, MessageCircle, Volume2, X } from "lucide-react";
import { buildWhatsAppOrderUrl } from "@/shared/phone";
import type {
  ChatMessage,
  ClarifyCardData,
  JobCardData,
  SummaryCardData,
  TaskListCardData,
} from "@/shared/types";

function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    New: "bg-slate-100 text-slate-700 border-slate-200",
    Assigned: "bg-indigo-50 text-indigo-800 border-indigo-200",
    Pending: "bg-amber-50 text-amber-800 border-amber-200",
    "In Progress": "bg-orange-100 text-orange-800 border-orange-300",
    Completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
    Delivered: "bg-teal-100 text-teal-900 border-teal-300",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-full border ${styles[status] ?? styles.New}`}
    >
      {status}
    </span>
  );
}

export function UserBubble({
  message,
  onEditResend,
}: {
  message: ChatMessage;
  onEditResend: (text: string) => void;
}) {
  const confPct =
    message.confidence !== null ? Math.round(message.confidence * 100) : null;
  const confColor =
    confPct === null
      ? "bg-white/25"
      : confPct >= 80
        ? "bg-emerald-300"
        : confPct >= 55
          ? "bg-amber-300"
          : "bg-rose-300";

  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-indigo-900 text-white px-3.5 py-2.5 shadow-sm">
        <p className="text-[15px] leading-snug break-words">{message.text}</p>
        <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-indigo-200">
          <div className="flex items-center gap-1.5">
            <span className="uppercase tracking-wide opacity-80">
              {message.stt_engine ?? "text"}
            </span>
            {confPct !== null && (
              <span className="inline-flex items-center gap-1">
                <span className={`w-1.5 h-1.5 rounded-full ${confColor}`} />
                {confPct}%
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onEditResend(message.text)}
            className="inline-flex items-center gap-1 hover:text-white transition-colors"
            title="Edit and resend"
          >
            <Edit3 className="w-3 h-3" />
            <span>Edit</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function JobCard({
  card,
  isLatestDraft,
  busy = false,
  workshopName = "Karigan Workshop",
  lang = "en",
  onQuickSend,
  onEditDraft,
}: {
  card: JobCardData;
  isLatestDraft: boolean;
  busy?: boolean;
  workshopName?: string;
  lang?: import("@/shared/types").Lang;
  onQuickSend: (text: string) => void;
  onEditDraft: () => void;
}) {
  const isDraft = card.mode === "draft";
  const waUrl =
    !isDraft && card.customerPhone && card.orderCode
      ? buildWhatsAppOrderUrl({
          phone: card.customerPhone,
          customerName: card.customerName,
          product: card.product,
          orderCode: card.orderCode,
          workshopName,
          status: card.status,
          dueDate: card.dueDate,
          lang,
        })
      : null;

  return (
    <div
      className={`mt-2 rounded-xl border p-3 ${
        isDraft
          ? "bg-amber-50/90 border-amber-300"
          : "bg-white border-emerald-300"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                isDraft
                  ? "bg-amber-200 text-amber-900"
                  : "bg-emerald-100 text-emerald-900"
              }`}
            >
              {isDraft ? "Draft · Confirm to Save" : `Saved · ${card.orderCode ?? ""}`}
            </span>
            <StatusPill status={card.status} />
          </div>
          <h4 className="mt-1.5 text-[15px] font-bold text-stone-900 capitalize">
            {card.customerName}&apos;s {card.product}
            {card.quantity > 1 ? ` ×${card.quantity}` : ""}
          </h4>
          {card.materials && (
            <p className="text-xs text-stone-600">Material: {card.materials}</p>
          )}
          {card.dueDate && (
            <p className="text-xs font-medium text-indigo-900 mt-0.5">
              Due: {card.dueDate}
            </p>
          )}
        </div>
      </div>

      {card.measurements.length > 0 && (
        <div className="mt-2.5 rounded-lg bg-white/80 border border-stone-200 overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-stone-100 text-stone-600 text-left">
                <th className="px-2.5 py-1 font-semibold">Measurement</th>
                <th className="px-2.5 py-1 font-semibold text-right">Value</th>
              </tr>
            </thead>
            <tbody>
              {card.measurements.map((m, idx) => (
                <tr key={idx} className="border-t border-stone-100">
                  <td className="px-2.5 py-1 capitalize text-stone-800">{m.name}</td>
                  <td className="px-2.5 py-1 text-right font-semibold text-stone-900">
                    {m.value} {m.unit ?? ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {card.assignments.length > 0 && (
        <div className="mt-2.5 space-y-1">
          {card.assignments.map((a, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between text-xs bg-white/80 rounded-lg px-2.5 py-1.5 border border-stone-200"
            >
              <div>
                <span className="font-semibold capitalize text-stone-800">{a.stage}</span>
                <span className="text-stone-500"> → </span>
                <span className="font-medium text-indigo-900">{a.assigneeName}</span>
              </div>
              {a.status && <StatusPill status={a.status} />}
            </div>
          ))}
        </div>
      )}

      {isDraft && isLatestDraft && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onQuickSend("yes")}
            className="min-h-[42px] flex items-center justify-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            Save
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onEditDraft}
            className="min-h-[42px] flex items-center justify-center gap-1 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold border border-amber-300 transition-colors disabled:opacity-50"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onQuickSend("cancel")}
            className="min-h-[42px] flex items-center justify-center gap-1 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold border border-stone-300 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
            Cancel
          </button>
        </div>
      )}

      {waUrl && (
        <div className="mt-2.5 pt-2 border-t border-emerald-100">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Notify Customer on WhatsApp</span>
          </a>
        </div>
      )}
    </div>
  );
}

export function TaskListCard({ card }: { card: TaskListCardData }) {
  return (
    <div className="mt-2 rounded-xl border border-stone-200 bg-white p-3 space-y-2">
      <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
        {card.title}
      </h4>
      {card.tasks.map((tk) => (
        <div
          key={tk.id}
          className="rounded-lg bg-stone-50 border border-stone-200 p-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-stone-900">
              {tk.orderCode} · {tk.customerName}&apos;s {tk.product}
            </span>
            <StatusPill status={tk.status} />
          </div>
          <div className="mt-1 flex items-center justify-between text-stone-600">
            <span className="capitalize">
              {tk.stage} ({tk.assigneeName})
            </span>
            {tk.dueDate && <span className="font-medium text-indigo-900">Due {tk.dueDate}</span>}
          </div>
          {tk.measurements.length > 0 && (
            <div className="mt-1 text-[11px] text-stone-500">
              {tk.measurements.map((m) => `${m.name}: ${m.value}${m.unit ? ` ${m.unit}` : ""}`).join(" · ")}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function SummaryCard({ card }: { card: SummaryCardData }) {
  const maxTasks = Math.max(
    1,
    ...card.workerBreakdown.map((w) => w.pending + w.inProgress + w.completed),
  );

  return (
    <div className="mt-2 rounded-xl border border-indigo-200 bg-white p-3 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
          {card.period === "week" ? "Weekly Workshop Summary" : "Today's Summary"}
        </h4>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-indigo-50 p-2.5 border border-indigo-100">
          <div className="text-xl font-extrabold text-indigo-950">{card.activeOrders}</div>
          <div className="text-[11px] font-medium text-indigo-700">Active Orders</div>
        </div>
        <div className="rounded-lg bg-amber-50 p-2.5 border border-amber-100">
          <div className="text-xl font-extrabold text-amber-900">{card.pendingTasks}</div>
          <div className="text-[11px] font-medium text-amber-800">Open Tasks</div>
        </div>
        <div className="rounded-lg bg-rose-50 p-2.5 border border-rose-100">
          <div className="text-xl font-extrabold text-rose-800">{card.overdueOrders}</div>
          <div className="text-[11px] font-medium text-rose-700">Overdue</div>
        </div>
        <div className="rounded-lg bg-emerald-50 p-2.5 border border-emerald-100">
          <div className="text-xl font-extrabold text-emerald-900">{card.upcomingDeliveries}</div>
          <div className="text-[11px] font-medium text-emerald-700">Upcoming Deliveries</div>
        </div>
      </div>

      {card.workerBreakdown.length > 0 && (
        <div className="space-y-2 pt-1 border-t border-stone-100">
          <div className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
            Team Workload
          </div>
          {card.workerBreakdown.map((w) => {
            const total = w.pending + w.inProgress + w.completed;
            const pct = Math.round((total / maxTasks) * 100);
            return (
              <div key={w.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-stone-800">{w.name}</span>
                  <span className="text-stone-500">
                    {w.completed} done · {w.inProgress} active · {w.pending} pending
                  </span>
                </div>
                <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-700 to-saffron-500 rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ClarifyCard({
  card,
  onSelectOption,
}: {
  card: ClarifyCardData;
  onSelectOption: (utterance: string) => void;
}) {
  if (card.options.length === 0) return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-2">
      {card.options.map((opt, idx) => (
        <button
          key={idx}
          type="button"
          onClick={() => onSelectOption(opt.utterance)}
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-saffron-50 hover:bg-saffron-100 border border-saffron-500/40 text-left transition-colors"
        >
          <div className="text-xs font-bold text-saffron-700">{opt.label}</div>
          {opt.sublabel && <div className="text-[10px] text-stone-500">{opt.sublabel}</div>}
        </button>
      ))}
    </div>
  );
}

export function AssistantBubble({
  message,
  isLatest,
  busy = false,
  workshopName,
  onReplay,
  onQuickSend,
  onEditDraft,
}: {
  message: ChatMessage;
  isLatest: boolean;
  busy?: boolean;
  workshopName?: string;
  onReplay: (text: string, lang: ChatMessage["language"]) => void;
  onQuickSend: (text: string) => void;
  onEditDraft: () => void;
}) {
  return (
    <div className="flex justify-start">
      <div className="max-w-[92%] rounded-2xl rounded-bl-sm bg-white border border-stone-200 px-3.5 py-2.5 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[15px] leading-snug text-stone-900 break-words">
            {message.text}
          </p>
          <button
            type="button"
            onClick={() => onReplay(message.text, message.language)}
            className="shrink-0 p-1.5 rounded-full text-indigo-800 hover:bg-indigo-50 transition-colors"
            title="Replay audio"
            aria-label="Replay audio"
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>

        {message.card?.type === "job_card" && (
          <JobCard
            card={message.card}
            isLatestDraft={isLatest}
            busy={busy}
            workshopName={workshopName}
            lang={message.language}
            onQuickSend={onQuickSend}
            onEditDraft={onEditDraft}
          />
        )}
        {message.card?.type === "task_list" && <TaskListCard card={message.card} />}
        {message.card?.type === "summary" && <SummaryCard card={message.card} />}
        {message.card?.type === "clarify" && (
          <ClarifyCard card={message.card} onSelectOption={onQuickSend} />
        )}
      </div>
    </div>
  );
}
