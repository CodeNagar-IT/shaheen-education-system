import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { getStudentLedger } from "@/lib/fees";
import { formatPKR, formatDate } from "@/lib/utils";
import { PageHeader, SectionCard, StatusPill, HeaderLink, EmptyState } from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { PrintButton } from "@/components/dashboard/print-button";
import { Wallet, AlertCircle, CheckCircle2, BookOpen } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Student fee ledger | SES Portal" };

export default async function StudentLedgerPage({ params }: { params: { studentId: string } }) {
  const user = await requirePermission("fees.read");
  const scope = branchScope(user);

  const student = await prisma.student.findFirst({
    where: { id: params.studentId, ...scope },
    include: { branch: true },
  });
  if (!student) notFound();

  const ledger = await getStudentLedger(student.id);
  const payments = await prisma.feePayment.findMany({
    where: { invoice: { studentId: student.id } },
    orderBy: { paidAt: "desc" },
    include: { invoice: { select: { challanNo: true } } },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title={`Fee ledger — ${student.firstName} ${student.lastName}`}
        description={`Roll ${student.rollNumber} • ${student.className} ${student.section} • ${student.branch.name} • Admission ${student.admissionNo}`}
        actions={
          <>
            <HeaderLink href={`/students/${student.id}`} tone="outline">
              Student profile
            </HeaderLink>
            <HeaderLink href={`/fees/new?studentId=${student.id}`} tone="gold">
              <BookOpen className="h-4 w-4" /> New challan
            </HeaderLink>
            <a
              href={`/api/export/fees?format=csv&studentId=${student.id}`}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Export
            </a>
            <PrintButton label="Print ledger" />
          </>
        }
      />

      <StatGrid
        items={[
          { label: "Total billed", value: formatPKR(ledger.billed), icon: BookOpen, tone: "navy" },
          { label: "Total paid", value: formatPKR(ledger.paid), icon: CheckCircle2, tone: "emerald" },
          { label: "Outstanding", value: formatPKR(ledger.outstanding), icon: Wallet, tone: "gold" },
          { label: "Overdue", value: formatPKR(ledger.overdue), icon: AlertCircle, tone: "rose" },
        ]}
      />

      <SectionCard title="Invoice ledger" description="Every challan, its state and the balance carried." padded={false}>
        {ledger.invoices.length === 0 ? (
          <EmptyState title="No invoices issued yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Challan</th>
                  <th className="px-5 py-3">Month</th>
                  <th className="px-5 py-3">Due</th>
                  <th className="px-5 py-3 text-right">Payable</th>
                  <th className="px-5 py-3 text-right">Paid</th>
                  <th className="px-5 py-3 text-right">Balance</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.invoices.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-navy">{row.challanNo}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {row.month}
                      <span className="ml-1 text-[10px] text-slate-400">({row.academicYear})</span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDate(row.dueDate)}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs">{formatPKR(row.amount)}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-emerald-700">{formatPKR(row.paid)}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-rose-700">
                      {formatPKR(row.balance)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusPill status={row.status} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <a href={`/fees/${row.id}`} className="text-xs font-semibold text-royal hover:underline">
                        Open
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 text-xs font-bold text-navy">
                <tr>
                  <td className="px-5 py-3" colSpan={3}>
                    Totals
                  </td>
                  <td className="px-5 py-3 text-right font-mono">{formatPKR(ledger.billed)}</td>
                  <td className="px-5 py-3 text-right font-mono text-emerald-700">{formatPKR(ledger.paid)}</td>
                  <td className="px-5 py-3 text-right font-mono text-rose-700">{formatPKR(ledger.outstanding)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Receipt history" description="Payments received against this student's challans." padded={false}>
        {payments.length === 0 ? (
          <EmptyState title="No payments recorded" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Paid on</th>
                  <th className="px-5 py-3">Challan</th>
                  <th className="px-5 py-3">Method</th>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="px-5 py-3 text-slate-700">{formatDate(payment.paidAt)}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">{payment.invoice.challanNo}</td>
                    <td className="px-5 py-3 text-xs font-semibold text-slate-600">{payment.method}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">{payment.reference ?? "—"}</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-emerald-700">
                      {formatPKR(payment.amount)}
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
