import { getPortalContext, getPortalNotices } from "@/lib/portal";
import { ChildSwitcher } from "@/components/portal/child-switcher";
import { EmptyState, StatusPill } from "@/components/dashboard/page-header";
import { formatDate } from "@/lib/utils";
import { CalendarClock, Pin } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ParentNoticesPage({
  searchParams,
}: {
  searchParams: { studentId?: string };
}) {
  const { user, children, selected } = await getPortalContext(searchParams);

  const notices = await getPortalNotices({
    role: user.role,
    branchId: selected?.branchId ?? user.branchId,
    className: selected?.className ?? null,
    take: 50,
  });

  return (
    <div className="space-y-6">
      {selected && <ChildSwitcher students={children} selectedId={selected.id} />}

      {notices.length === 0 ? (
        <EmptyState title="No notices yet" description="School-wide circulars, holidays and class notices appear here." />
      ) : (
        <ul className="space-y-4">
          {notices.map((notice) => (
            <li
              key={notice.id}
              className={`rounded-2xl border bg-white p-5 shadow-sm ${
                notice.pinned ? "border-amber-300 ring-1 ring-amber-200" : "border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-cyan-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cyan-700">
                  {notice.category}
                </span>
                {notice.pinned && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                    <Pin className="h-3 w-3" /> Pinned
                  </span>
                )}
                {notice.audience === "CLASS" && notice.className && (
                  <StatusPill status={notice.className} className="bg-slate-100 text-slate-700" />
                )}
                <span className="ml-auto flex items-center gap-1 text-[11px] text-slate-400">
                  <CalendarClock className="h-3 w-3" /> {formatDate(notice.publishedAt)}
                </span>
              </div>
              <h2 className="mt-2 font-serif text-lg font-bold text-navy">{notice.title}</h2>
              <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600">{notice.body}</p>
              <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                {notice.branch?.name ?? "All campuses"}
                {notice.expiresAt ? ` • valid until ${formatDate(notice.expiresAt)}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
