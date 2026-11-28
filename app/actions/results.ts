"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { gradeFromPercent, remarksFromGrade } from "@/lib/utils";
import { requirePermission } from "@/lib/session-guard";
import { recordAudit } from "@/lib/audit";

export async function saveMarks(formData: FormData) {
  const user = await requirePermission("results.write");
  const examId = String(formData.get("examId") ?? "").trim();
  const studentId = String(formData.get("studentId") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const marks = Number(formData.get("marks") ?? 0);
  const maxMarks = Number(formData.get("maxMarks") ?? 100);

  if (!examId || !studentId || !subject) {
    return { ok: false, error: "Missing exam, student or subject." };
  }
  if (!Number.isFinite(marks) || !Number.isFinite(maxMarks) || maxMarks <= 0 || marks < 0 || marks > maxMarks) {
    return { ok: false, error: `Marks must be between 0 and ${maxMarks || 100}.` };
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { id: true, firstName: true, lastName: true, rollNumber: true, branchId: true },
  });
  if (!student) return { ok: false, error: "Student not found." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && student.branchId !== user.branchId) {
    return { ok: false, error: "That student belongs to another campus." };
  }

  const percent = (marks / maxMarks) * 100;
  const grade = gradeFromPercent(percent);
  const remarks = remarksFromGrade(grade);

  const existing = await prisma.result.findUnique({
    where: { studentId_examId_subject: { studentId, examId, subject } },
    select: { id: true, marks: true, maxMarks: true, grade: true },
  });

  const saved = await prisma.result.upsert({
    where: { studentId_examId_subject: { studentId, examId, subject } },
    update: { marks, maxMarks, grade, remarks },
    create: { studentId, examId, subject, marks, maxMarks, grade, remarks },
  });

  await recordAudit({
    action: existing ? "result.update" : "result.create",
    entity: "Result",
    entityId: saved.id,
    summary: `Saved ${subject} marks (${marks}/${maxMarks}, ${grade}) for ${student.firstName} ${student.lastName} (${student.rollNumber})`,
    before: existing ?? null,
    after: { marks, maxMarks, grade, examId, studentId, subject },
  });

  revalidatePath("/results");
  return { ok: true };
}
