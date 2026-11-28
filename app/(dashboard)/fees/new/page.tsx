import type { Metadata } from "next";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { flashResult } from "@/lib/flash";
import { getFeePolicy } from "@/lib/settings";
import { defaultFeeFor, monthLabel } from "@/lib/fees";
import { formatPKR } from "@/lib/utils";
import { PageHeader, SectionCard, HeaderLink, EmptyState } from "@/components/dashboard/page-header";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { createSingleChallan } from "@/app/actions/fees";
import { Receipt } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Issue a challan | SES Portal" };

export default async function NewChallanPage({
  searchParams,
}: {
  searchParams: { studentId?: string };
}) {
  const user = await requirePermission("fees.write");
  const scope = branchScope(user);
  const policy = await getFeePolicy();

  const students = await prisma.student.findMany({
    where: { status: "ACTIVE", ...scope },
    include: { fees: { orderBy: { createdAt: "desc" }, take: 1 } },
    orderBy: [{ className: "asc" }, { rollNumber: "asc" }],
  });

  const selected = students.find((student) => student.id === searchParams.studentId) ?? students[0];
  const previous = selected?.fees[0];
  const fallback = selected ? defaultFeeFor(selected.className) : { tuition: 0, lab: 0 };
  const defaults = {
    tuition: previous?.tuition ?? fallback.tuition,
    lab: previous?.lab ?? fallback.lab,
    exam: 0,
    other: 0,
    discount: previous?.discount ?? 0,
    tag: previous?.scholarshipTag ?? "",
  };

  const field = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
  const label = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Issue a single fee challan"
        description="Use this for mid-month admissions, re-issues or bespoke fee arrangements. Monthly bulk generation lives on the fees page."
        actions={<HeaderLink href="/fees" tone="outline">Back to ledger</HeaderLink>}
      />

      {students.length === 0 ? (
        <EmptyState title="No active students" description="Enrol a student before issuing a challan." />
      ) : (
        <>
          <SectionCard title="Choose the student" description="Amounts default from the student's last invoice.">
            <form method="GET" className="flex flex-wrap items-end gap-3">
              <label className="block flex-1">
                <span className={label}>Student</span>
                <select name="studentId" defaultValue={selected?.id} className={field}>
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.rollNumber} — {student.firstName} {student.lastName} ({student.className}{" "}
                      {student.section})
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                Load defaults
              </button>
            </form>
          </SectionCard>

          {selected && (
            <SectionCard
              title={`New challan — ${selected.firstName} ${selected.lastName}`}
              description={`${selected.className} ${selected.section} • Roll ${selected.rollNumber} • ${selected.branchId ? "Campus scoped" : ""}`}
            >
              <form
                action={async (formData) => {
                  "use server";
                  const result = await createSingleChallan(formData);
                  flashResult("/fees", result, "Challan issued");
                }}
                className="space-y-4"
              >
                <input type="hidden" name="studentId" value={selected.id} />
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className={label}>Billing month</span>
                    <input name="month" defaultValue={monthLabel()} required className={field} />
                  </label>
                  <label className="block">
                    <span className={label}>Due date</span>
                    <input
                      name="dueDate"
                      type="date"
                      required
                      defaultValue={new Date(new Date().getFullYear(), new Date().getMonth(), 10)
                        .toISOString()
                        .slice(0, 10)}
                      className={field}
                    />
                  </label>
                  <label className="block">
                    <span className={label}>Academic year</span>
                    <input name="academicYear" defaultValue={policy.academicYear} className={field} />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <label className="block">
                    <span className={label}>Tuition</span>
                    <input name="tuition" type="number" min="0" defaultValue={defaults.tuition} className={field} />
                  </label>
                  <label className="block">
                    <span className={label}>Lab</span>
                    <input name="lab" type="number" min="0" defaultValue={defaults.lab} className={field} />
                  </label>
                  <label className="block">
                    <span className={label}>Exam</span>
                    <input name="exam" type="number" min="0" defaultValue={defaults.exam} className={field} />
                  </label>
                  <label className="block">
                    <span className={label}>Other</span>
                    <input name="other" type="number" min="0" defaultValue={defaults.other} className={field} />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className={label}>Concession</span>
                    <input name="discount" type="number" min="0" defaultValue={defaults.discount} className={field} />
                  </label>
                  <label className="block">
                    <span className={label}>Concession tag</span>
                    <input
                      name="scholarshipTag"
                      defaultValue={defaults.tag}
                      placeholder="e.g. Staff ward concession"
                      className={field}
                    />
                  </label>
                </div>

                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  Estimated payable:{" "}
                  <span className="font-mono font-bold text-navy">
                    {formatPKR(
                      Math.max(0, defaults.tuition + defaults.lab + defaults.exam + defaults.other - defaults.discount)
                    )}
                  </span>{" "}
                  — recalculated from the values you submit. A challan is never issued twice for the same month.
                </div>

                <SubmitButton pendingLabel="Issuing…">
                  <Receipt className="h-4 w-4" /> Issue challan
                </SubmitButton>
              </form>
            </SectionCard>
          )}
        </>
      )}
    </div>
  );
}
