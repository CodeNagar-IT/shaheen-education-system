import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import {
  assignSubject,
  removeSubjectAssignment,
  setClassTeacher,
  setStaffStatus,
  updateStaff,
} from "@/app/actions/staff";
import {
  PageHeader,
  SectionCard,
  EmptyState,
  StatusPill,
} from "@/components/dashboard/page-header";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { formatDate, formatPKR } from "@/lib/utils";
import { ArrowLeft, BookOpen, CalendarClock, Coins, Save, Trash2 } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Staff Profile & Assignments | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function StaffDetailPage({ params }: { params: { id: string } }) {
  const user = await requirePermission("staff.read");
  const scope = branchScope(user);
  const canWrite = can(user.role, "staff.write");

  const staff = await prisma.staff.findFirst({
    where: { id: params.id, ...scope },
    include: {
      branch: true,
      classTeacherOf: { orderBy: [{ name: "asc" }, { section: "asc" }] },
      assignments: {
        include: {
          class: { select: { id: true, name: true, section: true } },
          subject: { select: { id: true, name: true, className: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      attendance: { orderBy: { date: "desc" }, take: 15 },
      leaveRequests: { orderBy: { createdAt: "desc" }, take: 10 },
      payrolls: { orderBy: [{ year: "desc" }, { month: "desc" }], take: 12 },
    },
  });

  if (!staff) notFound();

  const [branches, classes, subjects] = await Promise.all([
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
    prisma.schoolClass.findMany({
      where: { branchId: staff.branchId },
      orderBy: [{ name: "asc" }, { section: "asc" }],
    }),
    prisma.subject.findMany({
      where: { branchId: staff.branchId },
      orderBy: [{ className: "asc" }, { name: "asc" }],
    }),
  ]);

  const targetPath = `/staff/${staff.id}`;

  async function saveProfileAction(formData: FormData) {
    "use server";
    const result = await updateStaff(formData);
    flashResult(targetPath, result, "Staff profile updated.");
  }

  async function changeStatusAction(formData: FormData) {
    "use server";
    const result = await setStaffStatus(formData);
    flashResult(targetPath, result, "Employment status updated.");
  }

  async function assignSubjectAction(formData: FormData) {
    "use server";
    const result = await assignSubject(formData);
    flashResult(targetPath, result, "Subject assignment added.");
  }

  async function removeAssignmentAction(formData: FormData) {
    "use server";
    const result = await removeSubjectAssignment(formData);
    flashResult(targetPath, result, "Subject assignment removed.");
  }

  async function setClassTeacherAction(formData: FormData) {
    "use server";
    const result = await setClassTeacher(formData);
    flashResult(targetPath, result, "Class teacher updated.");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/staff"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <PageHeader
            eyebrow={`${staff.employeeNo} • ${staff.branch.name}`}
            title={`${staff.firstName} ${staff.lastName}`}
            description={`${staff.designation} • ${staff.department} • Joined ${formatDate(staff.joiningDate)}`}
          />
        </div>
        <div className="flex items-center gap-2">
          <StatusPill status={staff.status} />
          {canWrite && (
            <form action={changeStatusAction} className="flex items-center gap-2">
              <input type="hidden" name="id" value={staff.id} />
              <select
                name="status"
                defaultValue={staff.status}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="ON_LEAVE">ON LEAVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
              <SubmitButton size="sm" variant="outline" pendingLabel="Saving…">
                Set status
              </SubmitButton>
            </form>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-6">
          <SectionCard title="Employment & Contact Details">
            <form action={saveProfileAction} className="space-y-3">
              <input type="hidden" name="id" value={staff.id} />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>First name</label>
                  <input name="firstName" defaultValue={staff.firstName} disabled={!canWrite} required className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Last name</label>
                  <input name="lastName" defaultValue={staff.lastName} disabled={!canWrite} required className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Designation</label>
                  <input name="designation" defaultValue={staff.designation} disabled={!canWrite} required className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Department</label>
                  <input name="department" defaultValue={staff.department} disabled={!canWrite} className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Phone</label>
                  <input name="phone" defaultValue={staff.phone} disabled={!canWrite} required className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Email</label>
                  <input name="email" type="email" defaultValue={staff.email ?? ""} disabled={!canWrite} className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>CNIC</label>
                  <input name="cnic" defaultValue={staff.cnic ?? ""} disabled={!canWrite} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Qualification</label>
                  <input name="qualification" defaultValue={staff.qualification} disabled={!canWrite} className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Basic Salary (PKR)</label>
                  <input name="salary" type="number" min={0} defaultValue={staff.salary} disabled={!canWrite} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Joining Date</label>
                  <input
                    name="joiningDate"
                    type="date"
                    defaultValue={staff.joiningDate.toISOString().slice(0, 10)}
                    disabled={!canWrite}
                    className={inputClass}
                  />
                </div>
              </div>
              {user.role === "SUPER_ADMIN" && (
                <div>
                  <label className={labelClass}>Campus</label>
                  <select name="branchId" defaultValue={staff.branchId} disabled={!canWrite} className={inputClass}>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className={labelClass}>Address</label>
                <input name="address" defaultValue={staff.address} disabled={!canWrite} className={inputClass} />
              </div>
              {canWrite && (
                <SubmitButton pendingLabel="Saving…">
                  <Save className="h-4 w-4" /> Save Profile Changes
                </SubmitButton>
              )}
            </form>
          </SectionCard>

          <SectionCard title="Recent Payroll Slips" padded={false}>
            {staff.payrolls.length === 0 ? (
              <EmptyState title="No payroll slips yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5 text-right">Basic</th>
                      <th className="px-4 py-2.5 text-right">Net</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staff.payrolls.map((slip) => (
                      <tr key={slip.id}>
                        <td className="px-4 py-2.5 font-semibold text-navy">
                          <Coins className="mr-1.5 inline h-3.5 w-3.5 text-gold" />
                          {slip.month} {slip.year}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">{formatPKR(slip.basic)}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-navy">{formatPKR(slip.net)}</td>
                        <td className="px-4 py-2.5">
                          <StatusPill status={slip.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>

        <div className="lg:col-span-6 space-y-6">
          <SectionCard
            title="Class Teacher & Subject Assignments"
            description="Used by the Timetable scheduler and Homework diary."
          >
            <div className="space-y-4">
              <div>
                <p className={labelClass}>Class Teacher Of</p>
                {staff.classTeacherOf.length === 0 ? (
                  <p className="text-xs text-slate-500">Not assigned as class teacher yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {staff.classTeacherOf.map((cls) => (
                      <span
                        key={cls.id}
                        className="rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800"
                      >
                        {cls.name} — {cls.section}
                      </span>
                    ))}
                  </div>
                )}

                {canWrite && classes.length > 0 && (
                  <form action={setClassTeacherAction} className="mt-3 flex gap-2">
                    <input type="hidden" name="staffId" value={staff.id} />
                    <select name="classId" required className={inputClass}>
                      <option value="">Assign as class teacher of…</option>
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} — {cls.section}
                        </option>
                      ))}
                    </select>
                    <SubmitButton size="sm" variant="outline" pendingLabel="Assigning…">
                      Assign
                    </SubmitButton>
                  </form>
                )}
              </div>

              <div className="border-t border-slate-100 pt-4">
                <p className={labelClass}>Subject Teaching Loads ({staff.assignments.length})</p>
                {staff.assignments.length === 0 ? (
                  <p className="text-xs text-slate-500">No subjects assigned yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {staff.assignments.map((item) => (
                      <li key={item.id} className="flex items-center justify-between px-3 py-2 text-xs">
                        <span className="flex items-center gap-2 font-medium text-navy">
                          <BookOpen className="h-3.5 w-3.5 text-cyan-600" />
                          {item.subject.name} • {item.class.name} ({item.class.section})
                        </span>
                        {canWrite && (
                          <form action={removeAssignmentAction}>
                            <input type="hidden" name="id" value={item.id} />
                            <SubmitButton size="sm" variant="ghost" pendingLabel="…">
                              <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            </SubmitButton>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {canWrite && classes.length > 0 && subjects.length > 0 && (
                  <form action={assignSubjectAction} className="mt-3 grid gap-2 sm:grid-cols-12">
                    <input type="hidden" name="staffId" value={staff.id} />
                    <select name="classId" required className={`${inputClass} sm:col-span-5`}>
                      <option value="">Class…</option>
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} — {cls.section}
                        </option>
                      ))}
                    </select>
                    <select name="subjectId" required className={`${inputClass} sm:col-span-5`}>
                      <option value="">Subject…</option>
                      {subjects.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name}{sub.className ? ` (${sub.className})` : ""}
                        </option>
                      ))}
                    </select>
                    <SubmitButton size="sm" className="sm:col-span-2" pendingLabel="…">
                      Add
                    </SubmitButton>
                  </form>
                )}
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Recent Attendance & Leaves" padded={false}>
            <div className="grid divide-y divide-slate-100">
              {staff.attendance.slice(0, 8).map((row) => (
                <div key={row.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <span className="font-medium text-navy">{formatDate(row.date)}</span>
                  <span className="font-mono text-slate-500">
                    {row.checkIn ?? "—"} → {row.checkOut ?? "—"}
                  </span>
                  <StatusPill status={row.status} />
                </div>
              ))}
              {staff.attendance.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-400">No attendance logs yet.</div>
              )}
            </div>
            {staff.leaveRequests.length > 0 && (
              <div className="border-t border-slate-100 px-4 py-3">
                <p className={labelClass}>Leave history</p>
                <div className="space-y-2">
                  {staff.leaveRequests.map((lv) => (
                    <div key={lv.id} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 text-slate-700">
                        <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                        {lv.type}: {formatDate(lv.fromDate)} → {formatDate(lv.toDate)}
                      </span>
                      <StatusPill status={lv.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
