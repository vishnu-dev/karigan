import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, isLeader, resolveSession } from "@/server/auth/session";

export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const status = req.nextUrl.searchParams.get("status") ?? undefined;
  const search = req.nextUrl.searchParams.get("search") ?? undefined;
  const limitRaw = req.nextUrl.searchParams.get("limit");
  const offsetRaw = req.nextUrl.searchParams.get("offset");
  const limit = limitRaw ? Math.min(Math.max(Number(limitRaw) || 50, 1), 200) : undefined;
  const offset = offsetRaw ? Math.max(Number(offsetRaw) || 0, 0) : undefined;

  const orders = await session.store.listOrders(session.workshop.id, { status, search, limit, offset });
  return NextResponse.json({ orders });
}

const CreateOrderSchema = z.object({
  customerName: z.string().min(1).max(80),
  customerPhone: z.string().max(25).nullable().optional(),
  product: z.string().min(1).max(120),
  quantity: z.number().int().min(1).max(1000).default(1),
  materials: z.string().max(120).nullable().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  priority: z.enum(["normal", "high"]).default("normal"),
  measurements: z
    .array(
      z.object({
        name: z.string().min(1).max(40),
        value: z.number().positive(),
        unit: z.enum(["in", "cm", "ft", "m", "mm"]).optional(),
      }),
    )
    .default([]),
  tasks: z
    .array(
      z.object({
        stage: z.string().min(1).max(60),
        assigneeMemberId: z.string().nullable().optional(),
        assigneeTeamId: z.string().nullable().optional(),
      }),
    )
    .default([]),
});

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!isLeader(session)) {
    return NextResponse.json({ error: "Only the workshop leader can create orders." }, { status: 403 });
  }

  try {
    const body = CreateOrderSchema.parse(await req.json());
    const order = await session.store.createOrderWithTasks({
      workshopId: session.workshop.id,
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      product: body.product,
      trade: session.workshop.trade,
      quantity: body.quantity,
      materials: body.materials ?? null,
      measurements: body.measurements,
      dueDate: body.dueDate ?? null,
      priority: body.priority,
      createdByMemberId: session.member.id,
      tasks: body.tasks,
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid order details" }, { status: 400 });
  }
}
