"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session-guard";
import { recordAudit } from "@/lib/audit";
import { findSlotConflicts } from "@/lib/timetable";

export type ActionResult = { ok: boolean; error?: string; conflicts?: string[] };

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function flush(path: string, message: string) {
  redirect(`${path}?saved=${encodeURIComponent(message)}`);
}

/** Saves one timetable slot after verifying the section, teacher and room are free. */
export async function createTimetableEntry(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("timetable.write");

  const classId = text(formData, "classId");
  const subjectId = text(formData, "subjectId");
  const staffId = text(formData, "staffId");
  const roomId = text(formData, "roomId");
  const periodId = text(formData, "periodId");
  const dayOfWeek = Number(text(formData, "dayOfWeek"));

  if (!classId || !subjectId || !staffId || !roomId || !periodId || !dayOfWeek) {
    return { ok: false, error: "Class, subject, teacher, room, day and period are all required." };
  }

  const schoolClass = await prisma.schoolClass.findUnique({ where: { id: classId } });
  if (!schoolClass) return { ok: false, error: "That class section no longer exists." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && schoolClass.branchId !== user.branchId) {
    return { ok: false, error: "You can only schedule classes in your own campus." };
  }

  const conflicts = await findSlotConflicts({
    branchId: schoolClass.branchId,
    classId,
    staffId,
    roomId,
    periodId,
    dayOfWeek,
  });
  if (conflicts.length > 0) {
    return { ok: false, error: "Slot conflict detected.", conflicts: conflicts.map((c) => c.message) };
  }

  try {
    const entry = await prisma.timetableEntry.create({
      data: { classId, subjectId, staffId, roomId, periodId, dayOfWeek, branchId: schoolClass.branchId },
    });
    await recordAudit({
      action: "timetable.create",
      entity: "TimetableEntry",
      entityId: entry.id,
      summary: `Scheduled a period for ${schoolClass.name} ${schoolClass.section}`,
      after: { classId, subjectId, staffId, roomId, periodId, dayOfWeek },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return {
        ok: false,
        error: "That slot was booked a moment ago — the section, teacher or room is already busy.",
      };
    }
    throw error;
  }

  revalidatePath("/timetable");
  return { ok: true };
}

export async function updateTimetableEntry(formData: FormData): Promise<ActionResult> {
  await requirePermission("timetable.write");
  const id = text(formData, "id");
  const subjectId = text(formData, "subjectId");
  const staffId = text(formData, "staffId");
  const roomId = text(formData, "roomId");
  if (!id) return { ok: false, error: "Missing timetable entry." };

  const existing = await prisma.timetableEntry.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "Timetable entry not found." };

  const conflicts = await findSlotConflicts({
    branchId: existing.branchId,
    classId: existing.classId,
    staffId: staffId || existing.staffId,
    roomId: roomId || existing.roomId,
    periodId: existing.periodId,
    dayOfWeek: existing.dayOfWeek,
    ignoreEntryId: id,
  });
  if (conflicts.length > 0) {
    return { ok: false, error: "Slot conflict detected.", conflicts: conflicts.map((c) => c.message) };
  }

  try {
    const updated = await prisma.timetableEntry.update({
      where: { id },
      data: {
        ...(subjectId ? { subjectId } : {}),
        ...(staffId ? { staffId } : {}),
        ...(roomId ? { roomId } : {}),
      },
    });
    await recordAudit({
      action: "timetable.update",
      entity: "TimetableEntry",
      entityId: id,
      summary: "Updated a scheduled period",
      before: existing,
      after: updated,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "The selected teacher or room is already booked in that slot." };
    }
    throw error;
  }

  revalidatePath("/timetable");
  return { ok: true };
}

export async function deleteTimetableEntry(formData: FormData): Promise<ActionResult> {
  await requirePermission("timetable.write");
  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing timetable entry." };

  const existing = await prisma.timetableEntry.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "Timetable entry not found." };

  await prisma.timetableEntry.delete({ where: { id } });
  await recordAudit({
    action: "timetable.delete",
    entity: "TimetableEntry",
    entityId: id,
    summary: "Removed a scheduled period",
    before: existing,
  });
  revalidatePath("/timetable");
  return { ok: true };
}

/** Clones one day's schedule of a class onto another day, skipping conflicting slots. */
export async function copyScheduleDay(formData: FormData): Promise<ActionResult> {
  await requirePermission("timetable.write");
  const classId = text(formData, "classId");
  const fromDay = Number(text(formData, "fromDay"));
  const toDay = Number(text(formData, "toDay"));
  if (!classId || !fromDay || !toDay || fromDay === toDay) {
    return { ok: false, error: "Choose a class and two different days." };
  }

  const source = await prisma.timetableEntry.findMany({
    where: { classId, dayOfWeek: fromDay },
  });
  if (source.length === 0) return { ok: false, error: "The source day has no scheduled periods." };

  let copied = 0;
  let skipped = 0;
  for (const entry of source) {
    const conflicts = await findSlotConflicts({
      branchId: entry.branchId,
      classId,
      staffId: entry.staffId,
      roomId: entry.roomId,
      periodId: entry.periodId,
      dayOfWeek: toDay,
    });
    if (conflicts.length > 0) {
      skipped += 1;
      continue;
    }
    try {
      await prisma.timetableEntry.create({
        data: {
          dayOfWeek: toDay,
          classId,
          subjectId: entry.subjectId,
          staffId: entry.staffId,
          roomId: entry.roomId,
          periodId: entry.periodId,
          branchId: entry.branchId,
        },
      });
      copied += 1;
    } catch {
      skipped += 1;
    }
  }

  await recordAudit({
    action: "timetable.copy",
    entity: "SchoolClass",
    entityId: classId,
    summary: `Copied ${copied} periods from day ${fromDay} to day ${toDay}`,
    after: { classId, fromDay, toDay, copied, skipped },
  });
  revalidatePath("/timetable");
  return { ok: true, error: skipped > 0 ? `${copied} copied, ${skipped} skipped due to conflicts.` : undefined };
}

// ---------------------------------------------------------------------------
// Rooms, periods and subjects — the building blocks of the timetable
// ---------------------------------------------------------------------------

export async function createRoom(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("classes.write");
  const name = text(formData, "name");
  const building = text(formData, "building") || "Main Block";
  const capacity = Math.max(1, Number(text(formData, "capacity")) || 40);
  const type = text(formData, "type") || "CLASSROOM";
  const branchId = user.role === "SUPER_ADMIN" ? text(formData, "branchId") || user.branchId : user.branchId;
  if (!name) return { ok: false, error: "Room name is required." };
  if (!branchId) return { ok: false, error: "A campus is required." };

  try {
    const room = await prisma.room.create({ data: { name, building, capacity, type, branchId } });
    await recordAudit({
      action: "room.create",
      entity: "Room",
      entityId: room.id,
      summary: `Created room ${name}`,
      after: room,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "A room with that name already exists on this campus." };
    }
    throw error;
  }
  revalidatePath("/timetable/settings");
  return { ok: true };
}

export async function deleteRoom(formData: FormData): Promise<ActionResult> {
  await requirePermission("classes.write");
  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing room." };
  const inUse = await prisma.timetableEntry.count({ where: { roomId: id } });
  if (inUse > 0) return { ok: false, error: `This room is used by ${inUse} timetable slots. Reassign them first.` };
  const room = await prisma.room.findUnique({ where: { id } });
  await prisma.room.delete({ where: { id } });
  await recordAudit({ action: "room.delete", entity: "Room", entityId: id, summary: "Deleted a room", before: room });
  revalidatePath("/timetable/settings");
  return { ok: true };
}

export async function createPeriod(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("classes.write");
  const name = text(formData, "name");
  const startTime = text(formData, "startTime");
  const endTime = text(formData, "endTime");
  const order = Number(text(formData, "order"));
  const isBreak = text(formData, "isBreak") === "on";
  const branchId = user.role === "SUPER_ADMIN" ? text(formData, "branchId") || user.branchId : user.branchId;

  if (!name || !startTime || !endTime || !order) {
    return { ok: false, error: "Name, start time, end time and order are required." };
  }
  if (startTime >= endTime) return { ok: false, error: "The end time must be after the start time." };
  if (!branchId) return { ok: false, error: "A campus is required." };

  try {
    const period = await prisma.period.create({
      data: { name, startTime, endTime, order, isBreak, branchId },
    });
    await recordAudit({
      action: "period.create",
      entity: "Period",
      entityId: period.id,
      summary: `Created ${name} (${startTime}–${endTime})`,
      after: period,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "Another period already uses that sequence number." };
    }
    throw error;
  }
  revalidatePath("/timetable/settings");
  return { ok: true };
}

export async function deletePeriod(formData: FormData): Promise<ActionResult> {
  await requirePermission("classes.write");
  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing period." };
  const inUse = await prisma.timetableEntry.count({ where: { periodId: id } });
  if (inUse > 0) return { ok: false, error: `This period is used by ${inUse} timetable slots.` };
  const period = await prisma.period.findUnique({ where: { id } });
  await prisma.period.delete({ where: { id } });
  await recordAudit({ action: "period.delete", entity: "Period", entityId: id, summary: "Deleted a period", before: period });
  revalidatePath("/timetable/settings");
  return { ok: true };
}

export async function createSubject(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("classes.write");
  const name = text(formData, "name");
  const code = text(formData, "code");
  const className = text(formData, "className");
  const branchId = user.role === "SUPER_ADMIN" ? text(formData, "branchId") || user.branchId : user.branchId;
  if (!name) return { ok: false, error: "Subject name is required." };
  if (!branchId) return { ok: false, error: "A campus is required." };

  try {
    const subject = await prisma.subject.create({
      data: { name, code: code || name.slice(0, 3).toUpperCase(), className, branchId },
    });
    await recordAudit({
      action: "subject.create",
      entity: "Subject",
      entityId: subject.id,
      summary: `Created subject ${name}`,
      after: subject,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "That subject already exists for this class." };
    }
    throw error;
  }
  revalidatePath("/timetable/settings");
  return { ok: true };
}

export async function deleteSubject(formData: FormData): Promise<ActionResult> {
  await requirePermission("classes.write");
  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing subject." };
  const inUse = await prisma.timetableEntry.count({ where: { subjectId: id } });
  if (inUse > 0) return { ok: false, error: `This subject is scheduled in ${inUse} slots.` };
  const subject = await prisma.subject.findUnique({ where: { id } });
  await prisma.subject.delete({ where: { id } });
  await recordAudit({ action: "subject.delete", entity: "Subject", entityId: id, summary: "Deleted a subject", before: subject });
  revalidatePath("/timetable/settings");
  return { ok: true };
}

/** Creates a class/section register. Used by the timetable settings screen. */
export async function createClassSection(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("classes.write");
  const name = text(formData, "name");
  const section = text(formData, "section");
  const capacity = Math.max(1, Number(text(formData, "capacity")) || 40);
  const roomId = text(formData, "roomId") || null;
  const classTeacherId = text(formData, "classTeacherId") || null;
  const branchId = user.role === "SUPER_ADMIN" ? text(formData, "branchId") || user.branchId : user.branchId;
  if (!name || !section) return { ok: false, error: "Class name and section are required." };
  if (!branchId) return { ok: false, error: "A campus is required." };

  const room = roomId ? await prisma.room.findUnique({ where: { id: roomId } }) : null;
  try {
    const created = await prisma.schoolClass.create({
      data: {
        name,
        section,
        capacity,
        roomId,
        classTeacherId,
        room: room?.name ?? "",
        branchId,
      },
    });
    await recordAudit({
      action: "class.create",
      entity: "SchoolClass",
      entityId: created.id,
      summary: `Created ${name} ${section}`,
      after: created,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "That class and section already exist on this campus." };
    }
    throw error;
  }
  revalidatePath("/timetable/settings");
  revalidatePath("/timetable");
  return { ok: true };
}

export { flush };
