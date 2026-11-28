"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/session-guard";

export async function createStudent(formData: FormData) {
  const user = await requirePermission("students.write");
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const gender = String(formData.get("gender") ?? "Male").trim();
  const dateOfBirth = String(formData.get("dateOfBirth") ?? "");
  const className = String(formData.get("className") ?? "").trim();
  const section = String(formData.get("section") ?? "A").trim();
  const rollNumber = String(formData.get("rollNumber") ?? "").trim();
  const guardianName = String(formData.get("guardianName") ?? "").trim();
  const guardianPhone = String(formData.get("guardianPhone") ?? "").trim();
  const guardianEmail = String(formData.get("guardianEmail") ?? "").trim() || null;
  const relation = String(formData.get("relation") ?? "Father").trim() || "Father";
  const bloodGroup = String(formData.get("bloodGroup") ?? "").trim() || null;
  const address = String(formData.get("address") ?? "").trim();
  const requestedBranch = String(formData.get("branchId") ?? "").trim();
  const branchId = user.role === "SUPER_ADMIN" ? requestedBranch || user.branchId || "" : user.branchId || "";

  if (!firstName || !lastName || !dateOfBirth || !className || !rollNumber || !guardianName || !guardianPhone || !address || !branchId) {
    return { ok: false, error: "Missing required student fields." };
  }

  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) {
    return { ok: false, error: "Invalid date of birth." };
  }

  const duplicate = await prisma.student.findUnique({
    where: { branchId_rollNumber: { branchId, rollNumber } },
    select: { id: true },
  });
  if (duplicate) {
    return { ok: false, error: `Roll number ${rollNumber} is already assigned on this campus.` };
  }

  const schoolClass = await prisma.schoolClass.findUnique({
    where: { branchId_name_section: { branchId, name: className, section } },
    select: { id: true },
  });

  const count = await prisma.student.count();
  const student = await prisma.student.create({
    data: {
      firstName,
      lastName,
      gender,
      dateOfBirth: dob,
      className,
      section,
      classId: schoolClass?.id ?? null,
      rollNumber,
      admissionNo: `ADM-${new Date().getFullYear()}-${String(count + 201).padStart(4, "0")}`,
      guardianName,
      guardianPhone,
      guardianEmail,
      relation,
      bloodGroup,
      address,
      branchId,
      status: "ACTIVE",
    },
  });

  await recordAudit({
    action: "student.create",
    entity: "Student",
    entityId: student.id,
    summary: `Enrolled ${student.firstName} ${student.lastName} (${student.rollNumber}) in ${student.className} — ${student.section}`,
    after: {
      admissionNo: student.admissionNo,
      rollNumber: student.rollNumber,
      className: student.className,
      section: student.section,
      branchId: student.branchId,
    },
  });

  revalidatePath("/students");
  revalidatePath("/admin");
  return { ok: true, id: student.id };
}

export async function updateStudent(formData: FormData) {
  const user = await requirePermission("students.write");
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Missing student reference." };

  const existing = await prisma.student.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "Student not found." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && existing.branchId !== user.branchId) {
    return { ok: false, error: "That student belongs to another campus." };
  }

  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const gender = String(formData.get("gender") ?? existing.gender).trim();
  const dobRaw = String(formData.get("dateOfBirth") ?? "");
  const dateOfBirth = dobRaw ? new Date(dobRaw) : existing.dateOfBirth;
  const className = String(formData.get("className") ?? "").trim();
  const section = String(formData.get("section") ?? "A").trim();
  const rollNumber = String(formData.get("rollNumber") ?? "").trim();
  const status = String(formData.get("status") ?? existing.status).trim().toUpperCase();
  const guardianName = String(formData.get("guardianName") ?? "").trim();
  const guardianPhone = String(formData.get("guardianPhone") ?? "").trim();
  const guardianEmail = String(formData.get("guardianEmail") ?? "").trim() || null;
  const relation = String(formData.get("relation") ?? existing.relation).trim() || "Father";
  const bloodGroup = String(formData.get("bloodGroup") ?? "").trim() || null;
  const address = String(formData.get("address") ?? "").trim();
  const branchId =
    user.role === "SUPER_ADMIN"
      ? String(formData.get("branchId") ?? existing.branchId).trim() || existing.branchId
      : existing.branchId;

  if (!firstName || !lastName || !className || !rollNumber || !guardianName || !guardianPhone || !address) {
    return { ok: false, error: "Complete all required student fields." };
  }
  if (Number.isNaN(dateOfBirth.getTime())) {
    return { ok: false, error: "Date of birth is invalid." };
  }

  if (rollNumber !== existing.rollNumber || branchId !== existing.branchId) {
    const duplicate = await prisma.student.findUnique({
      where: { branchId_rollNumber: { branchId, rollNumber } },
      select: { id: true },
    });
    if (duplicate && duplicate.id !== existing.id) {
      return { ok: false, error: `Roll number ${rollNumber} is already assigned on this campus.` };
    }
  }

  const schoolClass = await prisma.schoolClass.findUnique({
    where: { branchId_name_section: { branchId, name: className, section } },
    select: { id: true },
  });

  const next = {
    firstName,
    lastName,
    gender,
    dateOfBirth,
    className,
    section,
    classId: schoolClass?.id ?? null,
    rollNumber,
    status: ["ACTIVE", "INACTIVE", "GRADUATED", "TRANSFERRED"].includes(status) ? status : existing.status,
    guardianName,
    guardianPhone,
    guardianEmail,
    relation,
    bloodGroup,
    address,
    branchId,
  };

  await prisma.student.update({ where: { id }, data: next });

  await recordAudit({
    action: "student.update",
    entity: "Student",
    entityId: id,
    summary: `Updated student ${firstName} ${lastName} (${rollNumber})`,
    before: {
      firstName: existing.firstName,
      lastName: existing.lastName,
      className: existing.className,
      section: existing.section,
      rollNumber: existing.rollNumber,
      status: existing.status,
      branchId: existing.branchId,
    },
    after: next,
  });

  revalidatePath("/students");
  revalidatePath(`/students/${id}`);
  revalidatePath(`/students/${id}/edit`);
  return { ok: true, id };
}
