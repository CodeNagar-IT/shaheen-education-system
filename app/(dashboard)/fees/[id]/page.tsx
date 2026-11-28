import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { getBankDetails, getFeePolicy } from "@/lib/settings";
import { balanceOf } from "@/lib/fees";
import { formatPKR, formatDate } from "@/lib/utils";
import { VoucherTemplate } from "@/components/dashboard/voucher-template";
import { SectionCard, StatusPill } from "@/components/dashboard/page-header";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { recordPayment, applyConcession, sendFeeReminder, reversePayment } from "@/app/actions/fees";
import { ArrowLeft, Banknote, Percent, Send, Undo2, AlertCircle } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fee challan & receipt — SES Portal" };

export default async function FeeVoucherPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { mode?: string };
}) {
  const user = await requirePermission("fees.read");
  const scope = branchScope(user);

  const invoice = await prisma.feeInvoice.findFirst({
    where: {
      id: params.id,
      ...(scope.branchId ? { student: { branchId: scope.branchId } } : {}),
    },
    include: {
      student: { include: { branch: true } },
      payments: { orderBy: { paidAt: "asc" } },
    },
  });

  if (!invoice) notFound();

  const [bank, policy] = await Promise.all([getBankDetails(), getFeePolicy()]);
  const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
  const net = invoice.tuition + invoice.lab + invoice.exam + invoice.other - invoice.discount + invoice.lateFee;
  const balance = balanceOf({ ...invoice, paidAmount: paid });
  const canCollect = can(user.role, "fees.collect");
  const canWrite = can(user.role, "fees.write");
  const mode = searchParams.mode === "receipt" ? "receipt" : "challan";

  return (
    <div className="space-y-6">
      <VoucherTemplate
        mode={mode}
        bank={bank}
        invoice={{
          ...invoice,
          paidAmount: paid,
          student: {
            firstName: invoice.student.firstName,
            lastName: invoice.student.lastName,
            rollNumber: invoice.student.rollNumber,
            admissionNo: invoice.student.admissionNo,
            className: invoice.student.className,
            section: invoice.student.section,
            guardianName: invoice.student.guardianName,
            branch: {
              code: invoice.student.branch.code,
              name: invoice.student.branch.name,
              address: invoice.student.branch.address,
              phone: invoice.student.branch.phone,
            },
          },
        }}
      />

      <div className="no-print grid gap-6 lg:grid-cols-3">
        <SectionCard title="Account summary" className="lg:col-span-1">
          <dl className="space-y-2.5 text-sm">
            <Row label="Gross fee" value={formatPKR(invoice.tuition + invoice.lab + invoice.exam + invoice.other)} />
            <Row label="Concession" value={`- ${formatPKR(invoice.discount)}`} tone="emerald" />
            <Row label="Late surcharge" value={formatPKR(invoice.lateFee)} tone={invoice.lateFee > 0 ? "rose" : undefined} />
            <Row label="Total payable" value={formatPKR(net)} bold />
            <Row label="Received" value={formatPKR(paid)} tone="emerald" />
            <Row label="Balance" value={formatPKR(balance)} tone={balance > 0 ? "rose" : "emerald"} bold />
          </dl>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <StatusPill status={invoice.status} />
            <span>Due {formatDate(invoice.dueDate)}</span>
            {invoice.receiptNo && <span className="font-mono text-emerald-700">{invoice.receiptNo}</span>}
          </div>
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600">
            Late fee policy: PKR {policy.lateFeePerMonth.toLocaleString()} per month after a {policy.graceDays}-day
            grace period (maximum 3 months).
          </div>
          <Link
            href={`/fees/ledger/${invoice.studentId}`}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-royal hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5 rotate-180" /> Open the full student ledger
          </Link>
        </SectionCard>

        <SectionCard
          title="Record a payment"
          description="Full or partial payments update the ledger immediately and issue a receipt when settled."
          className="lg:col-span-1"
        >
          {canCollect ? (
            balance > 0 ? (
              <form
                action={async (formData) => {
                  "use server";
                  const result = await recordPayment(formData);
                  flashResult(`/fees/${params.id}`, result, result.message ?? "Payment recorded");
                }}
                className="space-y-3"
              >
                <input type="hidden" name="invoiceId" value={invoice.id} />
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Amount received (PKR)
                  </span>
                  <input
                    name="amount"
                    type="number"
                    min="1"
                    max={balance}
                    defaultValue={balance}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Method</span>
                    <select name="method" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                      <option value="CASH">Cash</option>
                      <option value="BANK">Bank transfer</option>
                      <option value="CHEQUE">Cheque</option>
                      <option value="ONLINE">Online / 1Link</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Paid on</span>
                    <input
                      type="date"
                      name="paidAt"
                      defaultValue={new Date().toISOString().slice(0, 10)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Reference / slip no.
                  </span>
                  <input name="reference" placeholder="Optional" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input type="checkbox" name="notify" defaultChecked className="h-4 w-4" /> Send the guardian a receipt SMS
                </label>
                <SubmitButton variant="success" pendingLabel="Recording…">
                  <Banknote className="h-4 w-4" /> Record payment
                </SubmitButton>
              </form>
            ) : (
              <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> This challan is fully settled. No balance is
                outstanding.
              </p>
            )
          ) : (
            <p className="text-xs text-slate-500">Your role can view challans but not record payments.</p>
          )}

          {canWrite && (
            <form
              action={async (formData) => {
                "use server";
                const result = await sendFeeReminder(formData);
                flashResult(`/fees/${params.id}`, result, "Reminder queued");
              }}
              className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4"
            >
              <input type="hidden" name="invoiceId" value={invoice.id} />
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Remind via</span>
                <select name="channel" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="SMS">SMS</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="EMAIL">Email</option>
                </select>
              </label>
              <SubmitButton variant="outline" pendingLabel="Queueing…">
                <Send className="h-3.5 w-3.5" /> Queue reminder
              </SubmitButton>
            </form>
          )}
        </SectionCard>

        <SectionCard
          title="Concession & scholarship"
          description="Apply a need-based or sibling concession. The invoice is re-priced instantly."
          className="lg:col-span-1"
        >
          {canWrite ? (
            <form
              action={async (formData) => {
                "use server";
                const result = await applyConcession(formData);
                flashResult(`/fees/${params.id}`, result, "Concession updated");
              }}
              className="space-y-3"
            >
              <input type="hidden" name="invoiceId" value={invoice.id} />
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Discount amount (PKR)
                </span>
                <input
                  name="discount"
                  type="number"
                  min="0"
                  defaultValue={invoice.discount}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Concession tag
                </span>
                <input
                  name="scholarshipTag"
                  defaultValue={invoice.scholarshipTag ?? ""}
                  placeholder="e.g. Need-based scholarship"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Notes</span>
                <textarea
                  name="notes"
                  rows={2}
                  defaultValue={invoice.notes ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <SubmitButton pendingLabel="Applying…">
                <Percent className="h-4 w-4" /> Apply concession
              </SubmitButton>
            </form>
          ) : (
            <p className="text-xs text-slate-500">Only finance staff can apply concessions.</p>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Payment history"
        description="Every receipt against this challan. Reversals are audited and never delete history silently."
        padded={false}
      >
        {invoice.payments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">No payments recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Paid on</th>
                  <th className="px-5 py-3">Method</th>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Notes</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoice.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="px-5 py-3 text-slate-700">{formatDate(payment.paidAt)}</td>
                    <td className="px-5 py-3 text-xs font-semibold text-slate-600">{payment.method}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">{payment.reference ?? "—"}</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-emerald-700">
                      {formatPKR(payment.amount)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{payment.notes ?? "—"}</td>
                    <td className="px-5 py-3 text-right">
                      {canWrite && (
                        <form
                          action={async (formData) => {
                            "use server";
                            const result = await reversePayment(formData);
                            flashResult(`/fees/${params.id}`, result, "Payment reversed");
                          }}
                        >
                          <input type="hidden" name="paymentId" value={payment.id} />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <Undo2 className="h-3 w-3" /> Reverse
                          </button>
                        </form>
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

function Row({
  label,
  value,
  tone,
  bold,
}: {
  label: string;
  value: string;
  tone?: "emerald" | "rose";
  bold?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-slate-500">{label}</dt>
      <dd
        className={`font-mono ${
          bold ? "text-base font-bold" : "font-medium"
        } ${tone === "emerald" ? "text-emerald-700" : tone === "rose" ? "text-rose-700" : "text-navy"}`}
      >
        {value}
      </dd>
    </div>
  );
}
