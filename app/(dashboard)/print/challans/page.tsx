import type { Metadata } from "next";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { getBankDetails } from "@/lib/settings";
import { PrintActions } from "@/components/bulk/print-actions";
import { VoucherTemplate } from "@/components/dashboard/voucher-template";
import { EmptyState, SectionCard } from "@/components/dashboard/page-header";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Batch Print Fee Challans | SES Portal" };

export default async function BatchPrintChallansPage({
  searchParams,
}: {
  searchParams: { month?: string; className?: string; status?: string };
}) {
  const user = await requirePermission("fees.read");
  const scope = branchScope(user);

  const month = searchParams.month?.trim() ?? "";
  const className = searchParams.className?.trim() ?? "";
  const statusMode = searchParams.status === "ALL" ? "ALL" : "UNPAID";

  const studentWhere: { branchId?: string; className?: string } = {};
  if (scope.branchId) studentWhere.branchId = scope.branchId;
  if (className) studentWhere.className = className;

  const [invoices, bank] = await Promise.all([
    prisma.feeInvoice.findMany({
      where: {
        ...(month ? { month: { contains: month } } : {}),
        ...(statusMode === "UNPAID" ? { status: { in: ["PENDING", "PARTIAL", "OVERDUE"] } } : {}),
        ...(Object.keys(studentWhere).length > 0 ? { student: studentWhere } : {}),
      },
      include: {
        student: { include: { branch: true } },
        payments: true,
      },
      orderBy: [{ student: { className: "asc" } }, { student: { rollNumber: "asc" } }],
      take: 80,
    }),
    getBankDetails(),
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PrintActions
        title="Batch Fee Challan Print Sheet"
        subtitle={`${invoices.length} challan(s)${month ? ` • ${month}` : ""}${className ? ` • ${className}` : ""}`}
        printLabel={`Print ${invoices.length} Challan(s)`}
      />

      {invoices.length === 0 ? (
        <SectionCard>
          <EmptyState
            title="No matching fee challans"
            description="Adjust the month, class, or status filter from Bulk & Exports."
          />
        </SectionCard>
      ) : (
        <div className="space-y-8">
          {invoices.map((invoice, index) => {
            const paid = invoice.payments.reduce((sum, p) => sum + p.amount, 0);
            return (
              <div
                key={invoice.id}
                className={index < invoices.length - 1 ? "print-break" : undefined}
              >
                <VoucherTemplate
                  hideToolbar
                  mode="challan"
                  bank={bank}
                  invoice={{
                    ...invoice,
                    paidAmount: invoice.paidAmount || paid,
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
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
