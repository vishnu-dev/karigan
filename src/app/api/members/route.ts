import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, isLeader, resolveSession } from "@/server/auth/session";
import { normalizePhoneE164 } from "@/shared/phone";

export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const [members, teams, orders] = await Promise.all([
    session.store.getWorkshopMembers(session.workshop.id),
    session.store.getWorkshopTeams(session.workshop.id),
    session.store.listOrders(session.workshop.id),
  ]);

  const activeOrders = orders.filter((o) => o.status !== "Cancelled");
  const memberStats = members.map((m) => {
    const tasks = activeOrders.flatMap((o) =>
      o.tasks
        .filter((t) => t.assignee_member_id === m.id || (m.team_id && t.assignee_team_id === m.team_id))
        .map((t) => ({
          ...t,
          order_code: o.code,
          customer_name: o.customer_name,
          order_product: o.product,
        })),
    );
    return {
      ...m,
      counts: {
        pending: tasks.filter((t) => t.status === "Pending").length,
        inProgress: tasks.filter((t) => t.status === "In Progress").length,
        completed: tasks.filter((t) => t.status === "Completed").length,
      },
      tasks,
    };
  });

  return NextResponse.json({ members: memberStats, teams });
}

const CreateMemberSchema = z.object({
  name: z.string().min(1).max(60),
  phone: z.string().min(10).max(20),
  role: z.enum(["leader", "worker"]).default("worker"),
  language: z.enum(["en", "hi", "ta", "kn", "te", "ml"]).optional(),
  aliases: z.array(z.string().max(40)).max(10).optional(),
  teamId: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!isLeader(session)) {
    return NextResponse.json({ error: "Only the workshop leader can add team members." }, { status: 403 });
  }

  try {
    const body = CreateMemberSchema.parse(await req.json());
    const phone = normalizePhoneE164(body.phone);
    if (!phone) {
      return NextResponse.json({ error: "Please enter a valid 10-digit Indian mobile number." }, { status: 400 });
    }
    const member = await session.store.createMember({
      workshopId: session.workshop.id,
      name: body.name,
      phone,
      role: body.role,
      language: body.language ?? session.workshop.default_language,
      teamId: body.teamId ?? null,
      aliases: body.aliases ?? [],
    });
    return NextResponse.json({ member }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error && err.message.includes("already registered") ? err.message : "Could not add member";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
