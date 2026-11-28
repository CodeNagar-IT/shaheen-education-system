import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { flashResult } from "@/lib/flash";
import { decideLeave, requestLeave } from "@/app/actions/staff";
import {
  PageHeader,
  SectionCard,
  EmptyState,
  StatusPill,
  HeaderLink,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { formatDate } from "@/lib/utils";
import { CalendarClock, CheckCircle2, Clock, XCircle } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Staff Leave Requests | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function StaffLeavesPage({
  searchParams,
}: {
  searchParams: { status?: string };
}) {
  const user = await requirePermission("staff.leave");
  const scope = branchScope(user);
  const statusFilter = searchParams.status?.trim() ?? "";

  const [leaves, allLeaves, staffList] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: {
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(scope.branchId ? { staff: { branchId: scope.branchId } } : {}),
      },
      include: {
        staff: { select: { id: true, firstName: true, lastName: true, employeeNo: true, designation: true } },
        decidedBy: { select: { name: true, email: true } },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    }),
    prisma.leaveRequest.findMany({
      where: scope.branchId ? { staff: { branchId: scope.branchId } } : {},
      select: { status: true },
    }),
    prisma.staff.findMany({
      where: { ...scope, status: { not: "INACTIVE" } },
      select: { id: true, firstName: true, lastName: true, employeeNo: true },
      orderBy: { employeeNo: "asc" },
    }),
  ]);

  const pendingCount = allLeaves.filter((l) => l.status === "PENDING").length;
  const approvedCount = allLeaves.filter((l) => l.status === "APPROVED").length;
  const rejectedCount = allLeaves.filter((l) => l.status === "REJECTED").length;

  const stats = [
    { label: "Total Requests", value: String(allLeaves.length), icon: CalendarClock, tone: "navy" as const },
    { label: "Pending Review", value: String(pendingCount), icon: Clock, tone: pendingCount > 0 ? ("gold" as const) : ("slate" as const) },
    { label: "Approved", value: String(approvedCount), icon: CheckCircle2, tone: "emerald" as const },
    { label: "Rejected", value: String(rejectedCount), icon: XCircle, tone: "rose" as const },
  ];

  async function requestAction(formData: FormData) {
    "use server";
    const result = await requestLeave(formData);
    flashResult("/staff/leaves", result, "Leave request submitted.");
  }

  async function decideAction(formData: FormData) {
    "use server";
    const result = await decideLeave(formData);
    flashResult("/staff/leaves", result, "Leave decision recorded.");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="People & HR"
        title="Staff Leave Requests"
        description="Submit, review, and approve or decline leave requests with automatic audit logging and email notification queuing."
        actions={
          <>
            <HeaderLink href="/staff" tone="outline">Staff Directory</HeaderLink>
            <HeaderLink href="/staff/attendance" tone="outline">Staff Attendance</HeaderLink>
          </>
        }
      />

      <StatGrid items={stats} />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap gap-2">
            {["", "PENDING", "APPROVED", "REJECTED"].map((tab) => (
              <Link
                key={tab || "ALL"}
                href={tab ? `/staff/leaves?status=${tab}` : "/staff/leaves"}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === tab
                    ? "bg-navy text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {tab || "ALL"}
              </Link>
            ))}
          </div>

          <SectionCard title={`Leave Applications (${leaves.length})`} padded={false}>
            {leaves.length === 0 ? (
              <EmptyState title="No leave requests in this view" />
            ) : (
              <div className="divide-y divide-slate-100">
                {leaves.map((lv) => (
                  <div key={lv.id} className="space-y-3 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-navy">
                          <Link href={`/staff/${lv.staff.id}`} className="hover:underline">
                            {lv.staff.firstName} {lv.staff.lastName}
                          </Link>{" "}
                          <span className="font-mono text-xs text-slate-400">({lv.staff.employeeNo})</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {lv.staff.designation} • {lv.type} leave • {formatDate(lv.fromDate)} → {formatDate(lv.toDate)}
                        </p>
                      </div>
                      <StatusPill status={lv.status} />
                    </div>
                    <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{lv.reason}</p>
                    {lv.status === "PENDING" ? (
                      <form action={decideAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={lv.id} />
                        <input
                          name="note"
                          placeholder="Optional decision note…"
                          className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <SubmitButton name="decision" value="APPROVED" size="sm" variant="success" pendingLabel="Approving…">
                          Approve
                        </SubmitButton>
                        <SubmitButton name="decision" value="REJECTED" size="sm" variant="danger" pendingLabel="Rejecting…">
                          Reject
                        </SubmitButton>
                      </form>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Decided by {lv.decidedBy?.name ?? lv.decidedBy?.email ?? "Administration"}
                        {lv.decidedAt ? ` on ${formatDate(lv.decidedAt)}` : ""}
                        {lv.decisionNote ? ` — "${lv.decisionNote}"` : ""}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        <div className="lg:col-span-4">
          <SectionCard title="Submit Leave Request">
            <form action={requestAction} className="space-y-3">
              <div>
                <label className={labelClass}>Staff Member *</label>
                <select name="staffId" required className={inputClass}>
                  <option value="">Select staff member…</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.employeeNo} — {s.firstName} {s.lastName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Leave Type *</label>
                <select name="type" defaultValue="CASUAL" className={inputClass}>
                  <option value="CASUAL">CASUAL</option>
                  <option value="MEDICAL">MEDICAL</option>
                  <option value="ANNUAL">ANNUAL</option>
                  <option value="UNPAID">UNPAID</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>From *</label>
                  <input name="fromDate" type="date" required className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>To *</label>
                  <input name="toDate" type="date" required className={inputClass} />
                </div>
              </div>
              <div>
                <label className={labelClass}>Reason *</label>
                <textarea name="reason" rows={3} required className={inputClass} placeholder="Brief explanation…" />
              </div>
              <SubmitButton pendingLabel="Submitting…" className="w-full">
                Submit Request
              </SubmitButton>
            </form>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
