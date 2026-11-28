import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getPortalContext } from "@/lib/portal";
import { getBankDetails } from "@/lib/settings";
import { VoucherTemplate } from "@/components/dashboard/voucher-template";

export const dynamic = "force-dynamic";

export default async function ParentVoucherPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { studentId?: string; mode?: string };
}) {
  const { selected } = await getPortalContext(searchParams);
  if (!selected) notFound();

  const invoice = await prisma.feeInvoice.findFirst({
    where: { id: params.id, studentId: selected.id },
    include: {
      student: { include: { branch: true } },
      payments: true,
    },
  });
  if (!invoice) notFound();

  const bank = await getBankDetails();
  const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);

  return (
    <VoucherTemplate
      mode={searchParams.mode === "receipt" ? "receipt" : "challan"}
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
  );
}
