import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { generatePayroll, markPayrollPaid, updatePayroll } from "@/app/actions/staff";
import {
  PageHeader,
  SectionCard,
  EmptyState,
  StatusPill,
  HeaderLink,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { formatDate, formatPKR } from "@/lib/utils";
import { CheckCircle2, Clock, Coins, Download, Sparkles } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Staff Payroll & Disbursements | SES Portal" };

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function StaffPayrollPage({
  searchParams,
}: {
  searchParams: { month?: string; year?: string; status?: string };
}) {
  const user = await requirePermission("staff.payroll");
  const scope = branchScope(user);

  const now = new Date();
  const monthFilter = searchParams.month?.trim() ?? "";
  const yearFilter = searchParams.year?.trim() ?? "";
  const statusFilter = searchParams.status?.trim() ?? "";

  const payrolls = await prisma.payroll.findMany({
    where: {
      ...(monthFilter ? { month: { contains: monthFilter } } : {}),
      ...(yearFilter ? { year: yearFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(scope.branchId ? { staff: { branchId: scope.branchId } } : {}),
    },
    include: {
      staff: { select: { id: true, firstName: true, lastName: true, employeeNo: true, designation: true } },
    },
    orderBy: [{ year: "desc" }, { month: "desc" }, { staff: { employeeNo: "asc" } }],
  });

  const totalNet = payrolls.reduce((sum, p) => sum + p.net, 0);
  const paidNet = payrolls.filter((p) => p.status === "PAID").reduce((sum, p) => sum + p.net, 0);
  const pendingNet = Math.max(0, totalNet - paidNet);
  const paidCount = payrolls.filter((p) => p.status === "PAID").length;

  const stats = [
    { label: "Payroll Entries", value: String(payrolls.length), hint: `${paidCount} paid`, icon: Coins, tone: "navy" as const },
    { label: "Total Net Payable", value: formatPKR(totalNet), icon: Coins, tone: "royal" as const },
    { label: "Disbursed", value: formatPKR(paidNet), icon: CheckCircle2, tone: "emerald" as const },
    { label: "Pending Disbursement", value: formatPKR(pendingNet), icon: Clock, tone: pendingNet > 0 ? ("gold" as const) : ("slate" as const) },
  ];

  async function generateAction(formData: FormData) {
    "use server";
    const result = await generatePayroll(formData);
    const msg = result.count === 0 ? "Payroll already exists for all active staff in that period." : `Generated ${result.count} payroll slip(s).`;
    flashResult("/staff/payroll", result, msg);
  }

  async function updateAction(formData: FormData) {
    "use server";
    const result = await updatePayroll(formData);
    flashResult("/staff/payroll", result, "Payroll amounts updated.");
  }

  async function payAction(formData: FormData) {
    "use server";
    const result = await markPayrollPaid(formData);
    flashResult("/staff/payroll", result, "Payroll marked as paid.");
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Finance & HR"
        title="Staff Payroll & Salary Slips"
        description="Generate monthly payroll runs for active staff, adjust allowances/deductions, and record salary disbursements."
        actions={
          <>
            <HeaderLink href="/staff" tone="outline">Staff Directory</HeaderLink>
            {can(user.role, "bulk.read") && (
              <a
                href={`/api/export/payroll?format=csv${monthFilter ? `&month=${encodeURIComponent(monthFilter)}` : ""}${yearFilter ? `&year=${encodeURIComponent(yearFilter)}` : ""}`}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" /> Export CSV
              </a>
            )}
          </>
        }
      />

      <StatGrid items={stats} />

      <div className="grid gap-6 lg:grid-cols-12">
        <SectionCard title="Generate Monthly Payroll" className="lg:col-span-5">
          <form action={generateAction} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Month</label>
              <select name="month" defaultValue={MONTHS[now.getMonth()]} className={inputClass}>
                {MONTHS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Year</label>
              <input name="year" defaultValue={String(now.getFullYear())} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Default Allowances (PKR)</label>
              <input name="allowances" type="number" min={0} defaultValue={0} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Default Deductions (PKR)</label>
              <input name="deductions" type="number" min={0} defaultValue={0} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton variant="gold" pendingLabel="Generating…" className="w-full">
                <Sparkles className="h-4 w-4" /> Generate Missing Slips
              </SubmitButton>
            </div>
          </form>
        </SectionCard>

        <SectionCard title="Filter Payroll Ledger" className="lg:col-span-7">
          <form method="GET" className="grid gap-3 sm:grid-cols-3 items-end">
            <div>
              <label className={labelClass}>Month</label>
              <input name="month" defaultValue={monthFilter} placeholder="e.g. November" className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Year</label>
              <input name="year" defaultValue={yearFilter} placeholder="e.g. 2026" className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select name="status" defaultValue={statusFilter} className={inputClass}>
                <option value="">All</option>
                <option value="PENDING">PENDING</option>
                <option value="PAID">PAID</option>
              </select>
            </div>
            <div className="sm:col-span-3 flex gap-2">
              <button type="submit" className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-royal/90">
                Apply filter
              </button>
              {(monthFilter || yearFilter || statusFilter) && (
                <Link href="/staff/payroll" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                  Clear
                </Link>
              )}
            </div>
          </form>
        </SectionCard>
      </div>

      <SectionCard title={`Payroll Slips (${payrolls.length})`} padded={false}>
        {payrolls.length === 0 ? (
          <EmptyState title="No payroll slips found" description="Generate a monthly payroll run above." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-4 py-3">Adjustments (Basic / Allow / Ded)</th>
                  <th className="px-4 py-3 text-right">Net</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Disburse</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payrolls.map((slip) => (
                  <tr key={slip.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-navy whitespace-nowrap">
                      {slip.month} {slip.year}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/staff/${slip.staff.id}`} className="font-semibold text-royal hover:underline">
                        {slip.staff.firstName} {slip.staff.lastName}
                      </Link>
                      <p className="text-[11px] text-slate-400">
                        {slip.staff.employeeNo} • {slip.staff.designation}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <form action={updateAction} className="flex flex-wrap items-center gap-1.5">
                        <input type="hidden" name="id" value={slip.id} />
                        <input
                          name="basic"
                          type="number"
                          defaultValue={slip.basic}
                          className="w-20 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                          title="Basic"
                        />
                        <input
                          name="allowances"
                          type="number"
                          defaultValue={slip.allowances}
                          className="w-16 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                          title="Allowances"
                        />
                        <input
                          name="deductions"
                          type="number"
                          defaultValue={slip.deductions}
                          className="w-16 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                          title="Deductions"
                        />
                        <SubmitButton size="sm" variant="outline" pendingLabel="…">
                          Save
                        </SubmitButton>
                      </form>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm font-bold text-navy whitespace-nowrap">
                      {formatPKR(slip.net)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill status={slip.status} />
                      {slip.paidAt && (
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {slip.method} • {formatDate(slip.paidAt)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {slip.status !== "PAID" ? (
                        <form action={payAction} className="inline-flex items-center gap-1.5">
                          <input type="hidden" name="id" value={slip.id} />
                          <select
                            name="method"
                            defaultValue="BANK"
                            className="rounded border border-slate-300 px-2 py-1 text-xs"
                          >
                            <option value="BANK">BANK</option>
                            <option value="CASH">CASH</option>
                            <option value="CHEQUE">CHEQUE</option>
                          </select>
                          <SubmitButton size="sm" variant="success" pendingLabel="Paying…">
                            Pay
                          </SubmitButton>
                        </form>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700">Paid</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
