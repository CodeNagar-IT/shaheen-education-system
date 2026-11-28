"use server";

import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { trackingCode } from "@/lib/utils";
import { requirePermission } from "@/lib/session-guard";
import { recordAudit } from "@/lib/audit";
import { normalisePhone, queueNotification, renderTemplate } from "@/lib/notifications";

const APPLICATION_STATUSES = ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED"] as const;

export async function submitAdmission(formData: FormData) {
  const applicantName = String(formData.get("applicantName") ?? "").trim();
  const fatherName = String(formData.get("fatherName") ?? "").trim();
  const motherName = String(formData.get("motherName") ?? "").trim() || null;
  const gender = String(formData.get("gender") ?? "").trim();
  const dob = String(formData.get("dateOfBirth") ?? "");
  const classApplied = String(formData.get("classApplied") ?? "").trim();
  const previousSchool = String(formData.get("previousSchool") ?? "").trim() || null;
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim() || null;
  const address = String(formData.get("address") ?? "").trim();
  const cnic = String(formData.get("cnic") ?? "").trim() || null;
  const branchId = String(formData.get("branchId") ?? "");
  const file = formData.get("document") as File | null;

  if (!applicantName || !fatherName || !gender || !dob || !classApplied || !phone || !address || !branchId) {
    return { ok: false as const, error: "Please complete all required fields." };
  }

  let documentName: string | undefined;
  let documentUrl: string | undefined;
  if (file && file.size > 0) {
    documentName = file.name;
    try {
      const bytes = Buffer.from(await file.arrayBuffer());
      const safe = `${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
      const dir = path.join(process.cwd(), "public", "uploads", "admissions");
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, safe), bytes);
      documentUrl = `/uploads/admissions/${safe}`;
    } catch {
      // Read-only serverless filesystem fallback: record filename without failing submission
      documentUrl = undefined;
    }
  }

  const code = trackingCode();
  const created = await prisma.admissionApplication.create({
    data: {
      trackingCode: code,
      applicantName,
      fatherName,
      motherName,
      gender,
      dateOfBirth: new Date(dob),
      classApplied,
      previousSchool,
      phone,
      email,
      address,
      cnic,
      documentName,
      documentUrl,
      branchId,
    },
  });

  try {
    const to = email || normalisePhone(phone);
    if (to) {
      const rendered = renderTemplate("admission-update", {
        applicantName,
        trackingCode: code,
        classApplied,
        status: "SUBMITTED",
        notes: "Your application has been received by the Admissions Desk.",
      });
      await queueNotification({
        channel: email ? "EMAIL" : "SMS",
        template: "admission-update",
        to,
        recipientName: applicantName,
        subject: rendered.subject,
        body: rendered.body,
        relatedType: "AdmissionApplication",
        relatedId: created.id,
      });
    }
  } catch {
    /* confirmation notification is best-effort */
  }

  revalidatePath("/applications");
  revalidatePath("/notifications");
  return { ok: true as const, trackingCode: code };
}

export async function trackAdmission(code: string) {
  const application = await prisma.admissionApplication.findUnique({
    where: { trackingCode: code.trim().toUpperCase() },
    include: { branch: true },
  });
  return application;
}

export async function updateApplicationStatus(id: string, status: string, notes?: string) {
  const user = await requirePermission("admissions.write");
  const normalizedStatus = status.trim().toUpperCase();
  if (!(APPLICATION_STATUSES as readonly string[]).includes(normalizedStatus)) {
    return { ok: false as const, error: "Invalid application status." };
  }

  const existing = await prisma.admissionApplication.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: "Application not found." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && existing.branchId !== user.branchId) {
    return { ok: false as const, error: "That application belongs to another campus." };
  }

  const trimmedNotes = notes?.trim() || null;
  const updated = await prisma.admissionApplication.update({
    where: { id },
    data: {
      status: normalizedStatus,
      notes: trimmedNotes ?? existing.notes,
      decisionNotes: trimmedNotes ?? existing.decisionNotes,
      reviewedById: user.id,
      reviewedAt: new Date(),
    },
  });

  await recordAudit({
    action: "admission.status",
    entity: "AdmissionApplication",
    entityId: id,
    summary: `Updated ${existing.trackingCode} (${existing.applicantName}) from ${existing.status} to ${normalizedStatus}`,
    before: { status: existing.status, decisionNotes: existing.decisionNotes },
    after: { status: updated.status, decisionNotes: updated.decisionNotes, reviewedById: user.id },
  });

  try {
    const to = existing.email || normalisePhone(existing.phone);
    if (to) {
      const rendered = renderTemplate("admission-update", {
        applicantName: existing.applicantName,
        trackingCode: existing.trackingCode,
        classApplied: existing.classApplied,
        status: normalizedStatus.replace(/_/g, " "),
        notes: trimmedNotes ? `Note: ${trimmedNotes}` : "",
      });
      await queueNotification({
        channel: existing.email ? "EMAIL" : "SMS",
        template: "admission-update",
        to,
        recipientName: existing.applicantName,
        subject: rendered.subject,
        body: rendered.body,
        relatedType: "AdmissionApplication",
        relatedId: id,
        createdById: user.id,
      });
    }
  } catch {
    /* notification failure must not revert the decision */
  }

  revalidatePath("/applications");
  revalidatePath("/notifications");
  return { ok: true as const };
}
