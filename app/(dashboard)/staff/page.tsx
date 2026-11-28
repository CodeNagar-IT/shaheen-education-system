import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { createStaff } from "@/app/actions/staff";
import {
  PageHeader,
  SectionCard,
  EmptyState,
  StatusPill,
  HeaderLink,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { formatPKR } from "@/lib/utils";
import {
  BadgeCheck,
  CalendarClock,
  Coins,
  Download,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Staff & Teachers Directory | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function StaffDirectoryPage({
  searchParams,
}: {
  searchParams: { q?: string; department?: string; status?: string; branchId?: string };
}) {
  const user = await requirePermission("staff.read");
  const scope = branchScope(user);
  const canWrite = can(user.role, "staff.write");

  const q = searchParams.q?.trim() ?? "";
  const department = searchParams.department?.trim() ?? "";
  const status = searchParams.status?.trim() ?? "";
  const branchId = user.role === "SUPER_ADMIN" ? searchParams.branchId?.trim() ?? "" : "";

  const where = {
    ...scope,
    ...(branchId ? { branchId } : {}),
    ...(department ? { department } : {}),
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { firstName: { contains: q } },
            { lastName: { contains: q } },
            { employeeNo: { contains: q } },
            { designation: { contains: q } },
            { phone: { contains: q } },
          ],
        }
      : {}),
  };

  const [staff, allStaff, branches, pendingLeaves] = await Promise.all([
    prisma.staff.findMany({
      where,
      include: {
        branch: { select: { name: true, code: true } },
        classTeacherOf: { select: { name: true, section: true } },
        _count: { select: { assignments: true } },
      },
      orderBy: [{ status: "asc" }, { employeeNo: "asc" }],
    }),
    prisma.staff.findMany({
      where: scope,
      select: { status: true, salary: true, department: true },
    }),
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
    prisma.leaveRequest.count({
      where: {
        status: "PENDING",
        ...(scope.branchId ? { staff: { branchId: scope.branchId } } : {}),
      },
    }),
  ]);

  const activeCount = allStaff.filter((s) => s.status === "ACTIVE").length;
  const onLeaveCount = allStaff.filter((s) => s.status === "ON_LEAVE").length;
  const monthlySalary = allStaff
    .filter((s) => s.status === "ACTIVE")
    .reduce((sum, s) => sum + s.salary, 0);
  const departments = Array.from(new Set(allStaff.map((s) => s.department))).sort();

  const stats = [
    {
      label: "Total Staff",
      value: String(allStaff.length),
      hint: `${departments.length} departments`,
      icon: Users,
      tone: "navy" as const,
    },
    {
      label: "Active Faculty & Staff",
      value: String(activeCount),
      hint: `${onLeaveCount} currently on leave`,
      icon: UserCheck,
      tone: "emerald" as const,
    },
    {
      label: "Pending Leave Requests",
      value: String(pendingLeaves),
      hint: "Awaiting decision",
      icon: CalendarClock,
      tone: pendingLeaves > 0 ? ("gold" as const) : ("slate" as const),
    },
    {
      label: "Monthly Base Payroll",
      value: formatPKR(monthlySalary),
      hint: "Active staff gross basic",
      icon: Coins,
      tone: "royal" as const,
    },
  ];

  async function addStaffAction(formData: FormData) {
    "use server";
    const result = await createStaff(formData);
    flashResult("/staff", result, "Staff member added to the directory.");
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="People & HR"
        title="Teachers & Staff Directory"
        description="Manage faculty profiles, subject and class-teacher assignments, daily staff attendance, leave approvals, and payroll."
        actions={
          <>
            {can(user.role, "staff.attendance") && (
              <HeaderLink href="/staff/attendance" tone="outline">
                Staff Attendance
              </HeaderLink>
            )}
            {can(user.role, "staff.leave") && (
              <HeaderLink href="/staff/leaves" tone="outline">
                Leaves ({pendingLeaves})
              </HeaderLink>
            )}
            {can(user.role, "staff.payroll") && (
              <HeaderLink href="/staff/payroll" tone="gold">
                Payroll
              </HeaderLink>
            )}
            {can(user.role, "bulk.read") && (
              <a
                href={`/api/export/staff?format=csv${branchId ? `&branchId=${branchId}` : ""}`}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" /> Export CSV
              </a>
            )}
          </>
        }
      />

      <StatGrid items={stats} />

      <SectionCard title="Filter directory">
        <form method="GET" className="grid gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-4">
            <label className={labelClass}>Search</label>
            <input
              name="q"
              defaultValue={q}
              placeholder="Name, employee no, designation, phone…"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-3">
            <label className={labelClass}>Department</label>
            <select name="department" defaultValue={department} className={inputClass}>
              <option value="">All departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Status</label>
            <select name="status" defaultValue={status} className={inputClass}>
              <option value="">All statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="ON_LEAVE">ON LEAVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>
          {user.role === "SUPER_ADMIN" && (
            <div className="sm:col-span-3">
              <label className={labelClass}>Campus</label>
              <select name="branchId" defaultValue={branchId} className={inputClass}>
                <option value="">All campuses</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="sm:col-span-12 flex flex-wrap gap-2">
            <button
              type="submit"
              className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-royal/90"
            >
              Apply filters
            </button>
            {(q || department || status || branchId) && (
              <Link
                href="/staff"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Reset
              </Link>
            )}
          </div>
        </form>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={canWrite ? "lg:col-span-8" : "lg:col-span-12"}>
          <SectionCard
            title={`Staff Roster (${staff.length})`}
            description="Open any profile to edit details, assign subjects/classes, or inspect attendance and payroll."
            padded={false}
          >
            {staff.length === 0 ? (
              <EmptyState
                title="No staff members match these filters"
                description="Adjust your search filters or add a new staff member."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Emp #</th>
                      <th className="px-4 py-3">Name & Role</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Teaching</th>
                      <th className="px-4 py-3 text-right">Salary</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staff.map((member) => (
                      <tr key={member.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-bold text-slate-700">
                          {member.employeeNo}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-navy">
                            {member.firstName} {member.lastName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {member.designation} • {member.phone}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <p className="font-semibold text-slate-700">{member.department}</p>
                          <p className="text-[11px] text-slate-400">{member.branch.code}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <p>{member._count.assignments} subject(s)</p>
                          {member.classTeacherOf.length > 0 && (
                            <p className="text-[11px] text-cyan-700 font-medium">
                              CT: {member.classTeacherOf.map((c) => `${c.name}-${c.section}`).join(", ")}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-navy">
                          {formatPKR(member.salary)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill status={member.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/staff/${member.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy/90"
                          >
                            <BadgeCheck className="h-3.5 w-3.5 text-gold" /> Manage
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>

        {canWrite && (
          <div className="lg:col-span-4">
            <SectionCard
              title="Add Staff Member"
              description="Employee numbers auto-generate if left blank."
            >
              <form action={addStaffAction} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>First name *</label>
                    <input name="firstName" required className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Last name *</label>
                    <input name="lastName" required className={inputClass} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Designation *</label>
                    <input
                      name="designation"
                      required
                      placeholder="e.g. Science Teacher"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Department</label>
                    <input
                      name="department"
                      defaultValue="Academics"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Phone *</label>
                    <input name="phone" required placeholder="03xx-xxxxxxx" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Email</label>
                    <input name="email" type="email" className={inputClass} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Monthly Salary (PKR)</label>
                    <input name="salary" type="number" min={0} defaultValue={45000} className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Joining Date</label>
                    <input
                      name="joiningDate"
                      type="date"
                      defaultValue={new Date().toISOString().slice(0, 10)}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Qualification</label>
                    <input name="qualification" placeholder="M.Sc / M.A / B.Ed" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Employee No (optional)</label>
                    <input name="employeeNo" placeholder="Auto" className={inputClass} />
                  </div>
                </div>

                {user.role === "SUPER_ADMIN" && (
                  <div>
                    <label className={labelClass}>Campus *</label>
                    <select name="branchId" defaultValue={branches[0]?.id} className={inputClass}>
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
                  <input name="address" placeholder="Muzaffarabad" className={inputClass} />
                </div>

                <SubmitButton pendingLabel="Adding…" className="w-full">
                  <UserPlus className="h-4 w-4" /> Register Staff Member
                </SubmitButton>
              </form>
            </SectionCard>
          </div>
        )}
      </div>
    </div>
  );
}
