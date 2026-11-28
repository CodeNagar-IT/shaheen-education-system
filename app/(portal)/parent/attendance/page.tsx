import { getPortalContext, getAttendanceSummary } from "@/lib/portal";
import { ChildSwitcher } from "@/components/portal/child-switcher";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SectionCard, StatusPill, EmptyState } from "@/components/dashboard/page-header";
import { formatDate } from "@/lib/utils";
import { ClipboardCheck, CheckCircle2, XCircle, Clock } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ParentAttendancePage({
  searchParams,
}: {
  searchParams: { studentId?: string };
}) {
  const { children, selected } = await getPortalContext(searchParams);
  if (!selected) {
    return <EmptyState title="No linked students" description="Contact the campus office to link your children." />;
  }

  const summary = await getAttendanceSummary(selected.id, 180);

  const monthly = new Map<string, { present: number; absent: number; late: number; leave: number; total: number }>();
  for (const row of summary.recent) {
    const key = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(row.date);
    const bucket = monthly.get(key) ?? { present: 0, absent: 0, late: 0, leave: 0, total: 0 };
    if (row.status === "PRESENT") bucket.present += 1;
    else if (row.status === "ABSENT") bucket.absent += 1;
    else if (row.status === "LATE") bucket.late += 1;
    else if (row.status === "LEAVE") bucket.leave += 1;
    bucket.total += 1;
    monthly.set(key, bucket);
  }

  return (
    <div className="space-y-6">
      <ChildSwitcher students={children} selectedId={selected.id} />

      <StatGrid
        items={[
          {
            label: "Attendance rate",
            value: summary.percentage === null ? "—" : `${summary.percentage}%`,
            hint: `Last ${summary.total} marked days`,
            icon: ClipboardCheck,
            tone: "royal",
            progress: summary.percentage ?? 0,
          },
          { label: "Present", value: String(summary.present), icon: CheckCircle2, tone: "emerald" },
          { label: "Absent", value: String(summary.absent), icon: XCircle, tone: "rose" },
          { label: "Late arrivals", value: String(summary.late), icon: Clock, tone: "gold" },
        ]}
      />

      <SectionCard title="Monthly summary" description="Attendance recorded by the class teacher.">
        {monthly.size === 0 ? (
          <EmptyState title="No attendance recorded yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Month</th>
                  <th className="px-4 py-2.5 text-right">Present</th>
                  <th className="px-4 py-2.5 text-right">Absent</th>
                  <th className="px-4 py-2.5 text-right">Late</th>
                  <th className="px-4 py-2.5 text-right">Leave</th>
                  <th className="px-4 py-2.5 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...monthly.entries()].map(([month, bucket]) => (
                  <tr key={month}>
                    <td className="px-4 py-2.5 font-medium text-navy">{month}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-700">{bucket.present}</td>
                    <td className="px-4 py-2.5 text-right text-rose-700">{bucket.absent}</td>
                    <td className="px-4 py-2.5 text-right text-amber-700">{bucket.late}</td>
                    <td className="px-4 py-2.5 text-right text-slate-600">{bucket.leave}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-navy">
                      {bucket.total > 0 ? Math.round((bucket.present / bucket.total) * 100) : 0}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Recent register" description="Most recent 30 marked days." padded={false}>
        {summary.recent.length === 0 ? (
          <EmptyState title="No entries" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.recent.map((row) => (
                  <tr key={row.id}>
                    <td className="px-5 py-2.5 text-slate-700">{formatDate(row.date, { weekday: "short" })}</td>
                    <td className="px-5 py-2.5">
                      <StatusPill status={row.status} />
                    </td>
                    <td className="px-5 py-2.5 text-xs text-slate-500">{row.remarks ?? "—"}</td>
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
