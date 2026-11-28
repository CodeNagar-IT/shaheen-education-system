import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { PageHeader, SectionCard, EmptyState, HeaderLink } from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SlotChecker } from "@/components/timetable/slot-checker";
import { deleteTimetableEntry, copyScheduleDay } from "@/app/actions/timetable";
import { DAYS, dayLabel } from "@/lib/timetable";
import { CalendarClock, Clock, DoorOpen, Users2, Trash2, Copy } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Timetable | SES Portal" };

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: { branchId?: string; classId?: string; day?: string };
}) {
  const user = await requirePermission("timetable.read");
  const canWrite = can(user.role, "timetable.write");

  const branches = await prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] });
  const branchId =
    user.role === "SUPER_ADMIN"
      ? searchParams.branchId || branches.find((branch) => branch.isMain)?.id || branches[0]?.id || ""
      : user.branchId ?? branches[0]?.id ?? "";

  if (!branchId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Timetable" description="No campus is configured yet." />
        <EmptyState title="Add a campus first" description="Timetables belong to a campus. Create one in the seed/bootstrap step." />
      </div>
    );
  }

  const [classes, periods, rooms, staff, subjects] = await Promise.all([
    prisma.schoolClass.findMany({ where: { branchId }, orderBy: [{ name: "asc" }, { section: "asc" }] }),
    prisma.period.findMany({ where: { branchId }, orderBy: { order: "asc" } }),
    prisma.room.findMany({ where: { branchId }, orderBy: { name: "asc" } }),
    prisma.staff.findMany({
      where: { branchId, status: "ACTIVE" },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
    prisma.subject.findMany({ where: { branchId }, orderBy: [{ className: "asc" }, { name: "asc" }] }),
  ]);

  const selectedClassId =
    searchParams.classId && classes.some((item) => item.id === searchParams.classId)
      ? searchParams.classId
      : classes[0]?.id ?? "";

  const [entries, workload, totalScheduled] = await Promise.all([
    selectedClassId
      ? prisma.timetableEntry.findMany({
          where: { classId: selectedClassId },
          include: { subject: true, staff: true, room: true, period: true },
        })
      : Promise.resolve([]),
    prisma.timetableEntry.groupBy({
      by: ["staffId"],
      where: { branchId },
      _count: { _all: true },
    }),
    prisma.timetableEntry.count({ where: { branchId } }),
  ]);

  const grid = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) grid.set(`${entry.dayOfWeek}|${entry.periodId}`, entry);

  const teachingPeriods = periods.filter((period) => !period.isBreak);
  const capacity = teachingPeriods.length * DAYS.length;
  const freeSlots = Math.max(0, capacity - entries.length);
  const selectedClass = classes.find((item) => item.id === selectedClassId);
  const staffById = new Map(staff.map((member) => [member.id, member]));

  const stats = [
    { label: "Class sections", value: String(classes.length), icon: Users2, tone: "navy" as const },
    { label: "Periods / day", value: String(teachingPeriods.length), icon: Clock, tone: "royal" as const },
    { label: "Rooms", value: String(rooms.length), icon: DoorOpen, tone: "gold" as const },
    {
      label: "Scheduled slots",
      value: String(totalScheduled),
      hint: selectedClass ? `${entries.length} for ${selectedClass.name} ${selectedClass.section}` : undefined,
      icon: CalendarClock,
      tone: "emerald" as const,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Academics"
        title="Timetable & scheduling"
        description="Build the weekly grid for every class section. The section, teacher and room are all protected against double-booking."
        actions={
          <>
            {canWrite && <HeaderLink href="/timetable/settings" tone="outline">Rooms, periods & subjects</HeaderLink>}
            <HeaderLink href="/timetable/print" tone="navy">Print timetable</HeaderLink>
          </>
        }
      />

      <StatGrid items={stats} />

      <form method="GET" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        {user.role === "SUPER_ADMIN" && (
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Campus</span>
            <select
              name="branchId"
              defaultValue={branchId}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Class section</span>
          <select name="classId" defaultValue={selectedClassId} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            {classes.length === 0 && <option value="">No class sections</option>}
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} — {item.section}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          Load grid
        </button>
        <p className="ml-auto text-xs text-slate-500">
          {freeSlots} free of {capacity} weekly slots
        </p>
      </form>

      {canWrite && selectedClassId && (
        <SectionCard
          title="Schedule a period"
          description="Availability is checked live as you choose; saving re-validates on the server."
        >
          <SlotChecker
            classes={classes.map((item) => ({ id: item.id, name: item.name, section: item.section }))}
            periods={periods.map((period) => ({
              id: period.id,
              name: period.name,
              startTime: period.startTime,
              endTime: period.endTime,
            }))}
            subjects={subjects.map((subject) => ({
              id: subject.id,
              name: subject.name,
              className: subject.className,
            }))}
            staff={staff.map((member) => ({
              id: member.id,
              name: `${member.firstName} ${member.lastName}`,
              designation: member.designation,
            }))}
            rooms={rooms.map((room) => ({ id: room.id, name: room.name }))}
          />
        </SectionCard>
      )}

      <SectionCard
        title={selectedClass ? `Weekly grid — ${selectedClass.name} ${selectedClass.section}` : "Weekly grid"}
        description="Each cell shows the subject, assigned teacher and room."
        padded={false}
      >
        {classes.length === 0 || periods.length === 0 ? (
          <EmptyState
            title="Nothing to schedule yet"
            description="Create class sections, periods and subjects first."
            action={canWrite ? <HeaderLink href="/timetable/settings" tone="navy">Open setup</HeaderLink> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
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
                      {period.isBreak && (
                        <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                          Break
                        </span>
                      )}
                    </th>
                    {DAYS.map((day) => {
                      const entry = grid.get(`${day.value}|${period.id}`);
                      return (
                        <td key={day.value} className="border-b border-slate-100 px-2 py-2 align-top">
                          {period.isBreak ? (
                            <span className="block px-1 py-2 text-center text-[11px] text-amber-700">—</span>
                          ) : entry ? (
                            <div className="group relative rounded-lg border border-cyan-500/20 bg-cyan-50/60 px-2 py-1.5">
                              <p className="text-xs font-bold leading-tight text-navy">{entry.subject.name}</p>
                              <p className="mt-0.5 truncate text-[11px] text-slate-600">
                                {entry.staff.firstName} {entry.staff.lastName}
                              </p>
                              <p className="font-mono text-[10px] text-slate-500">{entry.room.name}</p>
                              {canWrite && (
                                <form
                                  action={async (formData) => {
                                    "use server";
                                    const result = await deleteTimetableEntry(formData);
                                    flashResult("/timetable", result, "Period removed from the timetable");
                                  }}
                                  className="absolute right-1 top-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100"
                                >
                                  <input type="hidden" name="id" value={entry.id} />
                                  <button
                                    type="submit"
                                    title="Remove period"
                                    aria-label={`Remove ${entry.subject.name} on ${dayLabel(day.value)}`}
                                    className="rounded bg-white/90 p-1 text-rose-600 shadow-sm hover:bg-rose-50"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </form>
                              )}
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

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Teacher workload" description="Weekly teaching periods per staff member.">
          {workload.length === 0 ? (
            <EmptyState title="No periods scheduled" />
          ) : (
            <ul className="space-y-2">
              {workload
                .map((row) => ({ staff: staffById.get(row.staffId), count: row._count._all }))
                .filter((row) => row.staff)
                .sort((a, b) => b.count - a.count)
                .map((row) => (
                  <li key={row.staff!.id} className="flex items-center gap-3">
                    <span className="w-40 truncate text-sm text-slate-700">
                      {row.staff!.firstName} {row.staff!.lastName}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-cyan-500"
                        style={{ width: `${Math.min(100, (row.count / Math.max(1, capacity)) * 100)}%` }}
                      />
                    </div>
                    <span className="w-16 text-right font-mono text-xs text-slate-600">{row.count} periods</span>
                  </li>
                ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Copy a day" description="Clone one day's schedule onto another day; conflicting slots are skipped.">
          {canWrite && selectedClassId ? (
            <form
              action={async (formData) => {
                "use server";
                const result = await copyScheduleDay(formData);
                if (!result.ok) flashResult("/timetable", result, "Schedule copied");
                flashResult("/timetable", { ok: true }, result.error ?? "Schedule copied");
              }}
              className="grid gap-3 sm:grid-cols-3"
            >
              <input type="hidden" name="classId" value={selectedClassId} />
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">From</span>
                <select name="fromDay" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue="1">
                  {DAYS.map((day) => (
                    <option key={day.value} value={day.value}>
                      {day.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">To</span>
                <select name="toDay" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue="2">
                  {DAYS.map((day) => (
                    <option key={day.value} value={day.value}>
                      {day.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end">
                <button type="submit" className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <Copy className="h-4 w-4" /> Copy day
                </button>
              </div>
            </form>
          ) : (
            <EmptyState title="Select a class to copy its schedule" />
          )}
        </SectionCard>
      </div>

      <p className="text-xs text-slate-500">
        Need to change the bell schedule? <Link href="/timetable/settings" className="font-semibold text-royal hover:underline">Manage periods, rooms, subjects and class sections</Link>.
      </p>
    </div>
  );
}
