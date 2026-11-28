import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { getCollectionReport } from "@/lib/fees";
import { getFeePolicy } from "@/lib/settings";
import { formatPKR, formatDate } from "@/lib/utils";
import { PageHeader, SectionCard, EmptyState, StatusPill } from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { PrintButton } from "@/components/dashboard/print-button";
import { Wallet, TrendingUp, AlertCircle, Percent, Download, Users } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Collection reports | SES Portal" };

function isoDate(value: string | undefined, fallback: Date) {
  if (!value) return fallback.toISOString().slice(0, 10);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback.toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

export default async function CollectionsPage({
  searchParams,
}: {
  searchParams: { from?: string; to?: string; branchId?: string };
}) {
  const user = await requirePermission("fees.reports");
  const scope = branchScope(user);
  const policy = await getFeePolicy();

  const now = new Date();
  const from = new Date(isoDate(searchParams.from, new Date(now.getFullYear(), now.getMonth() - 5, 1)));
  const to = new Date(isoDate(searchParams.to, now));
  to.setHours(23, 59, 59, 999);

  const branchId =
    user.role === "SUPER_ADMIN" ? searchParams.branchId ?? "" : user.branchId ?? "";

  const [report, branches, invoices, defaulters, branchTotals] = await Promise.all([
    getCollectionReport({ from, to, branchId: branchId || undefined }),
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
    prisma.feeInvoice.findMany({
      where: {
        ...(branchId ? { student: { branchId } } : scope.branchId ? { student: { branchId: scope.branchId } } : {}),
      },
      select: {
        month: true,
        tuition: true,
        lab: true,
        exam: true,
        other: true,
        discount: true,
        lateFee: true,
        paidAmount: true,
        status: true,
        dueDate: true,
      },
    }),
    prisma.feeInvoice.findMany({
      where: {
        status: { in: ["OVERDUE", "PARTIAL", "PENDING"] },
        ...(branchId ? { student: { branchId } } : scope.branchId ? { student: { branchId: scope.branchId } } : {}),
      },
      include: { student: { include: { branch: true } } },
      orderBy: { dueDate: "asc" },
      take: 12,
    }),
    prisma.student.groupBy({
      by: ["branchId"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
    }),
  ]);

  const monthKeys = [...new Set(invoices.map((invoice) => invoice.month))];
  const months = monthKeys
    .map((month) => {
      const rows = invoices.filter((invoice) => invoice.month === month);
      const billed = rows.reduce(
        (sum, row) => sum + row.tuition + row.lab + row.exam + row.other - row.discount + row.lateFee,
        0
      );
      const collected = rows.reduce((sum, row) => sum + row.paidAmount, 0);
      return {
        month,
        billed,
        collected,
        outstanding: Math.max(0, billed - collected),
        count: rows.length,
        rate: billed > 0 ? Math.round((collected / billed) * 100) : 0,
      };
    })
    .sort((a, b) => {
      const dateA = new Date(`${a.month} 01`).getTime();
      const dateB = new Date(`${b.month} 01`).getTime();
      return (Number.isNaN(dateA) ? 0 : dateA) - (Number.isNaN(dateB) ? 0 : dateB);
    });

  const totalBilled = months.reduce((sum, month) => sum + month.billed, 0);
  const totalCollected = months.reduce((sum, month) => sum + month.collected, 0);
  const outstanding = Math.max(0, totalBilled - totalCollected);
  const rate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;
  const maxBar = Math.max(1, ...months.map((month) => month.billed));
  const branchNames = new Map(branches.map((branch) => [branch.id, branch.name]));
  const studentCounts = new Map(branchTotals.map((row) => [row.branchId, row._count._all]));

  const exportQuery = new URLSearchParams({
    format: "xlsx",
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    ...(branchId ? { branchId } : {}),
  }).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Monthly collection report"
        description="Billed versus collected per billing cycle, payment-method mix and the highest-priority defaulters."
        actions={
          <>
            <a
              href={`/api/export/fees?${exportQuery}`}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" /> Export fees
            </a>
            <a
              href={`/api/export/payments?${exportQuery}`}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" /> Export payments
            </a>
            <PrintButton label="Print report" />
          </>
        }
      />

      <form method="GET" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">From</span>
          <input
            type="date"
            name="from"
            defaultValue={from.toISOString().slice(0, 10)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">To</span>
          <input
            type="date"
            name="to"
            defaultValue={to.toISOString().slice(0, 10)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        {user.role === "SUPER_ADMIN" && (
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Campus</span>
            <select name="branchId" defaultValue={branchId} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">All campuses</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          Apply window
        </button>
        <p className="ml-auto text-xs text-slate-500">
          Payments received {formatDate(from)} → {formatDate(to)}
        </p>
      </form>

      <StatGrid
        items={[
          { label: "Total billed", value: formatPKR(totalBilled), hint: `${invoices.length} invoices`, icon: Wallet, tone: "navy" },
          { label: "Collected in window", value: formatPKR(report.total), hint: `${report.count} receipts`, icon: TrendingUp, tone: "emerald" },
          { label: "Outstanding", value: formatPKR(outstanding), hint: "Across all billing cycles", icon: AlertCircle, tone: "gold" },
          { label: "Recovery rate", value: `${rate}%`, progress: rate, hint: `Late fee PKR ${policy.lateFeePerMonth}/month`, icon: Percent, tone: "royal" },
        ]}
      />

      <SectionCard title="Billing cycle performance" description="Billed against collected for every month on record.">
        {months.length === 0 ? (
          <EmptyState title="No invoices in this window" description="Generate monthly challans to start tracking collection." />
        ) : (
          <div className="space-y-4">
            {months.map((month) => (
              <div key={month.month}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-navy">{month.month}</p>
                  <p className="font-mono text-xs text-slate-500">
                    {formatPKR(month.collected)} / {formatPKR(month.billed)} • {month.rate}% • {month.count} invoices
                  </p>
                </div>
                <div className="relative h-6 overflow-hidden rounded-lg bg-slate-100">
                  <div
                    className="absolute inset-y-0 left-0 rounded-lg bg-slate-200"
                    style={{ width: `${(month.billed / maxBar) * 100}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-500"
                    style={{ width: `${(month.collected / maxBar) * 100}%` }}
                  />
                  <div className="absolute inset-0 flex items-center justify-between px-2 text-[10px] font-bold uppercase tracking-wide">
                    <span className="text-slate-700">Collected</span>
                    <span className="text-slate-500">{formatPKR(month.outstanding)} pending</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Payment method mix" description="Receipts grouped by the method used.">
          {Object.keys(report.byMethod).length === 0 ? (
            <EmptyState title="No receipts in this window" />
          ) : (
            <ul className="space-y-2">
              {Object.entries(report.byMethod)
                .sort((a, b) => b[1] - a[1])
                .map(([method, amount]) => {
                  const share = report.total > 0 ? Math.round((amount / report.total) * 100) : 0;
                  return (
                    <li key={method}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">{method}</span>
                        <span className="font-mono text-slate-600">
                          {formatPKR(amount)} • {share}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-cyan-500" style={{ width: `${share}%` }} />
                      </div>
                    </li>
                  );
                })}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Enrolment by campus" description="Active students used as the billing base.">
          <ul className="space-y-2">
            {branches
              .filter((branch) => studentCounts.has(branch.id))
              .map((branch) => (
                <li key={branch.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                  <span className="text-sm text-slate-700">{branchNames.get(branch.id)}</span>
                  <span className="font-mono text-xs text-slate-600">{studentCounts.get(branch.id)} students</span>
                </li>
              ))}
            {studentCounts.size === 0 && <EmptyState title="No active students" />}
          </ul>
        </SectionCard>
      </div>

      <SectionCard
        title="Priority follow-ups"
        description="Oldest unpaid challans that need a call or a reminder."
        padded={false}
      >
        {defaulters.length === 0 ? (
          <EmptyState title="Nothing outstanding" description="Every invoice on record is settled." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Challan</th>
                  <th className="px-5 py-3">Month</th>
                  <th className="px-5 py-3">Due</th>
                  <th className="px-5 py-3 text-right">Balance</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {defaulters.map((invoice) => {
                  const net =
                    invoice.tuition + invoice.lab + invoice.exam + invoice.other - invoice.discount + invoice.lateFee;
                  return (
                    <tr key={invoice.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <p className="font-medium text-navy">
                          {invoice.student.firstName} {invoice.student.lastName}
                        </p>
                        <p className="flex items-center gap-1 text-[11px] text-slate-500">
                          <Users className="h-3 w-3" /> {invoice.student.guardianPhone}
                        </p>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600">{invoice.challanNo}</td>
                      <td className="px-5 py-3 text-xs text-slate-600">{invoice.month}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{formatDate(invoice.dueDate)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-rose-700">
                        {formatPKR(Math.max(0, net - invoice.paidAmount))}
                      </td>
                      <td className="px-5 py-3">
                        <StatusPill status={invoice.status} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Link href={`/fees/${invoice.id}`} className="text-xs font-semibold text-royal hover:underline">
                          Collect
                        </Link>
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
