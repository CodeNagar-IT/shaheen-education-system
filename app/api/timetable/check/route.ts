import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { findSlotConflicts } from "@/lib/timetable";

/**
 * Live conflict probe used by the timetable editor.
 * GET /api/timetable/check?classId=…&dayOfWeek=…&periodId=…&staffId=…&roomId=…&ignoreId=…
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "timetable.read")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const classId = url.searchParams.get("classId") ?? "";
  const periodId = url.searchParams.get("periodId") ?? "";
  const dayOfWeek = Number(url.searchParams.get("dayOfWeek") ?? 0);
  const staffId = url.searchParams.get("staffId") ?? "";
  const roomId = url.searchParams.get("roomId") ?? "";
  const ignoreId = url.searchParams.get("ignoreId") ?? undefined;

  if (!classId || !periodId || !dayOfWeek) {
    return NextResponse.json(
      { ok: false, error: "classId, periodId and dayOfWeek are required", conflicts: [] },
      { status: 400 }
    );
  }

  const conflicts = await findSlotConflicts({
    branchId: "",
    classId,
    staffId,
    roomId,
    periodId,
    dayOfWeek,
    ignoreEntryId: ignoreId,
  });

  return NextResponse.json({
    ok: conflicts.length === 0,
    conflicts: conflicts.map((conflict) => ({
      type: conflict.type,
      message: conflict.message,
      detail: conflict.detail,
      entryId: conflict.entryId,
    })),
  });
}
