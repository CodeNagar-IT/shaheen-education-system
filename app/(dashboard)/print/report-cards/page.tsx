import type { Metadata } from "next";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { PrintActions } from "@/components/bulk/print-actions";
import { ReportCardTemplate } from "@/components/dashboard/report-card-template";
import { EmptyState, SectionCard } from "@/components/dashboard/page-header";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Batch Print Report Cards | SES Portal" };

export default async function BatchPrintReportCardsPage({
  searchParams,
}: {
  searchParams: { examId?: string; className?: string };
}) {
  const user = await requirePermission("results.read");
  const scope = branchScope(user);

  const exams = await prisma.exam.findMany({ where: scope, orderBy: { academicYear: "desc" } });
  const examId = searchParams.examId?.trim() || exams[0]?.id || "";
  const exam = exams.find((e) => e.id === examId) ?? null;
  const className = searchParams.className?.trim() ?? "";

  const students = exam
    ? await prisma.student.findMany({
        where: {
          ...scope,
          status: "ACTIVE",
          ...(className ? { className } : {}),
          results: { some: { examId: exam.id } },
        },
        include: {
          branch: true,
          results: {
            where: { examId: exam.id },
            orderBy: { subject: "asc" },
          },
        },
        orderBy: [{ className: "asc" }, { rollNumber: "asc" }],
        take: 60,
      })
    : [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PrintActions
        title="Batch Academic Report Cards"
        subtitle={`${students.length} report card(s)${exam ? ` • ${exam.name}` : ""}${className ? ` • ${className}` : ""}`}
        printLabel={`Print ${students.length} Report Card(s)`}
      />

      {!exam || students.length === 0 ? (
        <SectionCard>
          <EmptyState
            title="No report cards ready for this selection"
            description="Ensure marks have been entered for the chosen examination and class."
          />
        </SectionCard>
      ) : (
        <div className="space-y-10">
          {students.map((student, index) => (
            <div
              key={student.id}
              className={index < students.length - 1 ? "print-break" : undefined}
            >
              <ReportCardTemplate
                hideToolbar
                student={{
                  id: student.id,
                  firstName: student.firstName,
                  lastName: student.lastName,
                  rollNumber: student.rollNumber,
                  admissionNo: student.admissionNo,
                  className: student.className,
                  section: student.section,
                  guardianName: student.guardianName,
                  branch: {
                    name: student.branch.name,
                    code: student.branch.code,
                    address: student.branch.address,
                    phone: student.branch.phone,
                  },
                }}
                exam={{
                  id: exam.id,
                  name: exam.name,
                  term: exam.term,
                  academicYear: exam.academicYear,
                }}
                results={student.results}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
