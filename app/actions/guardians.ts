"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/session-guard";

type ActionResult = { ok: boolean; error?: string };

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function createGuardianUser(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("guardians.write");

  const name = readText(formData, "name");
  const email = readText(formData, "email").toLowerCase();
  const password = readText(formData, "password");
  const studentId = readText(formData, "studentId");
  const relation = readText(formData, "relation") || "Guardian";
  const branchId = readText(formData, "branchId") || user.branchId || null;

  if (!name) return { ok: false, error: "Enter the parent or guardian's full name." };
  if (!email || !email.includes("@")) return { ok: false, error: "Enter a valid email address." };
  if (password.length < 6) {
    return { ok: false, error: "Temporary password must be at least 6 characters." };
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return { ok: false, error: "An account with this email already exists." };

  if (studentId) {
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, branchId: true },
    });
    if (!student) return { ok: false, error: "Selected student not found." };
    if (user.role !== "SUPER_ADMIN" && user.branchId && student.branchId !== user.branchId) {
      return { ok: false, error: "That student belongs to another campus." };
    }
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const created = await prisma.user.create({
    data: {
      name,
      email,
      password: passwordHash,
      role: "PARENT",
      branchId,
      active: true,
    },
    select: { id: true, name: true, email: true, role: true },
  });

  if (studentId) {
    await prisma.parentStudent.create({
      data: {
        userId: created.id,
        studentId,
        relation,
        isPrimary: true,
      },
    });
  }

  await recordAudit({
    action: "guardian.create",
    entity: "User",
    entityId: created.id,
    summary: `Created parent portal account ${created.email}${studentId ? " and linked child" : ""}`,
    after: { id: created.id, name: created.name, email: created.email, role: created.role, studentId: studentId || null },
  });

  revalidatePath("/guardians");
  return { ok: true };
}

export async function linkGuardianStudent(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("guardians.write");

  const userId = readText(formData, "userId");
  const studentId = readText(formData, "studentId");
  const relation = readText(formData, "relation") || "Guardian";
  const isPrimary = formData.get("isPrimary") === "on" || formData.get("isPrimary") === "true";

  if (!userId || !studentId) {
    return { ok: false, error: "Choose both a guardian account and a student." };
  }

  const [guardian, student] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true } }),
    prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, firstName: true, lastName: true, rollNumber: true, branchId: true },
    }),
  ]);

  if (!guardian || guardian.role !== "PARENT") {
    return { ok: false, error: "Guardian account not found." };
  }
  if (!student) return { ok: false, error: "Student not found." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && student.branchId !== user.branchId) {
    return { ok: false, error: "That student belongs to another campus." };
  }

  const existing = await prisma.parentStudent.findUnique({
    where: { userId_studentId: { userId, studentId } },
    select: { id: true },
  });
  if (existing) {
    return { ok: false, error: "That student is already linked to this guardian account." };
  }

  const link = await prisma.parentStudent.create({
    data: { userId, studentId, relation, isPrimary },
  });

  await recordAudit({
    action: "guardian.link",
    entity: "ParentStudent",
    entityId: link.id,
    summary: `Linked ${student.firstName} ${student.lastName} (${student.rollNumber}) to ${guardian.email}`,
    after: link,
  });

  revalidatePath("/guardians");
  return { ok: true };
}

export async function unlinkGuardianStudent(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("guardians.write");
  const id = readText(formData, "id");
  if (!id) return { ok: false, error: "Missing link reference." };

  const link = await prisma.parentStudent.findUnique({
    where: { id },
    include: {
      user: { select: { email: true } },
      student: { select: { firstName: true, lastName: true, branchId: true } },
    },
  });
  if (!link) return { ok: false, error: "Link no longer exists." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && link.student.branchId !== user.branchId) {
    return { ok: false, error: "That student belongs to another campus." };
  }

  await prisma.parentStudent.delete({ where: { id } });

  await recordAudit({
    action: "guardian.unlink",
    entity: "ParentStudent",
    entityId: id,
    summary: `Unlinked ${link.student.firstName} ${link.student.lastName} from ${link.user.email}`,
    before: { userId: link.userId, studentId: link.studentId, relation: link.relation },
  });

  revalidatePath("/guardians");
  return { ok: true };
}
