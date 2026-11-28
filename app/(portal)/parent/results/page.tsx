import Link from "next/link";
import { getPortalContext, getExamResults } from "@/lib/portal";
import { ChildSwitcher } from "@/components/portal/child-switcher";
import { SectionCard, StatusPill, EmptyState } from "@/components/dashboard/page-header";
import { gradeFromPercent } from "@/lib/utils";
import { Printer, GraduationCap } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ParentResultsPage({
  searchParams,
}: {
  searchParams: { studentId?: string };
}) {
  const { children, selected } = await getPortalContext(searchParams);
  if (!selected) {
    return <EmptyState title="No linked students" description="Contact the campus office to link your children." />;
  }

  const exams = await getExamResults(selected.id);

  return (
    <div className="space-y-6">
      <ChildSwitcher students={children} selectedId={selected.id} />

      {exams.length === 0 ? (
        <EmptyState
          title="No results published yet"
          description="Examination results appear here as soon as the campus publishes them."
        />
      ) : (
        exams.map((entry) => {
          const grade = gradeFromPercent(entry.percentage);
          return (
            <SectionCard
              key={entry.exam.id}
              title={`${entry.exam.name} — ${entry.exam.academicYear}`}
              description={`${entry.exam.term} • ${entry.subjects.length} subjects evaluated`}
              padded={false}
              actions={
                <Link
                  href={`/parent/results/${entry.exam.id}?studentId=${selected.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy/90"
                >
                  <Printer className="h-3.5 w-3.5 text-gold" /> Report card
                </Link>
              }
            >
              <div className="grid gap-4 border-b border-slate-100 px-5 py-4 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Aggregate</p>
                  <p className="font-serif text-2xl font-bold text-navy">
                    {entry.total} <span className="text-sm text-slate-400">/ {entry.max}</span>
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Percentage</p>
                  <p className="font-serif text-2xl font-bold text-royal">{entry.percentage}%</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Grade</p>
                  <p className="font-serif text-2xl font-bold text-emerald-700">{grade}</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Subject</th>
                      <th className="px-5 py-2.5 text-right">Marks</th>
                      <th className="px-5 py-2.5 text-right">Max</th>
                      <th className="px-5 py-2.5 text-right">%</th>
                      <th className="px-5 py-2.5">Grade</th>
                      <th className="px-5 py-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {entry.subjects.map((result) => {
                      const pct = result.maxMarks > 0 ? Math.round((result.marks / result.maxMarks) * 100) : 0;
                      return (
                        <tr key={result.id}>
                          <td className="px-5 py-2.5 font-medium text-navy">
                            <span className="flex items-center gap-1.5">
                              <GraduationCap className="h-3.5 w-3.5 text-cyan-600" />
                              {result.subject}
                            </span>
                          </td>
                          <td className="px-5 py-2.5 text-right font-mono">{result.marks}</td>
                          <td className="px-5 py-2.5 text-right font-mono text-slate-500">{result.maxMarks}</td>
                          <td className="px-5 py-2.5 text-right font-mono">{pct}%</td>
                          <td className="px-5 py-2.5">
                            <StatusPill status={result.grade} className="bg-slate-100 text-slate-700" />
                          </td>
                          <td className="px-5 py-2.5 text-xs text-slate-500">{result.remarks ?? "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          );
        })
      )}
    </div>
  );
}
