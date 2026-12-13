import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveSession, isLeader, resolveSession } from "@/server/auth/session";
import { normalizePhoneE164 } from "@/shared/phone";

const PatchMemberSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  phone: z.string().min(10).max(20).nullable().optional(),
  role: z.enum(["leader", "worker"]).optional(),
  language: z.enum(["en", "hi", "ta", "kn", "te", "ml"]).optional(),
  is_active: z.boolean().optional(),
  aliases: z.array(z.string().max(40)).max(10).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await resolveSession(req);
  if (!isActiveSession(session)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!isLeader(session)) {
    return NextResponse.json({ error: "Only the workshop leader can update team members." }, { status: 403 });
  }

  const { id } = await context.params;
  try {
    const body = PatchMemberSchema.parse(await req.json());
    if (id === session.member.id && body.is_active === false) {
      return NextResponse.json({ error: "You cannot deactivate your own account." }, { status: 400 });
    }
    let normPhone: string | null | undefined = undefined;
    if (body.phone !== undefined) {
      if (body.phone === null) {
        normPhone = null;
      } else {
        normPhone = normalizePhoneE164(body.phone);
        if (!normPhone) {
          return NextResponse.json({ error: "Please enter a valid 10-digit mobile number." }, { status: 400 });
        }
      }
    }

    const updated = await session.store.updateMember(id, session.workshop.id, {
      ...body,
      ...(normPhone !== undefined ? { phone: normPhone } : {}),
    });
    if (!updated) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }
    return NextResponse.json({ member: updated });
  } catch {
    return NextResponse.json({ error: "Invalid member update" }, { status: 400 });
  }
}
