import { getPortalContext, getStudentHomework } from "@/lib/portal";
import { ChildSwitcher } from "@/components/portal/child-switcher";
import { SectionCard, EmptyState, StatusPill } from "@/components/dashboard/page-header";
import { formatDate } from "@/lib/utils";
import { NotebookPen } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ParentHomeworkPage({
  searchParams,
}: {
  searchParams: { studentId?: string };
}) {
  const { children, selected } = await getPortalContext(searchParams);
  if (!selected) {
    return <EmptyState title="No linked students" description="Contact the campus office to link your children." />;
  }

  const homework = await getStudentHomework(selected.id);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const upcoming = homework.filter((item) => {
    const due = new Date(item.dueDate);
    due.setHours(0, 0, 0, 0);
    return due.getTime() >= today.getTime();
  });
  const past = homework.filter((item) => {
    const due = new Date(item.dueDate);
    due.setHours(0, 0, 0, 0);
    return due.getTime() < today.getTime();
  });

  return (
    <div className="space-y-6">
      <ChildSwitcher students={children} selectedId={selected.id} />

      <SectionCard title="Homework & class diary" description={`${upcoming.length} upcoming assignments`} padded={false}>
        {upcoming.length === 0 ? (
          <EmptyState title="Nothing due" description="New homework appears here as soon as a teacher posts it." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {upcoming.map((item) => {
              const due = new Date(item.dueDate);
              const daysLeft = Math.ceil((due.getTime() - today.getTime()) / 86400000);
              return (
                <li key={item.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                  <span className="mt-0.5 rounded-lg bg-cyan-50 p-2 text-cyan-700">
                    <NotebookPen className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-navy">{item.title}</p>
                    <p className="mt-0.5 whitespace-pre-line text-xs leading-relaxed text-slate-600">
                      {item.description}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {item.subject?.name ?? "General"} • {item.class.name} {item.class.section}
                      {item.staff ? ` • ${item.staff.firstName} ${item.staff.lastName}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <StatusPill
                      status={daysLeft <= 1 ? "Due soon" : "Assigned"}
                      className={daysLeft <= 1 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}
                    />
                    <p className="mt-1 font-mono text-[11px] text-slate-500">{formatDate(item.dueDate)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {past.length > 0 && (
        <SectionCard title="Past assignments" description="For reference only." padded={false}>
          <ul className="divide-y divide-slate-100">
            {past.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-700">{item.title}</p>
                  <p className="text-[11px] text-slate-500">
                    {item.subject?.name ?? "General"} • {formatDate(item.dueDate)}
                  </p>
                </div>
                <StatusPill status="Closed" className="bg-slate-100 text-slate-600" />
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}
