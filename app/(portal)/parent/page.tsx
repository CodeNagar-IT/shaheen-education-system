import Link from "next/link";
import { getPortalContext, getAttendanceSummary, getExamResults, getStudentFeeSummary, getPortalNotices, getStudentHomework } from "@/lib/portal";
import { ChildSwitcher } from "@/components/portal/child-switcher";
import { StatCard } from "@/components/dashboard/stat-card";
import { StatusPill } from "@/components/dashboard/page-header";
import { formatPKR, formatDate } from "@/lib/utils";
import {
  ClipboardCheck,
  GraduationCap,
  Wallet,
  NotebookPen,
  Megaphone,
  ArrowRight,
  CalendarClock,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ParentOverviewPage({
  searchParams,
}: {
  searchParams: { studentId?: string };
}) {
  const { children, selected } = await getPortalContext(searchParams);

  if (!selected) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="font-serif text-lg font-bold text-navy">No linked students yet</p>
        <p className="mt-2 text-sm text-slate-600">
          Your account is not linked to a student record. Please contact the campus office so the
          administration can connect your children to this login.
        </p>
      </div>
    );
  }

  const [attendance, exams, fees, notices, homework] = await Promise.all([
    getAttendanceSummary(selected.id),
    getExamResults(selected.id),
    getStudentFeeSummary(selected.id),
    getPortalNotices({
      role: "PARENT",
      branchId: selected.branchId,
      className: selected.className,
      take: 5,
    }),
    getStudentHomework(selected.id),
  ]);

  const latestExam = exams[0];
  const upcoming = homework
    .filter((item) => item.dueDate.getTime() >= Date.now() - 86400000)
    .slice(0, 3);

  return (
    <div className="space-y-6">
      <ChildSwitcher students={children} selectedId={selected.id} />

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#060B18] to-[#102046] px-6 py-5 text-white">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Student</p>
            <h1 className="font-serif text-2xl font-bold">
              {selected.firstName} {selected.lastName}
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              {selected.className} {selected.section} • Roll {selected.rollNumber} • Admission{" "}
              {selected.admissionNo}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Campus</p>
            <p className="text-sm font-semibold text-cyan-300">{selected.branch.name}</p>
            <p className="text-[11px] text-slate-400">{selected.branch.city}</p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Attendance"
          value={attendance.percentage === null ? "—" : `${attendance.percentage}%`}
          hint={`${attendance.present} present of ${attendance.total} marked days`}
          icon={ClipboardCheck}
          tone="emerald"
          progress={attendance.percentage ?? 0}
        />
        <StatCard
          label="Latest exam"
          value={latestExam ? `${latestExam.percentage}%` : "—"}
          hint={latestExam ? `${latestExam.exam.name} • ${latestExam.exam.academicYear}` : "No results published yet"}
          icon={GraduationCap}
          tone="royal"
        />
        <StatCard
          label="Fee outstanding"
          value={formatPKR(fees.outstanding)}
          hint={
            fees.nextDue
              ? `Next due ${formatDate(fees.nextDue.dueDate)}`
              : fees.outstanding > 0
              ? "Payment pending"
              : "All dues cleared"
          }
          icon={Wallet}
          tone={fees.outstanding > 0 ? "gold" : "emerald"}
        />
        <StatCard
          label="Homework due"
          value={String(upcoming.length)}
          hint={upcoming[0] ? `Next: ${formatDate(upcoming[0].dueDate)}` : "Nothing pending"}
          icon={NotebookPen}
          tone="navy"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-serif text-base font-bold text-navy">School notices</h2>
            <Link href={`/parent/notices?studentId=${selected.id}`} className="text-xs font-semibold text-royal hover:underline">
              View all
            </Link>
          </div>
          {notices.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No notices published yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {notices.map((notice) => (
                <li key={notice.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-cyan-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cyan-700">
                      {notice.category}
                    </span>
                    {notice.pinned && <StatusPill status="Pinned" className="bg-amber-100 text-amber-800" />}
                    <span className="flex items-center gap-1 text-[11px] text-slate-400">
                      <CalendarClock className="h-3 w-3" /> {formatDate(notice.publishedAt)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-navy">{notice.title}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">{notice.body}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-serif text-base font-bold text-navy">Due soon</h2>
            </div>
            {upcoming.length === 0 ? (
              <p className="px-5 py-6 text-center text-sm text-slate-400">No pending homework.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {upcoming.map((item) => (
                  <li key={item.id} className="px-5 py-3">
                    <p className="text-sm font-semibold text-navy">{item.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.subject?.name ?? "General"} • due {formatDate(item.dueDate)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <Link
              href={`/parent/homework?studentId=${selected.id}`}
              className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs font-semibold text-royal hover:bg-slate-50"
            >
              Full homework diary <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </section>

          {children.length > 1 && (
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="font-serif text-base font-bold text-navy">My children</h2>
              </div>
              <ul className="divide-y divide-slate-100">
                {children.map((child) => (
                  <li key={child.id}>
                    <Link
                      href={`/parent?studentId=${child.id}`}
                      className="flex items-center justify-between px-5 py-3 hover:bg-slate-50"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy">
                          {child.firstName} {child.lastName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {child.className} {child.section} • Roll {child.rollNumber}
                        </p>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-amber-700" />
              <p className="text-sm font-bold text-amber-900">Stay informed</p>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-amber-900/80">
              Absence alerts, fee reminders and exam schedules are sent to{" "}
              <span className="font-semibold">{selected.guardianPhone}</span>
              {selected.guardianEmail ? ` and ${selected.guardianEmail}` : ""}. Contact the office to update
              your contact details.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
