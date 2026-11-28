import { prisma } from "@/lib/db";
import { getFeePolicy, type FeePolicy } from "@/lib/settings";

/**
 * Fee arithmetic shared by the ledger, challans, receipts and reports.
 * All amounts are integers (PKR, no paisa) to avoid floating point drift.
 */

export type InvoiceAmounts = {
  tuition: number;
  lab: number;
  exam: number;
  other: number;
  discount: number;
  lateFee: number;
  amount: number;
  paidAmount: number;
};

export function grossAmount(invoice: InvoiceAmounts) {
  return invoice.tuition + invoice.lab + invoice.exam + invoice.other;
}

export function netAmount(invoice: InvoiceAmounts) {
  return Math.max(0, grossAmount(invoice) - invoice.discount + invoice.lateFee);
}

export function balanceOf(invoice: InvoiceAmounts) {
  return Math.max(0, netAmount(invoice) - invoice.paidAmount);
}

export function statusFor(invoice: InvoiceAmounts, dueDate: Date, graceDays = 0): string {
  const net = netAmount(invoice);
  const paid = invoice.paidAmount;
  if (paid >= net && net > 0) return "PAID";
  if (paid > 0) return "PARTIAL";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);
  if (today.getTime() > due.getTime() + graceDays * 86_400_000) return "OVERDUE";
  return "PENDING";
}

/** Late fee for a single invoice, capped at 3 months late. */
export function lateFeeFor(invoice: { dueDate: Date }, policy: FeePolicy, now = new Date()) {
  const due = new Date(invoice.dueDate);
  due.setHours(0, 0, 0, 0);
  const graceEnd = due.getTime() + policy.graceDays * 86_400_000;
  if (now.getTime() <= graceEnd) return 0;
  const lateDays = Math.floor((now.getTime() - graceEnd) / 86_400_000);
  const months = Math.min(3, Math.max(1, Math.ceil(lateDays / 30)));
  return policy.lateFeePerMonth * months;
}

export function challanNumber(prefix: string, sequence: number, year = new Date().getFullYear()) {
  return `${prefix}-${year}-${String(sequence).padStart(5, "0")}`;
}

export function receiptNumber(year = new Date().getFullYear()) {
  const random = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `RCT-${year}-${random}`;
}

export function monthLabel(date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(date);
}

/** Parses "November-2026", "November 2026" or an ISO date into a Date. */
export function parseMonthLabel(label: string): Date | null {
  const cleaned = label.replace(/[-_]/g, " ").trim();
  const direct = new Date(`${cleaned} 01`);
  if (!Number.isNaN(direct.getTime())) return direct;
  const parsed = new Date(cleaned);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export type LedgerRow = {
  id: string;
  challanNo: string;
  month: string;
  academicYear: string;
  amount: number;
  paid: number;
  balance: number;
  status: string;
  dueDate: Date;
};

export type StudentLedger = {
  studentId: string;
  billed: number;
  paid: number;
  outstanding: number;
  overdue: number;
  invoices: LedgerRow[];
};

export async function getStudentLedger(studentId: string): Promise<StudentLedger> {
  const invoices = await prisma.feeInvoice.findMany({
    where: { studentId },
    orderBy: { dueDate: "asc" },
    include: { payments: { orderBy: { paidAt: "asc" } } },
  });

  let billed = 0;
  let paid = 0;
  let overdue = 0;
  const rows: LedgerRow[] = [];

  for (const invoice of invoices) {
    const net = netAmount(invoice);
    const paidOnInvoice =
      invoice.paidAmount || invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
    const balance = Math.max(0, net - paidOnInvoice);
    billed += net;
    paid += paidOnInvoice;
    if (invoice.status === "OVERDUE") overdue += balance;
    rows.push({
      id: invoice.id,
      challanNo: invoice.challanNo,
      month: invoice.month,
      academicYear: invoice.academicYear,
      amount: net,
      paid: paidOnInvoice,
      balance,
      status: invoice.status,
      dueDate: invoice.dueDate,
    });
  }

  return {
    studentId,
    billed,
    paid,
    outstanding: Math.max(0, billed - paid),
    overdue,
    invoices: rows,
  };
}

export type CollectionBucket = { month: string; collected: number; count: number };

export async function getCollectionReport(options: {
  from?: Date;
  to?: Date;
  branchId?: string;
}): Promise<{ total: number; count: number; buckets: CollectionBucket[]; byMethod: Record<string, number> }> {
  const payments = await prisma.feePayment.findMany({
    where: {
      ...(options.from || options.to
        ? {
            paidAt: {
              ...(options.from ? { gte: options.from } : {}),
              ...(options.to ? { lte: options.to } : {}),
            },
          }
        : {}),
      ...(options.branchId ? { invoice: { student: { branchId: options.branchId } } } : {}),
    },
    include: { invoice: { select: { month: true } } },
    orderBy: { paidAt: "asc" },
  });

  const buckets = new Map<string, CollectionBucket>();
  const byMethod: Record<string, number> = {};
  let total = 0;

  for (const payment of payments) {
    total += payment.amount;
    byMethod[payment.method] = (byMethod[payment.method] ?? 0) + payment.amount;
    const key = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(
      payment.paidAt
    );
    const bucket = buckets.get(key) ?? { month: key, collected: 0, count: 0 };
    bucket.collected += payment.amount;
    bucket.count += 1;
    buckets.set(key, bucket);
  }

  return {
    total,
    count: payments.length,
    buckets: [...buckets.values()],
    byMethod,
  };
}

/** Effective fee policy with a safe fallback for pure rendering contexts. */
export async function feePolicy() {
  return getFeePolicy();
}

/**
 * Default monthly fee by class stage. Used only when a student has no previous
 * invoice to copy from — staff can always override the amounts per invoice.
 */
const FEE_TABLE: { test: (className: string) => boolean; tuition: number; lab: number }[] = [
  { test: (name) => name.includes("10") || name.includes("Matric"), tuition: 8500, lab: 800 },
  { test: (name) => name.includes("9"), tuition: 8000, lab: 800 },
  { test: (name) => name.includes("8"), tuition: 7200, lab: 800 },
  { test: (name) => name.includes("F.Sc") || name.includes("ICS") || name.includes("I.Com") || name.includes("F.A"), tuition: 9500, lab: 1000 },
  { test: (name) => name.includes("5") || name.includes("6") || name.includes("7"), tuition: 6200, lab: 0 },
  { test: (name) => name.includes("3") || name.includes("4"), tuition: 5800, lab: 0 },
  { test: (name) => name.includes("1") || name.includes("2"), tuition: 5500, lab: 0 },
  { test: (name) => name.includes("KG"), tuition: 5200, lab: 0 },
  { test: () => true, tuition: 4800, lab: 0 },
];

export function defaultFeeFor(className: string) {
  const row = FEE_TABLE.find((entry) => entry.test(className)) ?? FEE_TABLE[FEE_TABLE.length - 1];
  return { tuition: row.tuition, lab: row.lab };
}

/** Next sequential challan number for the current academic year. */
export async function nextChallanSequence(prefix: string, year = new Date().getFullYear()) {
  const last = await prisma.feeInvoice.findFirst({
    where: { challanNo: { startsWith: `${prefix}-${year}-` } },
    orderBy: { challanNo: "desc" },
    select: { challanNo: true },
  });
  if (!last) return 1;
  const parsed = Number(last.challanNo.split("-").pop());
  return Number.isFinite(parsed) ? parsed + 1 : 1;
}

