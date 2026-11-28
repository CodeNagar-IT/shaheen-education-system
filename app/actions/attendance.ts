"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { recordBulkAudit } from "@/lib/audit";
import { getSetting } from "@/lib/settings";
import { queueAbsenceAlerts } from "@/lib/notifications";

const ALLOWED_STATUSES = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const;

export async function saveAttendance(formData: FormData) {
  const user = await requirePermission("attendance.write");
  const date = String(formData.get("date") ?? "").trim();
  const className = String(formData.get("className") ?? "").trim();
  const ids = Array.from(new Set(formData.getAll("studentId").map(String).filter(Boolean)));

  if (!date || ids.length === 0) {
    return { ok: false, error: "Select a valid date and at least one student." };
  }

  const day = new Date(date);
  if (Number.isNaN(day.getTime())) {
    return { ok: false, error: "Invalid attendance date." };
  }
  day.setHours(0, 0, 0, 0);

  const allowedStudents = await prisma.student.findMany({
    where: { id: { in: ids }, ...branchScope(user) },
    select: { id: true, branchId: true },
  });
  const allowedIds = new Set(allowedStudents.map((s) => s.id));
  const targets = ids.filter((id) => allowedIds.has(id));

  let absentCount = 0;
  for (const id of targets) {
    const raw = String(formData.get(`status-${id}`) ?? "PRESENT").toUpperCase();
    const status = (ALLOWED_STATUSES as readonly string[]).includes(raw) ? raw : "PRESENT";
    if (status === "ABSENT") absentCount += 1;

    await prisma.attendance.upsert({
      where: { studentId_date: { studentId: id, date: day } },
      update: { status, markedById: user.id },
      create: { studentId: id, date: day, status, markedById: user.id },
    });
  }

  await recordBulkAudit({
    action: "attendance.save",
    entity: "Attendance",
    entityIds: targets,
    summary: `Marked attendance for ${className || "class"} on ${date} (${absentCount} absent)`,
  });

  if (absentCount > 0) {
    try {
      const enabled = await getSetting("notifications.absenceEnabled");
      if (enabled !== "false") {
        await queueAbsenceAlerts({
          date: day,
          branchId: user.role === "SUPER_ADMIN" ? undefined : user.branchId ?? undefined,
          channel: "SMS",
          createdById: user.id,
        });
      }
    } catch {
      /* absence alert queuing should never block attendance saving */
    }
  }

  revalidatePath("/attendance");
  revalidatePath("/notifications");
  return { ok: true, className };
}
