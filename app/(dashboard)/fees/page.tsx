import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { formatPKR, formatDate, cn } from "@/lib/utils";
import { PageHeader, SectionCard, EmptyState, StatusPill, HeaderLink } from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import {
  generateMonthlyChallans,
  applyLateFees,
  recordPayment,
  sendFeeReminder,
} from "@/app/actions/fees";
import { monthLabel } from "@/lib/fees";
import {
  Wallet,
  AlertCircle,
  FileText,
  Plus,
  Sparkles,
  Printer,
  BookOpen,
  Download,
  Send,
} from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fee Management & Recovery — SES Portal" };

export default async function FeesPage({
  searchParams,
}: {
  searchParams: { month?: string; status?: string; branchId?: string; className?: string; q?: string };
}) {
  const user = await requirePermission("fees.read");
  const scope = branchScope(user);
  const canWrite = can(user.role, "fees.write");
  const canCollect = can(user.role, "fees.collect");

  const monthFilter = searchParams.month?.trim() ?? "";
  const statusFilter = searchParams.status ?? "";
  const classFilter = searchParams.className ?? "";
  const search = searchParams.q?.trim() ?? "";
  const branchFilter = user.role === "SUPER_ADMIN" ? searchParams.branchId ?? "" : "";

  const branchWhere = branchFilter
    ? { student: { branchId: branchFilter } }
    : scope.branchId
    ? { student: { branchId: scope.branchId } }
    : {};

  const where = {
    ...branchWhere,
    ...(monthFilter ? { month: { contains: monthFilter } } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(classFilter ? { student: { ...(branchFilter || scope.branchId ? { branchId: branchFilter || scope.branchId! } : {}), className: classFilter } } : {}),
    ...(search
      ? {
          OR: [
            { challanNo: { contains: search } },
            { student: { firstName: { contains: search } } },
            { student: { lastName: { contains: search } } },
            { student: { rollNumber: { contains: search } } },
          ],
        }
      : {}),
  };

  const [invoices, branches, classes, allInvoices] = await Promise.all([
    prisma.feeInvoice.findMany({
      where,
      include: { student: { include: { branch: true } }, payments: true },
      orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
      take: 150,
    }),
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
    prisma.student.findMany({
      where: { status: "ACTIVE", ...scope },
      select: { className: true },
      distinct: ["className"],
      orderBy: { className: "asc" },
    }),
    prisma.feeInvoice.findMany({
      where: branchWhere,
      select: { amount: true, discount: true, lateFee: true, paidAmount: true, status: true, tuition: true, lab: true, exam: true, other: true },
    }),
  ]);

  const totals = allInvoices.reduce(
    (acc, invoice) => {
      const net = invoice.tuition + invoice.lab + invoice.exam + invoice.other - invoice.discount + invoice.lateFee;
      const paid = invoice.paidAmount;
      acc.billed += net;
      acc.paid += paid;
      if (invoice.status === "OVERDUE") acc.overdue += Math.max(0, net - paid);
      return acc;
    },
    { billed: 0, paid: 0, overdue: 0 }
  );
  const outstanding = Math.max(0, totals.billed - totals.paid);
  const recovery = totals.billed > 0 ? Math.round((totals.paid / totals.billed) * 100) : 0;

  const stats = [
    {
      label: "Total billed",
      value: formatPKR(totals.billed),
      hint: `${allInvoices.length} invoices`,
      icon: FileText,
      tone: "navy" as const,
    },
    {
      label: "Collected",
      value: formatPKR(totals.paid),
      hint: `${recovery}% recovery rate`,
      progress: recovery,
      icon: Wallet,
      tone: "emerald" as const,
    },
    {
      label: "Outstanding",
      value: formatPKR(outstanding),
      hint: "Unpaid and partially paid challans",
      icon: AlertCircle,
      tone: "gold" as const,
    },
    {
      label: "Overdue",
      value: formatPKR(totals.overdue),
      hint: "Past the grace period",
      icon: AlertCircle,
      tone: "rose" as const,
    },
  ];

  const exportQuery = new URLSearchParams({
    format: "xlsx",
    ...(branchFilter ? { branchId: branchFilter } : {}),
    ...(monthFilter ? { month: monthFilter } : {}),
  }).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Fees, challans & recovery"
        description="Issue monthly challans, record full or partial payments, apply concessions and track every rupee against a student ledger."
        actions={
          <>
            {canWrite && (
              <HeaderLink href="/fees/new" tone="gold">
                <Plus className="h-4 w-4" /> New challan
              </HeaderLink>
            )}
            <HeaderLink href="/finance/collections" tone="outline">
              Collection reports
            </HeaderLink>
            <HeaderLink href={`/bulk/print/challans${monthFilter ? `?month=${encodeURIComponent(monthFilter)}` : ""}`} tone="outline">
              <Printer className="h-4 w-4" /> Batch print
            </HeaderLink>
          </>
        }
      />

      <StatGrid items={stats} />

      <div className="grid gap-6 lg:grid-cols-12">
        {canWrite && (
          <SectionCard
            className="lg:col-span-5"
            title="Generate monthly challans"
            description="Creates one challan per active student that does not already have one for that month."
          >
            <form
              action={async (formData) => {
                "use server";
                const result = await generateMonthlyChallans(formData);
                flashResult(
                  "/fees",
                  result,
                  `${result.created ?? 0} challans created, ${result.skipped ?? 0} already existed`
                );
              }}
              className="space-y-3"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Billing month
                  </span>
                  <input
                    name="month"
                    defaultValue={monthFilter || monthLabel()}
                    required
                    placeholder="November 2026"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Due date
                  </span>
                  <input
                    type="date"
                    name="dueDate"
                    required
                    defaultValue={new Date(new Date().getFullYear(), new Date().getMonth(), 10)
                      .toISOString()
                      .slice(0, 10)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Class (optional)
                  </span>
                  <select name="className" defaultValue={classFilter} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="">All classes</option>
                    {classes.map((row) => (
                      <option key={row.className} value={row.className}>
                        {row.className}
                      </option>
                    ))}
                  </select>
                </label>
                {user.role === "SUPER_ADMIN" && (
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Campus
                    </span>
                    <select name="branchId" defaultValue={branchFilter} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                      <option value="">All campuses</option>
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <SubmitButton pendingLabel="Generating…">
                <Sparkles className="h-4 w-4" /> Generate challans
              </SubmitButton>
            </form>

            <form
              action={async (formData) => {
                "use server";
                const result = await applyLateFees(formData);
                flashResult("/fees", result, `${result.updated ?? 0} invoices re-priced with late fees`);
              }}
              className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4"
            >
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Late fee run (month)
                </span>
                <input
                  name="month"
                  defaultValue={monthFilter}
                  placeholder="All months"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <SubmitButton variant="outline" pendingLabel="Calculating…">
                Recalculate late fees
              </SubmitButton>
            </form>
          </SectionCard>
        )}

        <SectionCard
          className={canWrite ? "lg:col-span-7" : "lg:col-span-12"}
          title="Filter the ledger"
          description="Narrow the voucher list by status, month, class or student."
        >
          <form method="GET" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Search</span>
              <input
                name="q"
                defaultValue={search}
                placeholder="Challan, name or roll"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</span>
              <select name="status" defaultValue={statusFilter} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">All statuses</option>
                <option value="PAID">Paid</option>
                <option value="PARTIAL">Partial</option>
                <option value="PENDING">Pending</option>
                <option value="OVERDUE">Overdue</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Month</span>
              <input
                name="month"
                defaultValue={monthFilter}
                placeholder="e.g. October"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Class</span>
              <select name="className" defaultValue={classFilter} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">All classes</option>
                {classes.map((row) => (
                  <option key={row.className} value={row.className}>
                    {row.className}
                  </option>
                ))}
              </select>
            </label>
            {user.role === "SUPER_ADMIN" && (
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Campus</span>
                <select name="branchId" defaultValue={branchFilter} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="">All campuses</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex items-end gap-2">
              <button type="submit" className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                Apply
              </button>
              <Link href="/fees" className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">
                Reset
              </Link>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 text-xs">
            <span className="font-semibold uppercase tracking-wide text-slate-500">Export</span>
            <a
              href={`/api/export/fees?${exportQuery}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Excel
            </a>
            <a
              href={`/api/export/fees?${exportQuery.replace("xlsx", "csv")}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </a>
            <a
              href={`/api/export/payments?${exportQuery.replace("xlsx", "csv")}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Payments
            </a>
          </div>

          {canWrite && (
            <form
              action={async (formData) => {
                "use server";
                const result = await sendFeeReminder(formData);
                flashResult("/fees", result, `${result.created ?? 0} reminders queued`);
              }}
              className="mt-3 flex flex-wrap items-end gap-2"
            >
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Reminder month
                </span>
                <input
                  name="month"
                  defaultValue={monthFilter}
                  placeholder="All unpaid"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Channel</span>
                <select name="channel" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="SMS">SMS</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="EMAIL">Email</option>
                </select>
              </label>
              <SubmitButton variant="outline" pendingLabel="Queueing…">
                <Send className="h-3.5 w-3.5" /> Queue reminders
              </SubmitButton>
            </form>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Fee voucher ledger" description={`${invoices.length} invoices in the current view`} padded={false}>
        {invoices.length === 0 ? (
          <EmptyState
            title="No fee invoices found"
            description="Adjust the filters, or generate monthly challans for the active student roster."
            action={canWrite ? <HeaderLink href="/fees/new" tone="navy">Issue a challan</HeaderLink> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Challan</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Month</th>
                  <th className="px-4 py-3 text-right">Net</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((invoice) => {
                  const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
                  const net =
                    invoice.tuition + invoice.lab + invoice.exam + invoice.other - invoice.discount + invoice.lateFee;
                  const balance = Math.max(0, net - paid);
                  return (
                    <tr key={invoice.id} className="align-top hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-semibold text-navy">{invoice.challanNo}</p>
                        {invoice.receiptNo && (
                          <p className="font-mono text-[10px] text-emerald-600">{invoice.receiptNo}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Link href={`/students/${invoice.studentId}`} className="text-sm font-medium text-navy hover:text-cyan-600">
                          {invoice.student.firstName} {invoice.student.lastName}
                        </Link>
                        <p className="text-[11px] text-slate-500">
                          Roll {invoice.student.rollNumber} • {invoice.student.className} {invoice.student.section}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{invoice.month}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-navy">{formatPKR(net)}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700">{formatPKR(paid)}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-rose-700">
                        {formatPKR(balance)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDate(invoice.dueDate)}</td>
                      <td className="px-4 py-3">
                        <StatusPill status={invoice.status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Link
                            href={`/fees/${invoice.id}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3 w-3" /> Challan
                          </Link>
                          <Link
                            href={`/fees/ledger/${invoice.studentId}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <BookOpen className="h-3 w-3" /> Ledger
                          </Link>
                          {canCollect && balance > 0 && (
                            <details className="relative">
                              <summary className="cursor-pointer list-none rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700">
                                Collect
                              </summary>
                              <form
                                action={async (formData) => {
                                  "use server";
                                  const result = await recordPayment(formData);
                                  flashResult("/fees", result, result.message ?? "Payment recorded");
                                }}
                                className={cn(
                                  "mt-2 w-56 space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg",
                                  "absolute right-0 z-10"
                                )}
                              >
                                <input type="hidden" name="invoiceId" value={invoice.id} />
                                <label className="block">
                                  <span className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-500">Amount</span>
                                  <input
                                    name="amount"
                                    type="number"
                                    min="1"
                                    max={balance}
                                    defaultValue={balance}
                                    required
                                    className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                  />
                                </label>
                                <label className="block">
                                  <span className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-500">Method</span>
                                  <select name="method" className="w-full rounded border border-slate-300 px-2 py-1 text-xs">
                                    <option value="CASH">Cash</option>
                                    <option value="BANK">Bank transfer</option>
                                    <option value="CHEQUE">Cheque</option>
                                    <option value="ONLINE">Online / 1Link</option>
                                  </select>
                                </label>
                                <label className="block">
                                  <span className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-500">Reference</span>
                                  <input name="reference" placeholder="Optional" className="w-full rounded border border-slate-300 px-2 py-1 text-xs" />
                                </label>
                                <label className="flex items-center gap-1.5 text-[10px] text-slate-600">
                                  <input type="checkbox" name="notify" defaultChecked className="h-3 w-3" /> Notify guardian
                                </label>
                                <SubmitButton variant="success" size="sm" className="w-full" pendingLabel="Saving…">
                                  Record payment
                                </SubmitButton>
                              </form>
                            </details>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
