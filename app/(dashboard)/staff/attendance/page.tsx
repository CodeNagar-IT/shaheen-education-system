import type { Metadata } from "next";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { flashResult } from "@/lib/flash";
import { saveStaffAttendance } from "@/app/actions/staff";
import {
  PageHeader,
  SectionCard,
  EmptyState,
  HeaderLink,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { formatDate } from "@/lib/utils";
import { CalendarClock, CheckCircle2, Clock, Users, XCircle } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Staff Attendance Register | SES Portal" };

export default async function StaffAttendancePage({
  searchParams,
}: {
  searchParams: { date?: string };
}) {
  const user = await requirePermission("staff.attendance");
  const scope = branchScope(user);

  const todayIso = new Date().toISOString().slice(0, 10);
  const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date ?? "")
    ? searchParams.date!
    : todayIso;

  const [y, m, d] = dateIso.split("-").map(Number);
  const day = new Date(y, m - 1, d);
  const nextDay = new Date(day);
  nextDay.setDate(nextDay.getDate() + 1);

  const staffList = await prisma.staff.findMany({
    where: { ...scope, status: { not: "INACTIVE" } },
    include: {
      branch: { select: { code: true } },
      attendance: {
        where: { date: { gte: day, lt: nextDay } },
      },
    },
    orderBy: [{ department: "asc" }, { employeeNo: "asc" }],
  });

  const counts = staffList.reduce(
    (acc, member) => {
      const status = member.attendance[0]?.status;
      if (status === "PRESENT") acc.present += 1;
      else if (status === "ABSENT") acc.absent += 1;
      else if (status === "LATE") acc.late += 1;
      else if (status === "LEAVE") acc.leave += 1;
      return acc;
    },
    { present: 0, absent: 0, late: 0, leave: 0 }
  );

  const stats = [
    { label: "Active Staff", value: String(staffList.length), hint: formatDate(day), icon: Users, tone: "navy" as const },
    { label: "Present", value: String(counts.present), icon: CheckCircle2, tone: "emerald" as const },
    { label: "Late", value: String(counts.late), icon: Clock, tone: "gold" as const },
    { label: "Absent / Leave", value: String(counts.absent + counts.leave), hint: `${counts.absent} absent · ${counts.leave} leave`, icon: XCircle, tone: "rose" as const },
  ];

  async function saveAction(formData: FormData) {
    "use server";
    const result = await saveStaffAttendance(formData);
    flashResult(`/staff/attendance?date=${dateIso}`, result, `Saved staff register for ${dateIso}.`);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="People & HR"
        title="Daily Staff Attendance"
        description="Record faculty and staff check-in, check-out, and leave status for any working day."
        actions={
          <>
            <HeaderLink href="/staff" tone="outline">Staff Directory</HeaderLink>
            <HeaderLink href="/staff/leaves" tone="outline">Leave Requests</HeaderLink>
          </>
        }
      />

      <StatGrid items={stats} />

      <SectionCard title="Select register date">
        <form method="GET" className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Date
            </label>
            <input
              type="date"
              name="date"
              defaultValue={dateIso}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-royal/90"
          >
            Load register
          </button>
        </form>
      </SectionCard>

      <SectionCard
        title={`Register — ${formatDate(day)}`}
        description="Save writes all visible rows and records an audit entry."
        padded={false}
      >
        {staffList.length === 0 ? (
          <EmptyState title="No active staff found for your campus" />
        ) : (
          <form action={saveAction}>
            <input type="hidden" name="date" value={dateIso} />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Emp #</th>
                    <th className="px-4 py-3">Staff Member</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Check-in</th>
                    <th className="px-4 py-3">Check-out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffList.map((member) => {
                    const entry = member.attendance[0];
                    const currentStatus = entry?.status ?? (member.status === "ON_LEAVE" ? "LEAVE" : "PRESENT");
                    return (
                      <tr key={member.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-bold text-slate-700">
                          <input type="hidden" name="staffId" value={member.id} />
                          {member.employeeNo}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-navy">
                            {member.firstName} {member.lastName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {member.designation} • {member.department}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-3 text-xs font-semibold">
                            {(["PRESENT", "LATE", "ABSENT", "LEAVE"] as const).map((opt) => (
                              <label key={opt} className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="radio"
                                  name={`status-${member.id}`}
                                  value={opt}
                                  defaultChecked={currentStatus === opt}
                                  className="h-3.5 w-3.5"
                                />
                                <span>{opt}</span>
                              </label>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="time"
                            name={`check-in-${member.id}`}
                            defaultValue={entry?.checkIn ?? "08:00"}
                            className="rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="time"
                            name={`check-out-${member.id}`}
                            defaultValue={entry?.checkOut ?? "14:00"}
                            className="rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-4">
              <SubmitButton pendingLabel="Saving register…">
                <CalendarClock className="h-4 w-4" /> Save Staff Register
              </SubmitButton>
            </div>
          </form>
        )}
      </SectionCard>
    </div>
  );
}
