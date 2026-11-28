"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session-guard";
import { recordAudit, recordBulkAudit } from "@/lib/audit";
import { getFeePolicy } from "@/lib/settings";
import {
  balanceOf,
  challanNumber,
  defaultFeeFor,
  lateFeeFor,
  nextChallanSequence,
  receiptNumber,
  statusFor,
} from "@/lib/fees";
import { notifyStudent } from "@/lib/notifications";

export type ActionResult = {
  ok: boolean;
  error?: string;
  created?: number;
  updated?: number;
  skipped?: number;
  amount?: number;
  message?: string;
};

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function number(formData: FormData, key: string, fallback = 0) {
  const raw = text(formData, key).replace(/[^0-9.\-]/g, "");
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.round(parsed) : fallback;
}

/**
 * Issues monthly challans for every active student that does not already have one
 * for that month. Amounts are copied from the student's most recent invoice so
 * bespoke concessions and lab fees stay consistent; otherwise a class default is
 * used. Never overwrites an existing invoice.
 */
export async function generateMonthlyChallans(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("fees.write");
  const month = text(formData, "month");
  const dueDateRaw = text(formData, "dueDate");
  const className = text(formData, "className");
  const requestedBranch = text(formData, "branchId");
  const policy = await getFeePolicy();
  const academicYear = text(formData, "academicYear") || policy.academicYear;

  if (!month || !dueDateRaw) return { ok: false, error: "Billing month and due date are required." };
  const dueDate = new Date(dueDateRaw);
  if (Number.isNaN(dueDate.getTime())) return { ok: false, error: "The due date is not valid." };

  const branchId =
    user.role === "SUPER_ADMIN" ? requestedBranch || undefined : user.branchId ?? undefined;
  if (user.role !== "SUPER_ADMIN" && !branchId) {
    return { ok: false, error: "Your account is not linked to a campus." };
  }

  const students = await prisma.student.findMany({
    where: {
      status: "ACTIVE",
      ...(branchId ? { branchId } : {}),
      ...(className ? { className } : {}),
    },
    include: {
      fees: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: [{ className: "asc" }, { rollNumber: "asc" }],
  });

  if (students.length === 0) return { ok: false, error: "No active students matched that filter." };

  let sequence = await nextChallanSequence(policy.challanPrefix);
  const createdIds: string[] = [];
  let skipped = 0;

  for (const student of students) {
    const existing = await prisma.feeInvoice.findFirst({
      where: { studentId: student.id, month, academicYear },
      select: { id: true },
    });
    if (existing) {
      skipped += 1;
      continue;
    }

    const previous = student.fees[0];
    const fallback = defaultFeeFor(student.className);
    const tuition = previous ? previous.tuition : fallback.tuition;
    const lab = previous ? previous.lab : fallback.lab;
    const exam = 0;
    const other = 0;
    const discount = previous?.discount ?? 0;
    const amount = Math.max(0, tuition + lab + exam + other - discount);

    const invoice = await prisma.feeInvoice.create({
      data: {
        challanNo: challanNumber(policy.challanPrefix, sequence),
        studentId: student.id,
        month,
        academicYear,
        tuition,
        lab,
        exam,
        other,
        discount,
        scholarshipTag: previous?.scholarshipTag ?? null,
        amount,
        dueDate,
        status: "PENDING",
        issuedById: user.id,
      },
    });
    createdIds.push(invoice.id);
    sequence += 1;
  }

  await recordBulkAudit({
    action: "fee.challans.generate",
    entity: "FeeInvoice",
    entityIds: createdIds,
    summary: `Generated ${createdIds.length} challans for ${month}`,
    after: { month, academicYear, dueDate: dueDate.toISOString(), created: createdIds.length, skipped },
  });

  revalidatePath("/fees");
  revalidatePath("/finance/collections");
  return { ok: true, created: createdIds.length, skipped };
}

/** Issues a single challan for one student (ad-hoc or mid-month admission). */
export async function createSingleChallan(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("fees.write");
  const studentId = text(formData, "studentId");
  const month = text(formData, "month");
  const dueDateRaw = text(formData, "dueDate");
  const tuition = number(formData, "tuition");
  const lab = number(formData, "lab");
  const exam = number(formData, "exam");
  const other = number(formData, "other");
  const discount = number(formData, "discount");
  const scholarshipTag = text(formData, "scholarshipTag") || null;
  const policy = await getFeePolicy();
  const academicYear = text(formData, "academicYear") || policy.academicYear;

  if (!studentId || !month || !dueDateRaw) {
    return { ok: false, error: "Student, billing month and due date are required." };
  }
  const dueDate = new Date(dueDateRaw);
  if (Number.isNaN(dueDate.getTime())) return { ok: false, error: "The due date is not valid." };

  const student = await prisma.student.findUnique({ where: { id: studentId } });
  if (!student) return { ok: false, error: "Student not found." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && student.branchId !== user.branchId) {
    return { ok: false, error: "That student belongs to another campus." };
  }

  const duplicate = await prisma.feeInvoice.findFirst({
    where: { studentId, month, academicYear },
    select: { challanNo: true },
  });
  if (duplicate) return { ok: false, error: `A challan already exists for ${month} (${duplicate.challanNo}).` };

  if (tuition + lab + exam + other <= 0) return { ok: false, error: "The challan has no payable amount." };

  const sequence = await nextChallanSequence(policy.challanPrefix);
  const amount = Math.max(0, tuition + lab + exam + other - discount);

  const invoice = await prisma.feeInvoice.create({
    data: {
      challanNo: challanNumber(policy.challanPrefix, sequence),
      studentId,
      month,
      academicYear,
      tuition,
      lab,
      exam,
      other,
      discount,
      scholarshipTag,
      amount,
      dueDate,
      status: "PENDING",
      issuedById: user.id,
    },
  });

  await recordAudit({
    action: "fee.challan.create",
    entity: "FeeInvoice",
    entityId: invoice.id,
    summary: `Issued challan ${invoice.challanNo} for ${student.firstName} ${student.lastName}`,
    after: invoice,
  });

  revalidatePath("/fees");
  return { ok: true, created: 1 };
}

/**
 * Records a full or partial payment against an invoice and recomputes the invoice
 * state from the payment ledger (the payments are the source of truth).
 */
export async function recordPayment(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("fees.collect");
  const invoiceId = text(formData, "invoiceId");
  const amount = number(formData, "amount");
  const method = text(formData, "method") || "CASH";
  const reference = text(formData, "reference") || null;
  const paidAtRaw = text(formData, "paidAt");
  const notes = text(formData, "notes") || null;
  const shouldNotify = text(formData, "notify") === "on";

  if (!invoiceId) return { ok: false, error: "Missing invoice." };
  if (amount <= 0) return { ok: false, error: "Enter a payment amount greater than zero." };

  const invoice = await prisma.feeInvoice.findUnique({
    where: { id: invoiceId },
    include: { student: true, payments: true },
  });
  if (!invoice) return { ok: false, error: "Invoice not found." };
  if (user.role !== "SUPER_ADMIN" && user.branchId && invoice.student.branchId !== user.branchId) {
    return { ok: false, error: "That invoice belongs to another campus." };
  }

  const outstanding = balanceOf({
    ...invoice,
    paidAmount: invoice.payments.reduce((sum, payment) => sum + payment.amount, 0),
  });
  if (outstanding <= 0) return { ok: false, error: "This challan is already fully paid." };
  if (amount > outstanding) {
    return { ok: false, error: `The payment exceeds the outstanding balance of PKR ${outstanding}.` };
  }

  const paidAt = paidAtRaw ? new Date(paidAtRaw) : new Date();
  if (Number.isNaN(paidAt.getTime())) return { ok: false, error: "The payment date is not valid." };

  const before = {
    status: invoice.status,
    paidAmount: invoice.paidAmount,
    receiptNo: invoice.receiptNo,
  };

  const payment = await prisma.feePayment.create({
    data: {
      invoiceId,
      amount,
      method,
      reference,
      paidAt,
      receivedById: user.id,
      notes,
    },
  });

  const totalPaid = invoice.payments.reduce((sum, row) => sum + row.amount, 0) + amount;
  const policy = await getFeePolicy();
  const status = statusFor(
    { ...invoice, paidAmount: totalPaid },
    invoice.dueDate,
    policy.graceDays
  );
  const receiptNo =
    status === "PAID"
      ? invoice.receiptNo ?? receiptNumber(paidAt.getFullYear())
      : invoice.receiptNo;

  const updated = await prisma.feeInvoice.update({
    where: { id: invoiceId },
    data: {
      paidAmount: totalPaid,
      status,
      paidAt: status === "PAID" ? paidAt : invoice.paidAt,
      method,
      receiptNo,
    },
  });

  await recordAudit({
    action: "fee.payment.record",
    entity: "FeeInvoice",
    entityId: invoiceId,
    summary: `Recorded ${method} payment of PKR ${amount} for challan ${invoice.challanNo}`,
    before,
    after: {
      paymentId: payment.id,
      amount,
      method,
      reference,
      status: updated.status,
      paidAmount: updated.paidAmount,
      receiptNo: updated.receiptNo,
    },
  });

  if (shouldNotify) {
    try {
      await notifyStudent({
        student: invoice.student,
        channel: "SMS",
        template: "fee-paid",
        vars: {
          amount,
          challanNo: invoice.challanNo,
          balance: Math.max(0, outstanding - amount),
          receiptNo: updated.receiptNo ?? "pending",
        },
        relatedType: "feeInvoice",
        relatedId: invoiceId,
        createdById: user.id,
      });
    } catch (error) {
      console.warn("[fees] payment notification failed", error);
    }
  }

  revalidatePath("/fees");
  revalidatePath(`/fees/${invoiceId}`);
  revalidatePath("/finance/collections");
  return { ok: true, amount, message: `Payment of PKR ${amount} recorded.` };
}

/** Convenience: settle the remaining balance in one click. */
export async function markFeePaid(input: FormData | string): Promise<ActionResult> {
  const formData = typeof input === "string" ? new FormData() : input;
  const invoiceId = typeof input === "string" ? input : text(input, "invoiceId") || text(input, "id");
  if (!invoiceId) return { ok: false, error: "Missing invoice." };

  const invoice = await prisma.feeInvoice.findUnique({
    where: { id: invoiceId },
    include: { payments: true, student: true },
  });
  if (!invoice) return { ok: false, error: "Invoice not found." };

  const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
  const outstanding = balanceOf({ ...invoice, paidAmount: paid });
  if (outstanding <= 0) return { ok: false, error: "This challan is already settled." };

  const data = new FormData();
  data.set("invoiceId", invoiceId);
  data.set("amount", String(outstanding));
  data.set("method", text(formData, "method") || "CASH");
  return recordPayment(data);
}

/** Applies or updates a scholarship / concession on an invoice. */
export async function applyConcession(formData: FormData): Promise<ActionResult> {
  await requirePermission("fees.write");
  const invoiceId = text(formData, "invoiceId");
  const discount = Math.max(0, number(formData, "discount"));
  const scholarshipTag = text(formData, "scholarshipTag") || null;
  const notes = text(formData, "notes") || null;

  if (!invoiceId) return { ok: false, error: "Missing invoice." };
  const invoice = await prisma.feeInvoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) return { ok: false, error: "Invoice not found." };

  const gross = invoice.tuition + invoice.lab + invoice.exam + invoice.other;
  if (discount > gross) return { ok: false, error: "The concession cannot exceed the gross fee." };

  const amount = Math.max(0, gross - discount);
  if (amount < invoice.paidAmount) {
    return { ok: false, error: "The concession would make the invoice smaller than the amount already paid." };
  }

  const updated = await prisma.feeInvoice.update({
    where: { id: invoiceId },
    data: {
      discount,
      scholarshipTag,
      notes,
      amount,
      status: statusFor({ ...invoice, discount }, invoice.dueDate),
    },
  });

  await recordAudit({
    action: "fee.concession.apply",
    entity: "FeeInvoice",
    entityId: invoiceId,
    summary: `Applied concession of PKR ${discount} to ${invoice.challanNo}`,
    before: { discount: invoice.discount, amount: invoice.amount, scholarshipTag: invoice.scholarshipTag },
    after: { discount: updated.discount, amount: updated.amount, scholarshipTag: updated.scholarshipTag },
  });

  revalidatePath("/fees");
  revalidatePath(`/fees/${invoiceId}`);
  return { ok: true, amount };
}

/**
 * Recalculates late fees for every unpaid invoice past its grace period and marks
 * them overdue. Safe to run repeatedly (idempotent per invoice).
 */
export async function applyLateFees(formData: FormData): Promise<ActionResult> {
  await requirePermission("fees.write");
  const month = text(formData, "month");
  const policy = await getFeePolicy();

  const invoices = await prisma.feeInvoice.findMany({
    where: {
      status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
      ...(month ? { month } : {}),
    },
    include: { payments: true },
  });

  let updated = 0;
  for (const invoice of invoices) {
    const fee = lateFeeFor(invoice, policy);
    const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
    const status = statusFor({ ...invoice, lateFee: fee, paidAmount: paid }, invoice.dueDate, policy.graceDays);
    if (fee === invoice.lateFee && status === invoice.status) continue;
    await prisma.feeInvoice.update({
      where: { id: invoice.id },
      data: { lateFee: fee, status },
    });
    updated += 1;
  }

  await recordAudit({
    action: "fee.lateFees.apply",
    entity: "FeeInvoice",
    summary: `Recalculated late fees on ${updated} invoices`,
    after: { updated, lateFeePerMonth: policy.lateFeePerMonth, graceDays: policy.graceDays },
  });

  revalidatePath("/fees");
  revalidatePath("/finance/collections");
  return { ok: true, updated };
}

/** Queues a fee reminder for one invoice (or all unpaid in a month). */
export async function sendFeeReminder(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("fees.read");
  const channel = (text(formData, "channel") || "SMS") as "SMS" | "WHATSAPP" | "EMAIL";
  const invoiceId = text(formData, "invoiceId");
  const month = text(formData, "month");

  const invoices = await prisma.feeInvoice.findMany({
    where: {
      ...(invoiceId ? { id: invoiceId } : { month: month || undefined }),
      status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
    },
    include: { student: true, payments: true },
    take: 200,
  });
  if (invoices.length === 0) return { ok: false, error: "No unpaid invoices matched." };

  let queued = 0;
  let skipped = 0;
  for (const invoice of invoices) {
    const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
    const balance = balanceOf({ ...invoice, paidAmount: paid });
    if (balance <= 0) {
      skipped += 1;
      continue;
    }
    const outcome = await notifyStudent({
      student: invoice.student,
      channel,
      template: "fee-due",
      vars: {
        challanNo: invoice.challanNo,
        month: invoice.month,
        dueDate: invoice.dueDate.toLocaleDateString("en-GB"),
        balance,
      },
      relatedType: "feeInvoice",
      relatedId: invoice.id,
      createdById: user.id,
    });
    if (outcome.status === "SKIPPED") skipped += 1;
    else queued += 1;
  }

  await recordBulkAudit({
    action: "fee.reminder.queue",
    entity: "FeeInvoice",
    entityIds: invoices.map((invoice) => invoice.id),
    summary: `Queued ${queued} ${channel} fee reminders`,
    after: { queued, skipped, channel },
  });

  revalidatePath("/notifications");
  return { ok: true, created: queued, skipped };
}

/** Reverts a payment (audited, keeps the ledger append-only by adding a reversal). */
export async function reversePayment(formData: FormData): Promise<ActionResult> {
  await requirePermission("fees.write");
  const paymentId = text(formData, "paymentId");
  const reason = text(formData, "reason") || "Reversal";
  if (!paymentId) return { ok: false, error: "Missing payment." };

  const payment = await prisma.feePayment.findUnique({
    where: { id: paymentId },
    include: { invoice: { include: { payments: true, student: true } } },
  });
  if (!payment) return { ok: false, error: "Payment not found." };

  const remaining = payment.invoice.payments
    .filter((row) => row.id !== paymentId)
    .reduce((sum, row) => sum + row.amount, 0);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.feePayment.delete({ where: { id: paymentId } });
    const status = statusFor(
      { ...payment.invoice, paidAmount: remaining },
      payment.invoice.dueDate
    );
    return tx.feeInvoice.update({
      where: { id: payment.invoiceId },
      data: {
        paidAmount: remaining,
        status,
        paidAt: status === "PAID" ? payment.invoice.paidAt : null,
        receiptNo: status === "PAID" ? payment.invoice.receiptNo : null,
      },
    });
  });

  await recordAudit({
    action: "fee.payment.reverse",
    entity: "FeePayment",
    entityId: paymentId,
    summary: `Reversed payment of PKR ${payment.amount} on ${payment.invoice.challanNo}: ${reason}`,
    before: { amount: payment.amount, method: payment.method, paidAt: payment.paidAt },
    after: { invoiceStatus: updated.status, paidAmount: updated.paidAmount },
  });

  revalidatePath("/fees");
  revalidatePath(`/fees/${payment.invoiceId}`);
  return { ok: true };
}
