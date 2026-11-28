"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session-guard";
import { recordAudit } from "@/lib/audit";

export async function submitInquiry(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim() || null;
  const childAge = String(formData.get("childAge") ?? "").trim() || null;
  const classInterest = String(formData.get("classInterest") ?? "").trim() || null;
  const message = String(formData.get("message") ?? "").trim();
  const branchId = String(formData.get("branchId") ?? "");

  if (!name || !phone || !message || !branchId) {
    return { ok: false, error: "Please complete name, phone, campus and message." };
  }

  await prisma.inquiry.create({
    data: { name, phone, email, childAge, classInterest, message, branchId },
  });

  revalidatePath("/inquiries");
  revalidatePath("/contact");
  return { ok: true };
}

export async function updateInquiryStatus(id: string, status: string) {
  const user = await requirePermission("inquiries.write");
  const existing = await prisma.inquiry.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "Inquiry not found." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && existing.branchId !== user.branchId) {
    return { ok: false, error: "That inquiry belongs to another campus." };
  }

  const nextStatus = status.trim().toUpperCase();
  await prisma.inquiry.update({ where: { id }, data: { status: nextStatus } });

  await recordAudit({
    action: "inquiry.status",
    entity: "Inquiry",
    entityId: id,
    summary: `Marked inquiry from ${existing.name} as ${nextStatus}`,
    before: { status: existing.status },
    after: { status: nextStatus },
  });

  revalidatePath("/inquiries");
  return { ok: true };
}
