import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { createHomework, deleteHomework } from "@/app/actions/homework";
import {
  PageHeader,
  SectionCard,
  EmptyState,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { formatDate } from "@/lib/utils";
import { BookOpen, CalendarClock, PlusCircle, Trash2 } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Homework & Class Diary | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function HomeworkPage({
  searchParams,
}: {
  searchParams: { classId?: string };
}) {
  const user = await requirePermission("homework.read");
  const scope = branchScope(user);
  const canWrite = can(user.role, "homework.write");
  const classFilter = searchParams.classId?.trim() ?? "";

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const [homeworkList, classes, subjects] = await Promise.all([
    prisma.homework.findMany({
      where: {
        ...scope,
        ...(classFilter ? { classId: classFilter } : {}),
      },
      include: {
        class: { select: { id: true, name: true, section: true } },
        subject: { select: { id: true, name: true } },
        staff: { select: { firstName: true, lastName: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
      take: 100,
    }),
    prisma.schoolClass.findMany({
      where: scope,
      orderBy: [{ name: "asc" }, { section: "asc" }],
    }),
    prisma.subject.findMany({
      where: scope,
      orderBy: [{ className: "asc" }, { name: "asc" }],
    }),
  ]);

  const upcomingCount = homeworkList.filter((h) => h.dueDate >= now).length;

  const stats = [
    { label: "Total Assignments", value: String(homeworkList.length), icon: BookOpen, tone: "navy" as const },
    { label: "Active / Upcoming", value: String(upcomingCount), icon: CalendarClock, tone: "emerald" as const },
    { label: "Classes Covered", value: String(new Set(homeworkList.map((h) => h.classId)).size), icon: BookOpen, tone: "royal" as const },
  ];

  async function createAction(formData: FormData) {
    "use server";
    const result = await createHomework(formData);
    flashResult("/homework", result, "Homework assignment posted to class diary.");
  }

  async function deleteAction(formData: FormData) {
    "use server";
    const result = await deleteHomework(formData);
    flashResult("/homework", result, "Homework entry removed.");
  }

  const defaultDue = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Academics"
        title="Homework & Class Diary"
        description="Assign daily homework and study tasks per class and subject. Families see active assignments automatically in the Parent Portal."
      />

      <StatGrid items={stats} columns={3} />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={canWrite ? "lg:col-span-7 space-y-4" : "lg:col-span-12 space-y-4"}>
          <SectionCard title="Filter by Class">
            <form method="GET" className="flex flex-wrap items-end gap-3">
              <div className="min-w-[220px] flex-1">
                <label className={labelClass}>Class & Section</label>
                <select name="classId" defaultValue={classFilter} className={inputClass}>
                  <option value="">All classes</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} — {cls.section}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-royal/90"
              >
                Filter
              </button>
              {classFilter && (
                <Link
                  href="/homework"
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Clear
                </Link>
              )}
            </form>
          </SectionCard>

          <SectionCard title={`Class Diary Entries (${homeworkList.length})`} padded={false}>
            {homeworkList.length === 0 ? (
              <EmptyState title="No homework entries yet" description="Post an assignment to populate the class diary." />
            ) : (
              <div className="divide-y divide-slate-100">
                {homeworkList.map((item) => {
                  const overdue = item.dueDate < now;
                  const author = item.staff
                    ? `${item.staff.firstName} ${item.staff.lastName}`
                    : item.createdBy?.name ?? "Faculty";
                  return (
                    <div key={item.id} className="space-y-2 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-navy px-2.5 py-0.5 text-[11px] font-bold text-gold">
                              {item.class.name} ({item.class.section})
                            </span>
                            {item.subject && (
                              <span className="rounded-full bg-cyan-50 border border-cyan-200 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-800">
                                {item.subject.name}
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                overdue ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              Due {formatDate(item.dueDate)}
                            </span>
                          </div>
                          <h3 className="mt-2 font-serif text-base font-bold text-navy">{item.title}</h3>
                        </div>
                        {canWrite && (
                          <form action={deleteAction}>
                            <input type="hidden" name="id" value={item.id} />
                            <SubmitButton size="sm" variant="ghost" pendingLabel="…">
                              <Trash2 className="h-4 w-4 text-rose-600" />
                            </SubmitButton>
                          </form>
                        )}
                      </div>
                      <p className="whitespace-pre-line text-sm text-slate-600">{item.description}</p>
                      <p className="text-[11px] text-slate-400">
                        Assigned by {author} on {formatDate(item.createdAt)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>

        {canWrite && (
          <div className="lg:col-span-5">
            <SectionCard title="Post New Homework">
              <form action={createAction} className="space-y-3">
                <div>
                  <label className={labelClass}>Class & Section *</label>
                  <select name="classId" required className={inputClass}>
                    <option value="">Select class…</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} — {cls.section}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Subject (optional)</label>
                  <select name="subjectId" className={inputClass}>
                    <option value="">General / All subjects</option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}{sub.className ? ` — ${sub.className}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Assignment Title *</label>
                  <input name="title" required placeholder="e.g. Chapter 4 Exercise 4.2" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Due Date *</label>
                  <input name="dueDate" type="date" defaultValue={defaultDue} required className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Instructions *</label>
                  <textarea
                    name="description"
                    rows={4}
                    required
                    placeholder="Write clear instructions, page numbers, and submission notes…"
                    className={inputClass}
                  />
                </div>
                <SubmitButton pendingLabel="Posting…" className="w-full">
                  <PlusCircle className="h-4 w-4" /> Post to Class Diary
                </SubmitButton>
              </form>
            </SectionCard>
          </div>
        )}
      </div>
    </div>
  );
}
