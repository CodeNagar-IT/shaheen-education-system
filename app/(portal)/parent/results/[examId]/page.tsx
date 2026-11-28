import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getPortalContext } from "@/lib/portal";
import { ReportCardTemplate } from "@/components/dashboard/report-card-template";

export const dynamic = "force-dynamic";

export default async function ParentReportCardPage({
  params,
  searchParams,
}: {
  params: { examId: string };
  searchParams: { studentId?: string };
}) {
  const { selected } = await getPortalContext(searchParams);
  if (!selected) notFound();

  // The student is resolved from the guardian's own linked list above, so the URL
  // can never be used to read another family's report card.
  const [exam, results] = await Promise.all([
    prisma.exam.findUnique({ where: { id: params.examId } }),
    prisma.result.findMany({
      where: { studentId: selected.id, examId: params.examId },
      orderBy: { subject: "asc" },
    }),
  ]);

  if (!exam) notFound();

  return (
    <ReportCardTemplate
      backHref={`/parent/results?studentId=${selected.id}`}
      student={{
        id: selected.id,
        firstName: selected.firstName,
        lastName: selected.lastName,
        rollNumber: selected.rollNumber,
        admissionNo: selected.admissionNo,
        className: selected.className,
        section: selected.section,
        guardianName: selected.guardianName,
        branch: {
          name: selected.branch.name,
          code: selected.branch.code,
          address: selected.branch.address,
          phone: selected.branch.phone,
        },
      }}
      exam={{ id: exam.id, name: exam.name, term: exam.term, academicYear: exam.academicYear }}
      results={results.map((result) => ({
        id: result.id,
        subject: result.subject,
        marks: result.marks,
        maxMarks: result.maxMarks,
        grade: result.grade,
        remarks: result.remarks,
      }))}
    />
  );
}
