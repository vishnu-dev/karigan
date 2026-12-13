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
    New: "bg-white/[0.06] text-[#A1A1AA] border-white/[0.10]",
    Assigned: "bg-sky-400/10 text-sky-300 border-sky-400/25",
    Pending: "bg-amber-400/10 text-amber-300 border-amber-400/25",
    "In Progress": "bg-amber-500/15 text-amber-200 border-amber-400/30",
    Completed: "bg-emerald-400/10 text-emerald-300 border-emerald-400/25",
    Delivered: "bg-teal-400/10 text-teal-200 border-teal-400/25",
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
      ? "bg-white/30"
      : confPct >= 80
        ? "bg-emerald-400"
        : confPct >= 55
          ? "bg-amber-400"
          : "bg-rose-400";

  return (
    <div className="group space-y-2 animate-word-in">
      <p
        className={`font-editorial break-words text-[#F4F4F5] ${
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
          <span className="inline-flex items-center gap-1.5 text-[#A1A1AA]">
            <span className={`w-1.5 h-1.5 rounded-full ${confColor}`} />
            {confPct}%
          </span>
        )}
        <button
          type="button"
          onClick={() => onEditResend(message.text)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors tactile-press"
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
        isDraft ? "border-amber-400/25" : "border-white/[0.08]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-[10px] font-semibold uppercase tracking-[0.12em] px-2.5 py-0.5 rounded-full border ${
                isDraft
                  ? "bg-amber-400/10 text-amber-300 border-amber-400/25"
                  : "bg-emerald-400/10 text-emerald-300 border-emerald-400/25"
              }`}
            >
              {isDraft ? "Draft · Confirm" : `Saved · ${card.orderCode ?? ""}`}
            </span>
            <StatusPill status={card.status} />
          </div>
          <h4 className="pt-1 text-base font-semibold text-[#F4F4F5] capitalize tracking-tight">
            {card.customerName}&apos;s {card.product}
            {card.quantity > 1 ? ` ×${card.quantity}` : ""}
          </h4>
          {card.materials && (
            <p className="text-xs text-[#A1A1AA]">Material: {card.materials}</p>
          )}
          {card.dueDate && (
            <p className="text-xs font-medium text-sky-300/90">
              Due {card.dueDate}
            </p>
          )}
        </div>
      </div>

      {card.measurements.length > 0 && (
        <div className="rounded-xl bg-white/[0.02] border border-white/[0.06] overflow-hidden">
          <div className="grid grid-cols-2 px-3.5 py-2 border-b border-white/[0.06] text-[10px] font-medium uppercase tracking-[0.12em] text-[#71717A]">
            <span>Measurement</span>
            <span className="text-right">Value</span>
          </div>
          <div className="divide-y divide-white/[0.05]">
            {card.measurements.map((m, idx) => (
              <div key={idx} className="flex items-center justify-between px-3.5 py-2 text-xs">
                <span className="capitalize text-[#A1A1AA]">{m.name}</span>
                <span className="font-semibold text-[#F4F4F5]">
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
              className="flex items-center justify-between text-xs bg-white/[0.02] rounded-xl px-3.5 py-2.5 border border-white/[0.06]"
            >
              <div>
                <span className="font-medium capitalize text-[#F4F4F5]">{a.stage}</span>
                <span className="text-[#71717A]"> → </span>
                <span className="font-medium text-sky-300">{a.assigneeName}</span>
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
            className="flex-1 min-w-[96px] min-h-[42px] flex items-center justify-center gap-1.5 rounded-full bg-emerald-400/15 hover:bg-emerald-400/25 border border-emerald-400/35 text-emerald-200 text-xs font-semibold tactile-press disabled:opacity-40"
          >
            <Check className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onEditDraft}
            className="flex-1 min-w-[96px] min-h-[42px] flex items-center justify-center gap-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[#F4F4F5] text-xs font-medium tactile-press disabled:opacity-40"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onQuickSend("cancel")}
            className="min-w-[92px] min-h-[42px] px-4 flex items-center justify-center gap-1.5 rounded-full bg-white/[0.02] hover:bg-rose-500/15 border border-white/[0.06] hover:border-rose-400/30 text-[#A1A1AA] hover:text-rose-200 text-xs font-medium tactile-press disabled:opacity-40"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>
        </div>
      )}

      {waUrl && (
        <div className="pt-2 border-t border-white/[0.06]">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-full bg-emerald-400/12 hover:bg-emerald-400/20 border border-emerald-400/30 text-emerald-200 text-xs font-medium tactile-press"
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
      <h4 className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#A1A1AA]">
        {card.title}
      </h4>
      <div className="space-y-2.5">
        {card.tasks.map((tk) => (
          <div
            key={tk.id}
            className="rounded-xl bg-white/[0.02] border border-white/[0.06] p-3.5 text-xs space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F4F4F5]">
                {tk.orderCode} · {tk.customerName}&apos;s {tk.product}
              </span>
              <StatusPill status={tk.status} />
            </div>
            <div className="flex items-center justify-between text-[#A1A1AA]">
              <span className="capitalize">
                {tk.stage} ({tk.assigneeName})
              </span>
              {tk.dueDate && <span className="font-medium text-sky-300/90">Due {tk.dueDate}</span>}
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
      <h4 className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#A1A1AA]">
        {card.period === "week" ? "Weekly Workshop Summary" : "Today's Summary"}
      </h4>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-white/[0.03] p-3.5 border border-white/[0.06]">
          <div className="text-2xl font-semibold tracking-tight text-[#F4F4F5]">{card.activeOrders}</div>
          <div className="text-[11px] text-[#A1A1AA] mt-0.5">Active Orders</div>
        </div>
        <div className="rounded-xl bg-white/[0.03] p-3.5 border border-white/[0.06]">
          <div className="text-2xl font-semibold tracking-tight text-amber-300">{card.pendingTasks}</div>
          <div className="text-[11px] text-[#A1A1AA] mt-0.5">Open Tasks</div>
        </div>
        <div className="rounded-xl bg-white/[0.03] p-3.5 border border-white/[0.06]">
          <div className="text-2xl font-semibold tracking-tight text-rose-300">{card.overdueOrders}</div>
          <div className="text-[11px] text-[#A1A1AA] mt-0.5">Overdue</div>
        </div>
        <div className="rounded-xl bg-white/[0.03] p-3.5 border border-white/[0.06]">
          <div className="text-2xl font-semibold tracking-tight text-emerald-300">{card.upcomingDeliveries}</div>
          <div className="text-[11px] text-[#A1A1AA] mt-0.5">Upcoming Deliveries</div>
        </div>
      </div>

      {card.workerBreakdown.length > 0 && (
        <div className="space-y-3 pt-3 border-t border-white/[0.06]">
          <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#71717A]">
            Team Workload
          </div>
          {card.workerBreakdown.map((w) => {
            const total = w.pending + w.inProgress + w.completed;
            const pct = Math.round((total / maxTasks) * 100);
            return (
              <div key={w.name} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#F4F4F5]">{w.name}</span>
                  <span className="text-[#A1A1AA] text-[11px]">
                    {w.completed} done · {w.inProgress} active · {w.pending} pending
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 rounded-full transition-all duration-500"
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
          className="min-h-[40px] px-4 py-2 rounded-full glass-surface hover:bg-white/[0.09] hover:border-sky-400/40 text-left tactile-press"
        >
          <div className="text-xs font-medium text-[#F4F4F5]">{opt.label}</div>
          {opt.sublabel && <div className="text-[10px] text-[#A1A1AA]">{opt.sublabel}</div>}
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
              ? "text-[1.25rem] sm:text-[1.45rem] leading-[1.45] text-[#E4E4E7]"
              : "text-[1.1rem] sm:text-[1.2rem] leading-[1.45] text-[#A1A1AA]"
          }`}
        >
          {message.text}
        </p>
        <button
          type="button"
          onClick={() => onReplay(message.text, message.language)}
          className="shrink-0 w-8 h-8 rounded-full glass-surface hover:bg-white/[0.09] text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center tactile-press focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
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
