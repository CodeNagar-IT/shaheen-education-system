import type { Metadata } from "next";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import {
  importAttendance,
  importMarks,
  importStudents,
  sendFeeReminders,
} from "@/app/actions/bulk";
import { ImportCard } from "@/components/bulk/import-card";
import { PageHeader, SectionCard } from "@/components/dashboard/page-header";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { Download, Printer, Send } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bulk Operations, Exports & Batch Print | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

const EXPORTS = [
  { key: "students", label: "Student Roster", description: "Active & alumni students with guardian contacts" },
  { key: "fees", label: "Fee Challans", description: "Monthly billing, concessions, late fees & balances" },
  { key: "payments", label: "Fee Payments", description: "All collected receipts & payment methods" },
  { key: "attendance", label: "Attendance (30d)", description: "Daily student register logs" },
  { key: "staff", label: "Staff Directory", description: "Faculty & staff profiles and salaries" },
  { key: "payroll", label: "Payroll Slips", description: "Monthly basic, allowances, deductions & net" },
];

export default async function BulkPage() {
  const user = await requirePermission("bulk.read");
  const scope = branchScope(user);
  const canWrite = can(user.role, "bulk.write");

  const [branches, exams, classes] = await Promise.all([
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
    prisma.exam.findMany({ where: scope, orderBy: { academicYear: "desc" } }),
    prisma.student.findMany({
      where: { ...scope, status: "ACTIVE" },
      select: { className: true },
      distinct: ["className"],
      orderBy: { className: "asc" },
    }),
  ]);

  const classNames = classes.map((c) => c.className);
  const defaultClass = classNames[0] ?? "Class 10";
  const defaultExamId = exams[0]?.id ?? "";

  async function remindersAction(formData: FormData) {
    "use server";
    const result = await sendFeeReminders(formData);
    flashResult(
      "/bulk",
      result,
      `Queued ${result.queued} fee due reminder(s) (${result.skipped} skipped).`
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Bulk Operations, Imports & Batch Printing"
        description="Download CSV/Excel exports, import student rosters, marks, and attendance sheets in bulk, queue fee reminders, or batch-print documents."
      />

      {/* Exports */}
      <SectionCard
        title="One-Click CSV & Excel Exports"
        description="All exports respect your branch scope and include UTF-8 BOM for clean Excel opening."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EXPORTS.map((exp) => (
            <div key={exp.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-semibold text-navy text-sm">{exp.label}</h3>
                <p className="mt-1 text-xs text-slate-500">{exp.description}</p>
              </div>
              <div className="flex gap-2">
                <a
                  href={`/api/export/${exp.key}?format=csv`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </a>
                <a
                  href={`/api/export/${exp.key}?format=xlsx`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy/90"
                >
                  <Download className="h-3.5 w-3.5 text-gold" /> XLSX
                </a>
              </div>
            </div>
          ))}
        </div>

        {exams.length > 0 && (
          <form action="/api/export/results" method="GET" className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="min-w-[200px] flex-1">
              <label className={labelClass}>Export Exam Results</label>
              <select name="examId" defaultValue={defaultExamId} className={inputClass}>
                {exams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.academicYear})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Class (optional)</label>
              <select name="className" className={inputClass}>
                <option value="">All classes</option>
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Format</label>
              <select name="format" defaultValue="xlsx" className={inputClass}>
                <option value="xlsx">Excel (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-royal px-4 py-2 text-xs font-semibold text-white hover:bg-royal/90"
            >
              <Download className="h-3.5 w-3.5" /> Download Results
            </button>
          </form>
        )}
      </SectionCard>

      {/* Batch Printing */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Batch Print Fee Challans"
          description="Print 3-panel bank challans for an entire class or billing month on one command."
        >
          <form action="/print/challans" method="GET" className="grid gap-3 sm:grid-cols-3 items-end">
            <div>
              <label className={labelClass}>Month</label>
              <input name="month" placeholder="e.g. November 2026" className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Class</label>
              <select name="className" className={inputClass}>
                <option value="">All classes</option>
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select name="status" defaultValue="UNPAID" className={inputClass}>
                <option value="UNPAID">Unpaid / Pending</option>
                <option value="ALL">All invoices</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-navy/90"
              >
                <Printer className="h-4 w-4 text-gold" /> Open Batch Challan Print Sheet
              </button>
            </div>
          </form>
        </SectionCard>

        <SectionCard
          title="Batch Print Report Cards"
          description="Generate official BISE-aligned academic progress certificates for a whole class."
        >
          <form action="/print/report-cards" method="GET" className="grid gap-3 sm:grid-cols-2 items-end">
            <div>
              <label className={labelClass}>Examination *</label>
              <select name="examId" defaultValue={defaultExamId} required className={inputClass}>
                {exams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.academicYear})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Class</label>
              <select name="className" defaultValue={defaultClass} className={inputClass}>
                <option value="">All classes</option>
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-navy/90"
              >
                <Printer className="h-4 w-4 text-gold" /> Open Batch Report Cards
              </button>
            </div>
          </form>
        </SectionCard>
      </div>

      {/* Imports & Reminders */}
      {canWrite && (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            <ImportCard
              title="Student Roster"
              description="Matches on campus + roll number (creates or updates)."
              templateCsvHref="/api/export/students-template?format=csv"
              templateXlsxHref="/api/export/students-template?format=xlsx"
              action={importStudents}
            >
              {user.role === "SUPER_ADMIN" && (
                <div>
                  <label className={labelClass}>Target Campus</label>
                  <select name="branchId" defaultValue={branches[0]?.id} className={inputClass}>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </ImportCard>

            <ImportCard
              title="Exam Marks"
              description="Upserts marks and computes BISE grades automatically."
              templateCsvHref={`/api/export/marks-template?format=csv&examId=${encodeURIComponent(defaultExamId)}&className=${encodeURIComponent(defaultClass)}`}
              templateXlsxHref={`/api/export/marks-template?format=xlsx&examId=${encodeURIComponent(defaultExamId)}&className=${encodeURIComponent(defaultClass)}`}
              action={importMarks}
            >
              <div>
                <label className={labelClass}>Examination *</label>
                <select name="examId" defaultValue={defaultExamId} required className={inputClass}>
                  {exams.map((e) => (
                    <option key={e.id} value={e.id}>{e.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Default Class (optional)</label>
                <select name="className" className={inputClass}>
                  <option value="">Read from file</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </ImportCard>

            <ImportCard
              title="Attendance Sheet"
              description="Accepts PRESENT, ABSENT, LATE, or LEAVE statuses."
              templateCsvHref={`/api/export/attendance-template?format=csv&className=${encodeURIComponent(defaultClass)}`}
              templateXlsxHref={`/api/export/attendance-template?format=xlsx&className=${encodeURIComponent(defaultClass)}`}
              action={importAttendance}
            >
              <div>
                <label className={labelClass}>Override Date (optional)</label>
                <input name="date" type="date" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Default Class (optional)</label>
                <select name="className" className={inputClass}>
                  <option value="">Read from file</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </ImportCard>
          </div>

          <SectionCard
            title="Bulk Fee Due Reminders"
            description="Queues SMS reminders for all pending, partial, or overdue invoices with a valid guardian mobile number."
          >
            <form action={remindersAction} className="grid gap-3 sm:grid-cols-3 items-end">
              <div>
                <label className={labelClass}>Billing Month (optional)</label>
                <input name="month" placeholder="e.g. November 2026" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Class (optional)</label>
                <select name="className" className={inputClass}>
                  <option value="">All classes</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <SubmitButton variant="gold" pendingLabel="Queueing…">
                <Send className="h-4 w-4" /> Queue Fee Reminders
              </SubmitButton>
            </form>
          </SectionCard>
        </>
      )}
    </div>
  );
}
