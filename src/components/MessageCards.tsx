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
    New: "bg-zinc-900/[0.04] text-[#52525B] border-zinc-900/[0.10]",
    Assigned: "bg-sky-500/10 text-sky-700 border-sky-500/25",
    Pending: "bg-amber-500/10 text-amber-800 border-amber-500/25",
    "In Progress": "bg-amber-500/15 text-amber-900 border-amber-500/30",
    Completed: "bg-emerald-500/10 text-emerald-700 border-emerald-500/25",
    Delivered: "bg-teal-500/10 text-teal-800 border-teal-500/25",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] rounded-full border ${styles[status] ?? styles.New}`}
    >
      {status}
    </span>
  );
}

export function UserBubble({
  message,
  isLatest = false,
  onEditResend,
}: {
  message: ChatMessage;
  isLatest?: boolean;
  onEditResend: (text: string) => void;
}) {
  const confPct =
    message.confidence !== null ? Math.round(message.confidence * 100) : null;
  const confColor =
    confPct === null
      ? "bg-zinc-400"
      : confPct >= 80
        ? "bg-emerald-500"
        : confPct >= 55
          ? "bg-amber-500"
          : "bg-rose-500";

  return (
    <div className="group space-y-2 animate-word-in">
      <p
        className={`font-editorial break-words text-[#18181B] ${
          isLatest
            ? "text-[1.6rem] sm:text-[2.15rem] leading-[1.3] tracking-[-0.02em]"
            : "text-[1.25rem] sm:text-[1.5rem] leading-[1.35] tracking-[-0.015em]"
        }`}
      >
        {message.text}
      </p>
      <div className="flex items-center gap-3 text-[11px] text-[#71717A]">
        <span className="uppercase tracking-[0.12em]">
          {message.stt_engine ?? "text"}
        </span>
        {confPct !== null && (
          <span className="inline-flex items-center gap-1.5 text-[#52525B]">
            <span className={`w-1.5 h-1.5 rounded-full ${confColor}`} />
            {confPct}%
          </span>
        )}
        <button
          type="button"
          onClick={() => onEditResend(message.text)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-900/[0.03] hover:bg-zinc-900/[0.07] border border-zinc-900/[0.07] text-[#52525B] hover:text-[#18181B] transition-colors tactile-press"
          title="Edit and resend"
        >
          <Edit3 className="w-3 h-3" />
          <span>Edit</span>
        </button>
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
      className={`mt-4 rounded-2xl glass-surface p-5 space-y-4 animate-spring-up ${
        isDraft ? "border-amber-500/35" : "border-zinc-900/[0.08]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-[10px] font-semibold uppercase tracking-[0.12em] px-2.5 py-0.5 rounded-full border ${
                isDraft
                  ? "bg-amber-500/10 text-amber-800 border-amber-500/30"
                  : "bg-emerald-500/10 text-emerald-800 border-emerald-500/25"
              }`}
            >
              {isDraft ? "Draft · Confirm" : `Saved · ${card.orderCode ?? ""}`}
            </span>
            <StatusPill status={card.status} />
          </div>
          <h4 className="pt-1 text-base font-semibold text-[#18181B] capitalize tracking-tight">
            {card.customerName}&apos;s {card.product}
            {card.quantity > 1 ? ` ×${card.quantity}` : ""}
          </h4>
          {card.materials && (
            <p className="text-xs text-[#52525B]">Material: {card.materials}</p>
          )}
          {card.dueDate && (
            <p className="text-xs font-medium text-sky-700">
              Due {card.dueDate}
            </p>
          )}
        </div>
      </div>

      {card.measurements.length > 0 && (
        <div className="rounded-xl bg-zinc-900/[0.02] border border-zinc-900/[0.06] overflow-hidden">
          <div className="grid grid-cols-2 px-3.5 py-2 border-b border-zinc-900/[0.06] text-[10px] font-medium uppercase tracking-[0.12em] text-[#71717A]">
            <span>Measurement</span>
            <span className="text-right">Value</span>
          </div>
          <div className="divide-y divide-zinc-900/[0.05]">
            {card.measurements.map((m, idx) => (
              <div key={idx} className="flex items-center justify-between px-3.5 py-2 text-xs">
                <span className="capitalize text-[#52525B]">{m.name}</span>
                <span className="font-semibold text-[#18181B]">
                  {m.value} {m.unit ?? ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {card.assignments.length > 0 && (
        <div className="space-y-1.5">
          {card.assignments.map((a, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between text-xs bg-zinc-900/[0.02] rounded-xl px-3.5 py-2.5 border border-zinc-900/[0.06]"
            >
              <div>
                <span className="font-medium capitalize text-[#18181B]">{a.stage}</span>
                <span className="text-[#71717A]"> → </span>
                <span className="font-medium text-sky-700">{a.assigneeName}</span>
              </div>
              {a.status && <StatusPill status={a.status} />}
            </div>
          ))}
        </div>
      )}

      {isDraft && isLatestDraft && (
        <div className="pt-1 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onQuickSend("yes")}
            className="flex-1 min-w-[96px] min-h-[42px] flex items-center justify-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold tactile-press disabled:opacity-40"
          >
            <Check className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onEditDraft}
            className="flex-1 min-w-[96px] min-h-[42px] flex items-center justify-center gap-1.5 rounded-full bg-zinc-900/[0.05] hover:bg-zinc-900/[0.09] border border-zinc-900/[0.1] text-[#18181B] text-xs font-medium tactile-press disabled:opacity-40"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onQuickSend("cancel")}
            className="min-w-[92px] min-h-[42px] px-4 flex items-center justify-center gap-1.5 rounded-full bg-white/70 hover:bg-rose-50 border border-zinc-900/[0.08] hover:border-rose-300 text-[#52525B] hover:text-rose-700 text-xs font-medium tactile-press disabled:opacity-40"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>
        </div>
      )}

      {waUrl && (
        <div className="pt-2 border-t border-zinc-900/[0.06]">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600/10 hover:bg-emerald-600/15 border border-emerald-600/25 text-emerald-800 text-xs font-medium tactile-press"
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
    <div className="mt-4 rounded-2xl glass-surface p-5 space-y-3 animate-spring-up">
      <h4 className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#71717A]">
        {card.title}
      </h4>
      <div className="space-y-2.5">
        {card.tasks.map((tk) => (
          <div
            key={tk.id}
            className="rounded-xl bg-zinc-900/[0.02] border border-zinc-900/[0.06] p-3.5 text-xs space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#18181B]">
                {tk.orderCode} · {tk.customerName}&apos;s {tk.product}
              </span>
              <StatusPill status={tk.status} />
            </div>
            <div className="flex items-center justify-between text-[#52525B]">
              <span className="capitalize">
                {tk.stage} ({tk.assigneeName})
              </span>
              {tk.dueDate && <span className="font-medium text-sky-700">Due {tk.dueDate}</span>}
            </div>
            {tk.measurements.length > 0 && (
              <div className="text-[11px] text-[#71717A] pt-0.5">
                {tk.measurements.map((m) => `${m.name}: ${m.value}${m.unit ? ` ${m.unit}` : ""}`).join(" · ")}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SummaryCard({ card }: { card: SummaryCardData }) {
  const maxTasks = Math.max(
    1,
    ...card.workerBreakdown.map((w) => w.pending + w.inProgress + w.completed),
  );

  return (
    <div className="mt-4 rounded-2xl glass-surface p-5 space-y-4 animate-spring-up">
      <h4 className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#71717A]">
        {card.period === "week" ? "Weekly Workshop Summary" : "Today's Summary"}
      </h4>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-zinc-900/[0.02] p-3.5 border border-zinc-900/[0.06]">
          <div className="text-2xl font-semibold tracking-tight text-[#18181B]">{card.activeOrders}</div>
          <div className="text-[11px] text-[#52525B] mt-0.5">Active Orders</div>
        </div>
        <div className="rounded-xl bg-zinc-900/[0.02] p-3.5 border border-zinc-900/[0.06]">
          <div className="text-2xl font-semibold tracking-tight text-amber-700">{card.pendingTasks}</div>
          <div className="text-[11px] text-[#52525B] mt-0.5">Open Tasks</div>
        </div>
        <div className="rounded-xl bg-zinc-900/[0.02] p-3.5 border border-zinc-900/[0.06]">
          <div className="text-2xl font-semibold tracking-tight text-rose-700">{card.overdueOrders}</div>
          <div className="text-[11px] text-[#52525B] mt-0.5">Overdue</div>
        </div>
        <div className="rounded-xl bg-zinc-900/[0.02] p-3.5 border border-zinc-900/[0.06]">
          <div className="text-2xl font-semibold tracking-tight text-emerald-700">{card.upcomingDeliveries}</div>
          <div className="text-[11px] text-[#52525B] mt-0.5">Upcoming Deliveries</div>
        </div>
      </div>

      {card.workerBreakdown.length > 0 && (
        <div className="space-y-3 pt-3 border-t border-zinc-900/[0.06]">
          <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#71717A]">
            Team Workload
          </div>
          {card.workerBreakdown.map((w) => {
            const total = w.pending + w.inProgress + w.completed;
            const pct = Math.round((total / maxTasks) * 100);
            return (
              <div key={w.name} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#18181B]">{w.name}</span>
                  <span className="text-[#52525B] text-[11px]">
                    {w.completed} done · {w.inProgress} active · {w.pending} pending
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-900/[0.06] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 rounded-full transition-all duration-500"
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
    <div className="mt-4 flex flex-wrap gap-2">
      {card.options.map((opt, idx) => (
        <button
          key={idx}
          type="button"
          onClick={() => onSelectOption(opt.utterance)}
          className="min-h-[40px] px-4 py-2 rounded-full glass-surface hover:bg-white hover:border-sky-500/40 text-left tactile-press"
        >
          <div className="text-xs font-medium text-[#18181B]">{opt.label}</div>
          {opt.sublabel && <div className="text-[10px] text-[#71717A]">{opt.sublabel}</div>}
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
    <div className="space-y-1 animate-word-in">
      <div className="flex items-start justify-between gap-4">
        <p
          className={`font-editorial break-words ${
            isLatest
              ? "text-[1.25rem] sm:text-[1.45rem] leading-[1.45] text-[#27272A]"
              : "text-[1.1rem] sm:text-[1.2rem] leading-[1.45] text-[#52525B]"
          }`}
        >
          {message.text}
        </p>
        <button
          type="button"
          onClick={() => onReplay(message.text, message.language)}
          className="shrink-0 w-8 h-8 rounded-full glass-surface hover:bg-white text-[#52525B] hover:text-[#18181B] flex items-center justify-center tactile-press focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50"
          title="Replay audio"
          aria-label="Replay audio"
        >
          <Volume2 className="w-3.5 h-3.5" />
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
  );
}
