import Link from "next/link";
import { getPortalContext, getStudentFeeSummary } from "@/lib/portal";
import { getFeePolicy } from "@/lib/settings";
import { ChildSwitcher } from "@/components/portal/child-switcher";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SectionCard, StatusPill, EmptyState, HeaderLink } from "@/components/dashboard/page-header";
import { formatPKR, formatDate } from "@/lib/utils";
import { Wallet, CheckCircle2, AlertCircle, Receipt } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ParentFeesPage({
  searchParams,
}: {
  searchParams: { studentId?: string };
}) {
  const { children, selected } = await getPortalContext(searchParams);
  if (!selected) {
    return <EmptyState title="No linked students" description="Contact the campus office to link your children." />;
  }

  const [summary, policy] = await Promise.all([getStudentFeeSummary(selected.id), getFeePolicy()]);

  return (
    <div className="space-y-6">
      <ChildSwitcher students={children} selectedId={selected.id} />

      <StatGrid
        items={[
          { label: "Total billed", value: formatPKR(summary.billed), icon: Receipt, tone: "navy" },
          { label: "Paid", value: formatPKR(summary.paid), icon: CheckCircle2, tone: "emerald" },
          { label: "Outstanding", value: formatPKR(summary.outstanding), icon: Wallet, tone: summary.outstanding > 0 ? "gold" : "emerald" },
          {
            label: "Next due",
            value: summary.nextDue ? formatDate(summary.nextDue.dueDate) : "—",
            hint: summary.nextDue ? `${summary.nextDue.month} challan` : "No pending challan",
            icon: AlertCircle,
            tone: "rose",
          },
        ]}
      />

      <SectionCard
        title="Fee challans"
        description="Download or print any challan, and keep the receipt after payment."
        padded={false}
        actions={
          <HeaderLink href={`/parent?studentId=${selected.id}`} tone="outline">
            Back to overview
          </HeaderLink>
        }
      >
        {summary.invoices.length === 0 ? (
          <EmptyState title="No challans issued yet" description="Your campus has not generated a fee challan for this student." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Challan</th>
                  <th className="px-5 py-3">Month</th>
                  <th className="px-5 py-3">Due</th>
                  <th className="px-5 py-3 text-right">Payable</th>
                  <th className="px-5 py-3 text-right">Paid</th>
                  <th className="px-5 py-3 text-right">Balance</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.invoices.map((invoice) => {
                  const net =
                    invoice.tuition + invoice.lab + invoice.exam + invoice.other - invoice.discount + invoice.lateFee;
                  const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
                  return (
                    <tr key={invoice.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-navy">
                        {invoice.challanNo}
                        {invoice.receiptNo && (
                          <span className="block font-mono text-[10px] text-emerald-600">{invoice.receiptNo}</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{invoice.month}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{formatDate(invoice.dueDate)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{formatPKR(net)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-emerald-700">{formatPKR(paid)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-rose-700">
                        {formatPKR(Math.max(0, net - paid))}
                      </td>
                      <td className="px-5 py-3">
                        <StatusPill status={invoice.status} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Link
                          href={`/parent/fees/${invoice.id}?studentId=${selected.id}${
                            invoice.status === "PAID" ? "&mode=receipt" : ""
                          }`}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Receipt className="h-3 w-3" />
                          {invoice.status === "PAID" ? "Receipt" : "Challan"}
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

      <div className="rounded-2xl border border-cyan-200 bg-cyan-50 p-5 text-xs leading-relaxed text-cyan-900">
        <p className="font-bold uppercase tracking-wide">How to pay</p>
        <p className="mt-1">
          Pay at the campus office during school hours, or through 1Link/1Bill using the challan number.
          A late surcharge of PKR {policy.lateFeePerMonth} per month applies after a {policy.graceDays}-day
          grace period. Always keep the stamped receipt.
        </p>
      </div>
    </div>
  );
}
