"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/session-guard";

/**
 * Class-diary (homework) actions.
 *
 * Homework always belongs to the branch of its class, and a subject may only be
 * attached when it is taught on that campus and in that class. The signed-in user
 * is recorded both by user id and by the staff row linked to their account.
 */

const MAX_TITLE = 160;
const MAX_DESCRIPTION = 4000;

type ActionResult = { ok: boolean; error?: string };

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function parseDateInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function error(message: string): ActionResult {
  return { ok: false, error: message };
}

export async function createHomework(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("homework.write");

  const classId = readText(formData, "classId");
  const subjectId = readText(formData, "subjectId");
  const title = readText(formData, "title").slice(0, MAX_TITLE);
  const description = readText(formData, "description").slice(0, MAX_DESCRIPTION);
  const dueDate = parseDateInput(readText(formData, "dueDate"));
  const submittedBranchId = readText(formData, "branchId");

  if (!classId) return error("Choose the class this homework is for.");
  if (!title) return error("Enter a title for the assignment.");
  if (!description) return error("Describe the task students have to complete.");
  if (!dueDate) return error("Enter a valid due date (YYYY-MM-DD).");

  const schoolClass = await prisma.schoolClass.findUnique({
    where: { id: classId },
    select: { id: true, name: true, section: true, branchId: true },
  });
  if (!schoolClass) return error("That class could not be found.");
  if (user.role !== "SUPER_ADMIN" && schoolClass.branchId !== user.branchId) {
    return error("That class belongs to another campus.");
  }
  if (submittedBranchId && submittedBranchId !== schoolClass.branchId) {
    return error("The selected class does not belong to the chosen campus.");
  }

  let resolvedSubjectId: string | null = null;
  if (subjectId) {
    const subject = await prisma.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true, className: true, branchId: true },
    });
    if (!subject) return error("That subject could not be found.");
    if (subject.branchId !== schoolClass.branchId) {
      return error("That subject belongs to another campus.");
    }
    if (subject.className && subject.className !== schoolClass.name) {
      return error(`"${subject.name}" is not taught in ${schoolClass.name}.`);
    }
    resolvedSubjectId = subject.id;
  }

  const staff = await prisma.staff.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });

  const homework = await prisma.homework.create({
    data: {
      title,
      description,
      dueDate,
      classId: schoolClass.id,
      subjectId: resolvedSubjectId,
      branchId: schoolClass.branchId,
      createdById: user.id,
      staffId: staff?.id ?? null,
    },
  });

  await recordAudit({
    action: "homework.create",
    entity: "Homework",
    entityId: homework.id,
    summary: `Set "${title}" for ${schoolClass.name} (${schoolClass.section})`,
    after: homework,
  });

  revalidatePath("/homework");
  return { ok: true };
}

export async function updateHomework(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("homework.write");

  const id = readText(formData, "id");
  if (!id) return error("Missing the homework reference.");

  const existing = await prisma.homework.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      description: true,
      dueDate: true,
      classId: true,
      subjectId: true,
      branchId: true,
      class: { select: { id: true, name: true, section: true, branchId: true } },
      subject: { select: { id: true, name: true } },
    },
  });
  if (!existing) return error("That homework entry no longer exists.");
  if (user.role !== "SUPER_ADMIN" && existing.branchId !== user.branchId) {
    return error("That homework entry belongs to another campus.");
  }

  let title = existing.title;
  let description = existing.description;
  let dueDate = existing.dueDate;
  let classId = existing.classId;
  let branchId = existing.branchId;
  let className = existing.class.name;
  let classSection = existing.class.section;
  let subjectId = existing.subjectId;

  if (formData.has("title")) {
    const next = readText(formData, "title").slice(0, MAX_TITLE);
    if (!next) return error("Enter a title for the assignment.");
    title = next;
  }

  if (formData.has("description")) {
    const next = readText(formData, "description").slice(0, MAX_DESCRIPTION);
    if (!next) return error("Describe the task students have to complete.");
    description = next;
  }

  if (formData.has("dueDate")) {
    const next = parseDateInput(readText(formData, "dueDate"));
    if (!next) return error("Enter a valid due date (YYYY-MM-DD).");
    dueDate = next;
  }

  if (formData.has("classId")) {
    const nextClassId = readText(formData, "classId");
    if (!nextClassId) return error("Choose the class this homework is for.");
    if (nextClassId !== existing.classId) {
      const schoolClass = await prisma.schoolClass.findUnique({
        where: { id: nextClassId },
        select: { id: true, name: true, section: true, branchId: true },
      });
      if (!schoolClass) return error("That class could not be found.");
      if (user.role !== "SUPER_ADMIN" && schoolClass.branchId !== user.branchId) {
        return error("That class belongs to another campus.");
      }
      classId = schoolClass.id;
      branchId = schoolClass.branchId;
      className = schoolClass.name;
      classSection = schoolClass.section;
    }
  }

  if (formData.has("subjectId")) {
    const raw = readText(formData, "subjectId");
    subjectId = raw || null;
  }

  if (subjectId) {
    const subject = await prisma.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true, className: true, branchId: true },
    });
    if (!subject) return error("That subject could not be found.");
    if (subject.branchId !== branchId) return error("That subject belongs to another campus.");
    if (subject.className && subject.className !== className) {
      return error(`"${subject.name}" is not taught in ${className}. Choose a matching subject.`);
    }
  }

  const homework = await prisma.homework.update({
    where: { id: existing.id },
    data: { title, description, dueDate, classId, subjectId, branchId },
  });

  await recordAudit({
    action: "homework.update",
    entity: "Homework",
    entityId: homework.id,
    summary: `Updated "${homework.title}" for ${className} (${classSection})`,
    before: {
      title: existing.title,
      description: existing.description,
      dueDate: existing.dueDate,
      classId: existing.classId,
      subjectId: existing.subjectId,
      subjectName: existing.subject?.name ?? null,
    },
    after: {
      title: homework.title,
      description: homework.description,
      dueDate: homework.dueDate,
      classId: homework.classId,
      subjectId: homework.subjectId,
    },
  });

  revalidatePath("/homework");
  return { ok: true };
}

export async function deleteHomework(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("homework.write");

  const id = readText(formData, "id");
  if (!id) return error("Missing the homework reference.");

  const existing = await prisma.homework.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      description: true,
      dueDate: true,
      classId: true,
      subjectId: true,
      branchId: true,
      createdById: true,
      staffId: true,
      createdAt: true,
      class: { select: { name: true, section: true } },
      subject: { select: { name: true } },
    },
  });
  if (!existing) return error("That homework entry no longer exists.");
  if (user.role !== "SUPER_ADMIN" && existing.branchId !== user.branchId) {
    return error("That homework entry belongs to another campus.");
  }

  await prisma.homework.delete({ where: { id: existing.id } });

  await recordAudit({
    action: "homework.delete",
    entity: "Homework",
    entityId: existing.id,
    summary: `Deleted "${existing.title}" for ${existing.class.name} (${existing.class.section})`,
    before: existing,
  });

  revalidatePath("/homework");
  return { ok: true };
}
