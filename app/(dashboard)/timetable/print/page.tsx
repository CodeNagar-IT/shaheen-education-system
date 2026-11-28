import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { EmptyState, HeaderLink } from "@/components/dashboard/page-header";
import { PrintButton } from "@/components/dashboard/print-button";
import { Emblem } from "@/components/public/emblem";
import { DAYS } from "@/lib/timetable";
import { ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Print timetable | SES Portal" };

export default async function PrintTimetablePage({
  searchParams,
}: {
  searchParams: { classId?: string; branchId?: string };
}) {
  const user = await requirePermission("timetable.read");
  const branches = await prisma.branch.findMany({ orderBy: [{ isMain: "desc" }] });
  const branchId =
    user.role === "SUPER_ADMIN"
      ? searchParams.branchId || branches.find((branch) => branch.isMain)?.id || branches[0]?.id || ""
      : user.branchId ?? branches[0]?.id ?? "";

  const classes = await prisma.schoolClass.findMany({
    where: { branchId },
    orderBy: [{ name: "asc" }, { section: "asc" }],
  });
  const classId =
    searchParams.classId && classes.some((item) => item.id === searchParams.classId)
      ? searchParams.classId
      : classes[0]?.id ?? "";

  const [periods, entries, schoolBranch] = await Promise.all([
    prisma.period.findMany({ where: { branchId }, orderBy: { order: "asc" } }),
    classId
      ? prisma.timetableEntry.findMany({
          where: { classId },
          include: { subject: true, staff: true, room: true },
        })
      : Promise.resolve([]),
    prisma.branch.findUnique({ where: { id: branchId } }),
  ]);

  const grid = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) grid.set(`${entry.dayOfWeek}|${entry.periodId}`, entry);
  const selectedClass = classes.find((item) => item.id === classId);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 print:p-0">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/timetable"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Back to timetable"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="font-serif text-lg font-bold text-navy">Weekly timetable sheet</h1>
            <p className="text-xs text-slate-500">Select a class section, then print or save as PDF.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form method="GET" className="flex items-center gap-2">
            <select
              name="classId"
              defaultValue={classId}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
            >
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} — {item.section}
                </option>
              ))}
            </select>
            <button type="submit" className="rounded-lg bg-royal px-3 py-1.5 text-xs font-semibold text-white">
              Load
            </button>
          </form>
          <PrintButton label="Print / Save PDF" />
        </div>
      </div>

      {!selectedClass ? (
        <EmptyState title="No class section found" description="Create a class section to print its timetable." />
      ) : (
        <div className="print-sheet rounded-2xl border border-slate-300 bg-white p-6 text-slate-900">
          <header className="flex items-center gap-4 border-b-2 border-slate-800 pb-3">
            <Emblem className="h-14 w-14" />
            <div className="flex-1">
              <h2 className="font-serif text-xl font-black uppercase tracking-tight">Shaheen Education System</h2>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700">
                {schoolBranch?.name ?? "Main Campus"} • Muzaffarabad
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Class timetable</p>
              <p className="font-serif text-lg font-bold">
                {selectedClass.name} — {selectedClass.section}
              </p>
              <p className="text-[10px] text-slate-500">Weekly schedule</p>
            </div>
          </header>

          <table className="mt-4 w-full border-collapse text-left text-[11px]">
            <thead>
              <tr>
                <th className="border border-slate-400 bg-slate-100 px-2 py-1.5">Period</th>
                {DAYS.map((day) => (
                  <th key={day.value} className="border border-slate-400 bg-slate-100 px-2 py-1.5">
                    {day.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) => (
                <tr key={period.id}>
                  <th className="border border-slate-400 bg-slate-50 px-2 py-1.5 text-left">
                    <span className="block font-bold">{period.name}</span>
                    <span className="block font-mono text-[9px] text-slate-600">
                      {period.startTime}–{period.endTime}
                    </span>
                  </th>
                  {DAYS.map((day) => {
                    const entry = grid.get(`${day.value}|${period.id}`);
                    if (period.isBreak) {
                      return (
                        <td key={day.value} className="border border-slate-400 bg-amber-50 px-2 py-1.5 text-center text-[9px] font-semibold uppercase text-amber-800">
                          Break
                        </td>
                      );
                    }
                    return (
                      <td key={day.value} className="border border-slate-400 px-2 py-1.5 align-top">
                        {entry ? (
                          <>
                            <span className="block font-bold">{entry.subject.name}</span>
                            <span className="block text-[9px] text-slate-600">
                              {entry.staff.firstName} {entry.staff.lastName}
                            </span>
                            <span className="block font-mono text-[9px] text-slate-500">{entry.room.name}</span>
                          </>
                        ) : (
                          <span className="block text-center text-slate-300">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          <footer className="mt-6 flex items-end justify-between text-[10px] text-slate-600">
            <div>
              <div className="mb-1 w-40 border-b border-slate-400" />
              <p>Class teacher</p>
            </div>
            <p className="max-w-xs text-right">
              Generated by the SES Portal. Any change to this sheet requires re-printing.
            </p>
            <div className="text-right">
              <div className="mb-1 w-40 border-b border-slate-400" />
              <p>Principal</p>
            </div>
          </footer>
        </div>
      )}

      <div className="no-print">
        <HeaderLink href="/timetable" tone="outline">
          Back to timetable builder
        </HeaderLink>
      </div>
    </div>
  );
}
