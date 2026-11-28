import { getPortalContext, getStudentTimetable } from "@/lib/portal";
import { ChildSwitcher } from "@/components/portal/child-switcher";
import { SectionCard, EmptyState } from "@/components/dashboard/page-header";
import { DAYS } from "@/lib/timetable";

export const dynamic = "force-dynamic";

export default async function ParentTimetablePage({
  searchParams,
}: {
  searchParams: { studentId?: string };
}) {
  const { children, selected } = await getPortalContext(searchParams);
  if (!selected) {
    return <EmptyState title="No linked students" description="Contact the campus office to link your children." />;
  }

  const { periods, entries } = await getStudentTimetable(selected.id);
  const grid = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) grid.set(`${entry.dayOfWeek}|${entry.periodId}`, entry);

  return (
    <div className="space-y-6">
      <ChildSwitcher students={children} selectedId={selected.id} />

      <SectionCard
        title={`Weekly timetable — ${selected.className} ${selected.section}`}
        description="The same grid the class follows on campus."
        padded={false}
      >
        {periods.length === 0 ? (
          <EmptyState title="Timetable not published" description="The campus has not scheduled this class yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="border-b border-slate-200 px-4 py-3">Period</th>
                  {DAYS.map((day) => (
                    <th key={day.value} className="border-b border-slate-200 px-3 py-3">
                      {day.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {periods.map((period) => (
                  <tr key={period.id} className={period.isBreak ? "bg-amber-50/40" : ""}>
                    <th className="border-b border-slate-100 px-4 py-2 align-top">
                      <span className="block text-xs font-bold text-navy">{period.name}</span>
                      <span className="block font-mono text-[11px] text-slate-500">
                        {period.startTime}–{period.endTime}
                      </span>
                    </th>
                    {DAYS.map((day) => {
                      const entry = grid.get(`${day.value}|${period.id}`);
                      return (
                        <td key={day.value} className="border-b border-slate-100 px-2 py-2 align-top">
                          {period.isBreak ? (
                            <span className="block py-2 text-center text-[11px] text-amber-700">Break</span>
                          ) : entry ? (
                            <div className="rounded-lg border border-cyan-500/20 bg-cyan-50/60 px-2 py-1.5">
                              <p className="text-xs font-bold leading-tight text-navy">{entry.subject.name}</p>
                              <p className="truncate text-[11px] text-slate-600">
                                {entry.staff.firstName} {entry.staff.lastName}
                              </p>
                              <p className="font-mono text-[10px] text-slate-500">{entry.room.name}</p>
                            </div>
                          ) : (
                            <span className="block rounded-lg border border-dashed border-slate-200 px-2 py-3 text-center text-[11px] text-slate-400">
                              Free
                            </span>
                          )}
                        </td>
                      );
                    })}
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
