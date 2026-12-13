import { z } from "zod";
import type { Lang, MeasurementUnit, TaskStatus, Trade } from "@/shared/types";

export const LangSchema = z.enum(["en", "hi", "ta", "kn", "te", "ml"]);
export const TradeSchema = z.enum(["tailoring", "carpentry", "masonry", "painting", "decoration"]);
export const UnitSchema = z.enum(["in", "cm", "ft", "m", "mm"]);
export const TaskStatusSchema = z.enum(["Pending", "In Progress", "Completed"]);

export function slotSchema<T extends z.ZodTypeAny>(inner: T) {
  return z.object({
    value: inner,
    raw: z.string(),
    certain: z.boolean(),
  });
}

export type Slot<T> = {
  value: T;
  raw: string;
  certain: boolean;
};

export const MeasurementSchema = z.object({
  name: z.string(),
  value: z.number(),
  unit: UnitSchema.optional(),
  raw: z.string(),
});

export type Measurement = z.infer<typeof MeasurementSchema>;

export const DateExprSchema = z.object({
  isoDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  raw: z.string(),
  ambiguous: z.boolean().optional(),
});

export type DateExpr = z.infer<typeof DateExprSchema>;

export const OrderRefSchema = z.object({
  code: z.string().optional(),
  customer: z.string().optional(),
  product: z.string().optional(),
  raw: z.string().optional(),
});

export type OrderRef = z.infer<typeof OrderRefSchema>;

export const AssignmentSlotSchema = z.object({
  stage: z.string(),
  assignee: slotSchema(z.string()),
});

export const PeriodSchema = z.enum(["today", "tomorrow", "week", "all"]);
export type Period = z.infer<typeof PeriodSchema>;

export const ChatTopicSchema = z.enum(["greeting", "thanks", "general", "workshop_qa"]);
export type ChatTopic = z.infer<typeof ChatTopicSchema>;

export const ChatAspectSchema = z.enum([
  "measurements",
  "due_date",
  "status",
  "assignee",
  "tasks",
  "materials",
  "customer_phone",
  "team",
  "workload",
  "details",
]);
export type ChatAspect = z.infer<typeof ChatAspectSchema>;

export const IntentSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("create_order"),
    customer: slotSchema(z.string()).optional(),
    product: slotSchema(z.string()).optional(),
    trade: TradeSchema.optional(),
    quantity: slotSchema(z.number()).optional(),
    measurements: z.array(MeasurementSchema).default([]),
    materials: slotSchema(z.string()).optional(),
    specs: z.record(z.string()).default({}),
    due: slotSchema(DateExprSchema).optional(),
    assignments: z.array(AssignmentSlotSchema).default([]),
  }),
  z.object({
    kind: z.literal("assign_work"),
    target: OrderRefSchema,
    stage: z.string().optional(),
    assignee: slotSchema(z.string()),
    due: slotSchema(DateExprSchema).optional(),
  }),
  z.object({
    kind: z.literal("query"),
    scope: z.enum(["my_tasks", "deliveries", "urgent", "pending", "overdue", "order_lookup"]),
    period: PeriodSchema.optional(),
    who: z.string().optional(),
    search: z.string().optional(),
  }),
  z.object({
    kind: z.literal("update_progress"),
    updates: z.array(
      z.object({
        target: OrderRefSchema,
        stage: z.string().optional(),
        status: TaskStatusSchema,
      }),
    ),
  }),
  z.object({
    kind: z.literal("summary"),
    period: z.enum(["today", "week"]),
    worker: z.string().optional(),
  }),
  z.object({
    kind: z.literal("deliver"),
    target: OrderRefSchema,
  }),
  z.object({
    kind: z.literal("switch_language"),
    language: LangSchema,
  }),
  z.object({
    kind: z.literal("confirm"),
  }),
  z.object({
    kind: z.literal("deny"),
  }),
  z.object({
    kind: z.literal("correction"),
    raw: z.string(),
    patch: z.object({
      customer: z.string().optional(),
      product: z.string().optional(),
      quantity: z.number().optional(),
      materials: z.string().optional(),
      due: DateExprSchema.optional(),
      unit: UnitSchema.optional(),
      measurements: z.array(MeasurementSchema).optional(),
      assignee: z.string().optional(),
      stage: z.string().optional(),
    }),
  }),
  z.object({
    kind: z.literal("chat"),
    topic: ChatTopicSchema,
    reply: z.string().optional(),
    target: OrderRefSchema.optional(),
    who: z.string().optional(),
    aspect: ChatAspectSchema.optional(),
  }),
  z.object({
    kind: z.literal("help"),
  }),
  z.object({
    kind: z.literal("out_of_scope"),
    raw: z.string().optional(),
    topic: z.string().optional(),
  }),
  z.object({
    kind: z.literal("unknown"),
    raw: z.string().optional(),
  }),
]);

export type Intent = z.infer<typeof IntentSchema>;

export interface ConversationTurn {
  role: "user" | "assistant";
  text: string;
  orderCodes?: string[];
}

export interface OpenOrderContext {
  code: string;
  customer: string;
  product: string;
  status: string;
  dueDate?: string | null;
  materials?: string | null;
  quantity?: number;
  measurements?: Array<{ name: string; value: number; unit?: MeasurementUnit }>;
  tasks?: Array<{ stage: string; assignee: string | null; status: TaskStatus; dueDate: string | null }>;
}

export interface WorkshopContext {
  workshopId: string;
  trade: Trade;
  defaultUnit: MeasurementUnit;
  language: Lang;
  members: Array<{ id: string; name: string; aliases: string[]; role: "leader" | "worker" }>;
  teams: Array<{ id: string; name: string; aliases: string[] }>;
  customers: Array<{ id: string; name: string; aliases: string[]; phone?: string | null }>;
  openOrders?: OpenOrderContext[];
}

export type { Lang, MeasurementUnit, TaskStatus, Trade };
