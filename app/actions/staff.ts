"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { branchScope, requirePermission } from "@/lib/session-guard";
import { recordAudit, recordBulkAudit } from "@/lib/audit";
import { formatDate } from "@/lib/utils";

/**
 * Staff & Teacher Management — server actions.
 *
 * Conventions:
 *  - Authorisation is the first statement of every action (`requirePermission`),
 *    so parallel mutations from other tabs can never bypass RBAC.
 *  - Bad input always comes back as `{ ok: false, error }`; nothing is thrown for
 *    validation problems. Redirects (NEXT_REDIRECT) only happen in page forms.
 *  - Every mutation is audited after the write succeeds.
 */

export type ActionResult = {
  ok: boolean;
  error?: string;
  id?: string;
  count?: number;
};

const EMPLOYEE_PREFIX = "SES-E-";
const STAFF_STATUSES = ["ACTIVE", "ON_LEAVE", "INACTIVE"] as const;
const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const;
const LEAVE_TYPES = ["CASUAL", "MEDICAL", "ANNUAL", "UNPAID"] as const;
const PAY_METHODS = ["CASH", "BANK", "CHEQUE"] as const;

type StaffStatus = (typeof STAFF_STATUSES)[number];
type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
type LeaveType = (typeof LEAVE_TYPES)[number];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function integer(formData: FormData, key: string, fallback = 0): number {
  const raw = text(formData, key).replace(/[^0-9.-]/g, "");
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.round(parsed) : fallback;
}

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Parses `yyyy-mm-dd` into the local-midnight instant used for attendance days. */
function dayFromIso(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(day.getTime()) ? null : day;
}

function nextDay(day: Date): Date {
  const next = new Date(day);
  next.setDate(next.getDate() + 1);
  return next;
}

/** Reads a human month value ("November", "November 2026") and returns a month name. */
function monthName(value: string): string {
  const token = value.split(/\s+/)[0]?.toLowerCase() ?? "";
  const match = MONTH_NAMES.find((month) => month.toLowerCase() === token);
  return match ?? MONTH_NAMES[new Date().getMonth()];
}

/**
 * Payroll rows written by the bootstrap seed store the month as `"November 2026"`,
 * while this module stores the plain month name (`"November"`) next to `year`.
 * Reading both shapes keeps historical rows visible and prevents duplicates.
 */
function monthVariants(month: string, year: string): string[] {
  return month.includes(year) ? [month] : [month, `${month} ${year}`];
}

function canTouchBranch(
  user: { role: string; branchId: string | null },
  branchId: string
): boolean {
  return user.role === "SUPER_ADMIN" || !user.branchId || user.branchId === branchId;
}

function describe(error: unknown, fallback: string): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "That record already exists — check the employee number or the selected period.";
    if (error.code === "P2003") return "A related record could not be found.";
    if (error.code === "P2025") return "That record no longer exists. Refresh the page and try again.";
  }
  return fallback;
}

async function nextEmployeeNo(): Promise<string> {
  const rows = await prisma.staff.findMany({
    where: { employeeNo: { startsWith: EMPLOYEE_PREFIX } },
    select: { employeeNo: true },
  });
  let highest = 0;
  for (const row of rows) {
    const suffix = Number.parseInt(row.employeeNo.slice(EMPLOYEE_PREFIX.length), 10);
    if (Number.isFinite(suffix) && suffix > highest) highest = suffix;
  }
  return `${EMPLOYEE_PREFIX}${String(highest + 1).padStart(3, "0")}`;
}

// ---------------------------------------------------------------------------
// Staff records
// ---------------------------------------------------------------------------

export async function createStaff(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.write");

  const firstName = text(formData, "firstName");
  const lastName = text(formData, "lastName");
  const designation = text(formData, "designation");
  const phone = text(formData, "phone");
  const department = text(formData, "department") || "Academics";
  const email = text(formData, "email");
  const cnic = text(formData, "cnic");
  const address = text(formData, "address");
  const qualification = text(formData, "qualification");
  const joiningDateRaw = text(formData, "joiningDate");
  const salary = Math.max(0, integer(formData, "salary"));
  const status = oneOf(text(formData, "status"), STAFF_STATUSES, "ACTIVE");
  const requestedNo = text(formData, "employeeNo").toUpperCase();

  let branchId = text(formData, "branchId") || user.branchId || "";
  if (user.role !== "SUPER_ADMIN" && user.branchId) branchId = user.branchId;

  if (!firstName || !lastName || !designation || !phone || !branchId) {
    return {
      ok: false,
      error: "First name, last name, designation, phone and campus are required.",
    };
  }

  const joiningDate = joiningDateRaw ? new Date(joiningDateRaw) : new Date();
  if (Number.isNaN(joiningDate.getTime())) {
    return { ok: false, error: "The joining date is not valid." };
  }

  try {
    const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!branch) return { ok: false, error: "Select a valid campus." };

    let employeeNo = requestedNo;
    if (employeeNo) {
      const duplicate = await prisma.staff.findUnique({
        where: { employeeNo },
        select: { id: true },
      });
      if (duplicate) {
        return { ok: false, error: `Employee number ${employeeNo} is already in use.` };
      }
    } else {
      employeeNo = await nextEmployeeNo();
    }

    const staff = await prisma.staff.create({
      data: {
        employeeNo,
        firstName,
        lastName,
        designation,
        department,
        phone,
        email: email || null,
        cnic: cnic || null,
        address,
        qualification,
        joiningDate,
        salary,
        status,
        branchId,
      },
    });

    await recordAudit({
      action: "staff.create",
      entity: "Staff",
      entityId: staff.id,
      summary: `Created staff ${staff.firstName} ${staff.lastName} (${staff.employeeNo})`,
      after: {
        employeeNo: staff.employeeNo,
        firstName: staff.firstName,
        lastName: staff.lastName,
        designation: staff.designation,
        department: staff.department,
        status: staff.status,
        salary: staff.salary,
        branchId: staff.branchId,
        joiningDate: staff.joiningDate,
      },
    });

    revalidatePath("/staff");
    revalidatePath("/staff/attendance");
    revalidatePath("/staff/payroll");
    return { ok: true, id: staff.id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not create the staff member.") };
  }
}

export async function updateStaff(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.write");
  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing staff member." };

  const existing = await prisma.staff.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "Staff member not found." };
  if (!canTouchBranch(user, existing.branchId)) {
    return { ok: false, error: "That staff member belongs to another campus." };
  }

  const firstName = text(formData, "firstName");
  const lastName = text(formData, "lastName");
  const designation = text(formData, "designation");
  const phone = text(formData, "phone");
  if (!firstName || !lastName || !designation || !phone) {
    return { ok: false, error: "First name, last name, designation and phone are required." };
  }

  const joiningDateRaw = text(formData, "joiningDate");
  const joiningDate = joiningDateRaw ? new Date(joiningDateRaw) : existing.joiningDate;
  if (Number.isNaN(joiningDate.getTime())) {
    return { ok: false, error: "The joining date is not valid." };
  }

  let branchId = existing.branchId;
  if (user.role === "SUPER_ADMIN") {
    const requestedBranch = text(formData, "branchId");
    if (requestedBranch && requestedBranch !== existing.branchId) {
      const branch = await prisma.branch.findUnique({
        where: { id: requestedBranch },
        select: { id: true },
      });
      if (!branch) return { ok: false, error: "Select a valid campus." };
      branchId = requestedBranch;
    }
  }

  const statusProvided = text(formData, "status");
  const status: StaffStatus = statusProvided
    ? oneOf(statusProvided, STAFF_STATUSES, existing.status as StaffStatus)
    : (existing.status as StaffStatus);

  const next = {
    firstName,
    lastName,
    designation,
    department: text(formData, "department") || existing.department,
    phone,
    email: text(formData, "email") || null,
    cnic: text(formData, "cnic") || null,
    address: text(formData, "address"),
    qualification: text(formData, "qualification"),
    joiningDate,
    salary: Math.max(0, integer(formData, "salary", existing.salary)),
    status,
    branchId,
  };

  try {
    const updated = await prisma.staff.update({ where: { id }, data: next });

    await recordAudit({
      action: "staff.update",
      entity: "Staff",
      entityId: id,
      summary: `Updated staff record for ${updated.firstName} ${updated.lastName} (${updated.employeeNo})`,
      before: {
        firstName: existing.firstName,
        lastName: existing.lastName,
        designation: existing.designation,
        department: existing.department,
        phone: existing.phone,
        email: existing.email,
        cnic: existing.cnic,
        address: existing.address,
        qualification: existing.qualification,
        joiningDate: existing.joiningDate,
        salary: existing.salary,
        status: existing.status,
        branchId: existing.branchId,
      },
      after: next,
    });

    revalidatePath("/staff");
    revalidatePath(`/staff/${id}`);
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not update the staff member.") };
  }
}

export async function setStaffStatus(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.write");
  const id = text(formData, "id");
  const requested = text(formData, "status");
  if (!id) return { ok: false, error: "Missing staff member." };
  if (!(STAFF_STATUSES as readonly string[]).includes(requested)) {
    return { ok: false, error: "Choose a valid employment status." };
  }
  const status = requested as StaffStatus;

  const existing = await prisma.staff.findUnique({
    where: { id },
    select: { id: true, branchId: true, firstName: true, lastName: true, status: true },
  });
  if (!existing) return { ok: false, error: "Staff member not found." };
  if (!canTouchBranch(user, existing.branchId)) {
    return { ok: false, error: "That staff member belongs to another campus." };
  }
  if (existing.status === status) {
    return { ok: true, id };
  }

  try {
    await prisma.staff.update({ where: { id }, data: { status } });

    await recordAudit({
      action: "staff.status",
      entity: "Staff",
      entityId: id,
      summary: `Changed ${existing.firstName} ${existing.lastName} from ${existing.status} to ${status}`,
      before: { status: existing.status },
      after: { status },
    });

    revalidatePath("/staff");
    revalidatePath(`/staff/${id}`);
    revalidatePath("/staff/attendance");
    revalidatePath("/staff/payroll");
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not change the employment status.") };
  }
}

// ---------------------------------------------------------------------------
// Teaching assignments
// ---------------------------------------------------------------------------

export async function assignSubject(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.write");
  const classId = text(formData, "classId");
  const subjectId = text(formData, "subjectId");
  const staffId = text(formData, "staffId");

  if (!classId || !subjectId || !staffId) {
    return { ok: false, error: "Class, subject and staff member are required." };
  }

  const [schoolClass, subject, staff] = await Promise.all([
    prisma.schoolClass.findUnique({
      where: { id: classId },
      select: { id: true, name: true, section: true, branchId: true },
    }),
    prisma.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true, className: true },
    }),
    prisma.staff.findUnique({
      where: { id: staffId },
      select: { id: true, branchId: true, firstName: true, lastName: true },
    }),
  ]);

  if (!schoolClass) return { ok: false, error: "Class not found." };
  if (!subject) return { ok: false, error: "Subject not found." };
  if (!staff) return { ok: false, error: "Staff member not found." };
  if (!canTouchBranch(user, staff.branchId) || !canTouchBranch(user, schoolClass.branchId)) {
    return { ok: false, error: "That class or staff member belongs to another campus." };
  }

  const duplicate = await prisma.subjectAssignment.findUnique({
    where: { classId_subjectId_staffId: { classId, subjectId, staffId } },
    select: { id: true },
  });
  if (duplicate) {
    return {
      ok: false,
      error: `${staff.firstName} ${staff.lastName} already teaches ${subject.name} in ${schoolClass.name} — ${schoolClass.section}.`,
    };
  }

  try {
    const assignment = await prisma.subjectAssignment.create({
      data: { classId, subjectId, staffId },
    });

    await recordAudit({
      action: "staff.assign",
      entity: "SubjectAssignment",
      entityId: assignment.id,
      summary: `Assigned ${staff.firstName} ${staff.lastName} to ${subject.name} (${schoolClass.name} — ${schoolClass.section})`,
      after: { classId, subjectId, staffId },
    });

    revalidatePath("/staff");
    revalidatePath(`/staff/${staffId}`);
    revalidatePath("/timetable");
    return { ok: true, id: assignment.id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not create the subject assignment.") };
  }
}

export async function removeSubjectAssignment(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.write");
  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing subject assignment." };

  const assignment = await prisma.subjectAssignment.findUnique({
    where: { id },
    include: {
      staff: { select: { id: true, branchId: true, firstName: true, lastName: true } },
      subject: { select: { name: true } },
      class: { select: { name: true, section: true } },
    },
  });
  if (!assignment) return { ok: false, error: "Subject assignment not found." };
  if (!canTouchBranch(user, assignment.staff.branchId)) {
    return { ok: false, error: "That assignment belongs to another campus." };
  }

  try {
    await prisma.subjectAssignment.delete({ where: { id } });

    await recordAudit({
      action: "staff.unassign",
      entity: "SubjectAssignment",
      entityId: id,
      summary: `Removed ${assignment.staff.firstName} ${assignment.staff.lastName} from ${assignment.subject.name} (${assignment.class.name} — ${assignment.class.section})`,
      before: {
        classId: assignment.classId,
        subjectId: assignment.subjectId,
        staffId: assignment.staffId,
      },
    });

    revalidatePath("/staff");
    revalidatePath(`/staff/${assignment.staffId}`);
    revalidatePath("/timetable");
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not remove the subject assignment.") };
  }
}

export async function setClassTeacher(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.write");
  const classId = text(formData, "classId");
  const staffId = text(formData, "staffId");
  if (!classId) return { ok: false, error: "Choose a class." };

  const schoolClass = await prisma.schoolClass.findUnique({
    where: { id: classId },
    select: {
      id: true,
      name: true,
      section: true,
      branchId: true,
      teacher: true,
      classTeacherId: true,
    },
  });
  if (!schoolClass) return { ok: false, error: "Class not found." };
  if (!canTouchBranch(user, schoolClass.branchId)) {
    return { ok: false, error: "That class belongs to another campus." };
  }

  let teacherName = "";
  if (staffId) {
    const staff = await prisma.staff.findUnique({
      where: { id: staffId },
      select: { id: true, branchId: true, firstName: true, lastName: true },
    });
    if (!staff) return { ok: false, error: "Staff member not found." };
    if (!canTouchBranch(user, staff.branchId)) {
      return { ok: false, error: "That staff member belongs to another campus." };
    }
    teacherName = `${staff.firstName} ${staff.lastName}`;
  }

  try {
    const updated = await prisma.schoolClass.update({
      where: { id: classId },
      data: { classTeacherId: staffId || null, teacher: teacherName },
    });

    await recordAudit({
      action: "staff.classTeacher.set",
      entity: "SchoolClass",
      entityId: classId,
      summary: staffId
        ? `Set ${teacherName} as class teacher of ${schoolClass.name} — ${schoolClass.section}`
        : `Cleared the class teacher of ${schoolClass.name} — ${schoolClass.section}`,
      before: { classTeacherId: schoolClass.classTeacherId, teacher: schoolClass.teacher },
      after: { classTeacherId: updated.classTeacherId, teacher: updated.teacher },
    });

    revalidatePath("/staff");
    if (staffId) revalidatePath(`/staff/${staffId}`);
    revalidatePath("/timetable");
    return { ok: true, id: classId };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not update the class teacher.") };
  }
}

// ---------------------------------------------------------------------------
// Daily attendance register
// ---------------------------------------------------------------------------

export async function saveStaffAttendance(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.attendance");
  const dateRaw = text(formData, "date");
  const day = dayFromIso(dateRaw);
  if (!day) return { ok: false, error: "Choose a valid attendance date." };

  const submitted = formData.getAll("staffId").map((value) => String(value));
  const uniqueIds = [...new Set(submitted.filter(Boolean))];
  if (uniqueIds.length === 0) {
    return { ok: false, error: "No staff rows were submitted." };
  }

  try {
    const allowed = await prisma.staff.findMany({
      where: { id: { in: uniqueIds }, ...branchScope(user) },
      select: { id: true },
    });
    const allowedIds = new Set(allowed.map((row) => row.id));
    const targets = uniqueIds.filter((id) => allowedIds.has(id));
    if (targets.length === 0) {
      return { ok: false, error: "None of the selected staff belong to your campus." };
    }

    const existing = await prisma.staffAttendance.findMany({
      where: { staffId: { in: targets }, date: { gte: day, lt: nextDay(day) } },
      select: { id: true, staffId: true },
    });
    const existingByStaff = new Map(existing.map((row) => [row.staffId, row.id]));

    for (const staffId of targets) {
      const status: AttendanceStatus = oneOf(
        text(formData, `status-${staffId}`),
        ATTENDANCE_STATUSES,
        "PRESENT"
      );
      const checkIn = text(formData, `check-in-${staffId}`);
      const checkOut = text(formData, `check-out-${staffId}`);
      const working = status === "PRESENT" || status === "LATE";
      const data = {
        status,
        checkIn: working ? checkIn || null : null,
        checkOut: working ? checkOut || null : null,
        markedById: user.id,
      };

      const existingId = existingByStaff.get(staffId);
      if (existingId) {
        await prisma.staffAttendance.update({ where: { id: existingId }, data });
      } else {
        await prisma.staffAttendance.create({ data: { staffId, date: day, ...data } });
      }
    }

    await recordBulkAudit({
      action: "staff.attendance.save",
      entity: "StaffAttendance",
      entityIds: targets,
      summary: `Saved the staff register for ${dateRaw}`,
      after: { date: dateRaw, marked: targets.length },
    });

    revalidatePath("/staff/attendance");
    revalidatePath("/staff");
    return { ok: true, count: targets.length };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not save the staff register.") };
  }
}

// ---------------------------------------------------------------------------
// Leave requests
// ---------------------------------------------------------------------------

export async function requestLeave(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.leave");
  const staffId = text(formData, "staffId");
  const type: LeaveType = oneOf(text(formData, "type"), LEAVE_TYPES, "CASUAL");
  const fromDate = dayFromIso(text(formData, "fromDate"));
  const toDate = dayFromIso(text(formData, "toDate"));
  const reason = text(formData, "reason");

  if (!staffId) return { ok: false, error: "Choose the staff member requesting leave." };
  if (!fromDate || !toDate) return { ok: false, error: "Enter a valid start and end date." };
  if (!reason) return { ok: false, error: "A reason is required for every leave request." };
  if (toDate.getTime() < fromDate.getTime()) {
    return { ok: false, error: "The leave end date cannot fall before the start date." };
  }

  const staff = await prisma.staff.findUnique({
    where: { id: staffId },
    select: { id: true, branchId: true, firstName: true, lastName: true },
  });
  if (!staff) return { ok: false, error: "Staff member not found." };
  if (!canTouchBranch(user, staff.branchId)) {
    return { ok: false, error: "That staff member belongs to another campus." };
  }

  try {
    const leave = await prisma.leaveRequest.create({
      data: { staffId, type, fromDate, toDate, reason, status: "PENDING" },
    });

    await recordAudit({
      action: "leave.request",
      entity: "LeaveRequest",
      entityId: leave.id,
      summary: `${type} leave requested for ${staff.firstName} ${staff.lastName} (${formatDate(fromDate)} → ${formatDate(toDate)})`,
      after: {
        staffId,
        type,
        fromDate,
        toDate,
        reason,
        status: leave.status,
      },
    });

    revalidatePath("/staff/leaves");
    revalidatePath(`/staff/${staffId}`);
    return { ok: true, id: leave.id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not submit the leave request.") };
  }
}

export async function decideLeave(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.leave");
  const id = text(formData, "id");
  const decision = text(formData, "decision");
  const note = text(formData, "note");

  if (!id) return { ok: false, error: "Missing leave request." };
  if (decision !== "APPROVED" && decision !== "REJECTED") {
    return { ok: false, error: "Choose either Approve or Reject." };
  }

  const leave = await prisma.leaveRequest.findUnique({
    where: { id },
    include: {
      staff: {
        select: {
          id: true,
          branchId: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  });
  if (!leave) return { ok: false, error: "Leave request not found." };
  if (!canTouchBranch(user, leave.staff.branchId)) {
    return { ok: false, error: "That leave request belongs to another campus." };
  }
  if (leave.status !== "PENDING") {
    return { ok: false, error: `This request was already ${leave.status.toLowerCase()}.` };
  }

  try {
    const updated = await prisma.leaveRequest.update({
      where: { id },
      data: {
        status: decision,
        decidedById: user.id,
        decidedAt: new Date(),
        decisionNote: note || null,
      },
    });

    await recordAudit({
      action: "leave.decide",
      entity: "LeaveRequest",
      entityId: id,
      summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} ${leave.type.toLowerCase()} leave for ${leave.staff.firstName} ${leave.staff.lastName}`,
      before: {
        status: leave.status,
        decidedById: leave.decidedById,
        decidedAt: leave.decidedAt,
        decisionNote: leave.decisionNote,
      },
      after: {
        status: updated.status,
        decidedById: updated.decidedById,
        decidedAt: updated.decidedAt,
        decisionNote: updated.decisionNote,
      },
    });

    // Queue a notification for the staff member; delivery problems never block the decision.
    if (leave.staff.email) {
      try {
        await prisma.notification.create({
          data: {
            channel: "EMAIL",
            template: "leave-decision",
            recipient: leave.staff.email,
            recipientName: `${leave.staff.firstName} ${leave.staff.lastName}`,
            subject: `Your leave request was ${decision.toLowerCase()}`,
            body: `Assalam-o-Alaikum ${leave.staff.firstName}, your ${leave.type.toLowerCase()} leave request for ${formatDate(leave.fromDate)} to ${formatDate(leave.toDate)} has been ${decision.toLowerCase()}.${note ? ` Note from the office: ${note}` : ""}`,
            status: "QUEUED",
            relatedType: "LeaveRequest",
            relatedId: id,
            createdById: user.id,
          },
        });
      } catch {
        /* the decision stands even if the notification cannot be queued */
      }
    }

    revalidatePath("/staff/leaves");
    revalidatePath(`/staff/${leave.staffId}`);
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not record the leave decision.") };
  }
}

// ---------------------------------------------------------------------------
// Payroll
// ---------------------------------------------------------------------------

export async function generatePayroll(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.payroll");
  const month = monthName(text(formData, "month"));
  const yearRaw = text(formData, "year");
  const year = /^\d{4}$/.test(yearRaw) ? yearRaw : String(new Date().getFullYear());
  const allowances = Math.max(0, integer(formData, "allowances"));
  const deductions = Math.max(0, integer(formData, "deductions"));

  const staffList = await prisma.staff.findMany({
    where: { status: "ACTIVE", ...branchScope(user) },
    select: { id: true, salary: true },
    orderBy: { employeeNo: "asc" },
  });
  if (staffList.length === 0) {
    return { ok: false, error: "There are no active staff members to run payroll for." };
  }

  try {
    const existing = await prisma.payroll.findMany({
      where: {
        year,
        staffId: { in: staffList.map((member) => member.id) },
        month: { in: monthVariants(month, year) },
      },
      select: { staffId: true },
    });
    const alreadyPaid = new Set(existing.map((row) => row.staffId));
    const missing = staffList.filter((member) => !alreadyPaid.has(member.id));

    if (missing.length === 0) {
      revalidatePath("/staff/payroll");
      return { ok: true, count: 0 };
    }

    for (const member of missing) {
      const basic = Math.max(0, member.salary);
      await prisma.payroll.create({
        data: {
          staffId: member.id,
          month,
          year,
          basic,
          allowances,
          deductions,
          net: basic + allowances - deductions,
          status: "PENDING",
        },
      });
    }

    await recordAudit({
      action: "payroll.generate",
      entity: "Payroll",
      summary: `Generated ${month} ${year} payroll for ${missing.length} staff member(s)`,
      after: { month, year, created: missing.length, allowances, deductions, skipped: staffList.length - missing.length },
    });

    revalidatePath("/staff/payroll");
    revalidatePath("/staff");
    return { ok: true, count: missing.length };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not generate the payroll.") };
  }
}

export async function updatePayroll(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.payroll");
  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing payroll entry." };

  const row = await prisma.payroll.findUnique({
    where: { id },
    include: { staff: { select: { id: true, branchId: true, firstName: true, lastName: true } } },
  });
  if (!row) return { ok: false, error: "Payroll entry not found." };
  if (!canTouchBranch(user, row.staff.branchId)) {
    return { ok: false, error: "That payroll entry belongs to another campus." };
  }

  const basic = Math.max(0, integer(formData, "basic", row.basic));
  const allowances = Math.max(0, integer(formData, "allowances", row.allowances));
  const deductions = Math.max(0, integer(formData, "deductions", row.deductions));
  const net = basic + allowances - deductions;
  const notes = text(formData, "notes");

  try {
    const updated = await prisma.payroll.update({
      where: { id },
      data: { basic, allowances, deductions, net, notes: notes || null },
    });

    await recordAudit({
      action: "payroll.update",
      entity: "Payroll",
      entityId: id,
      summary: `Adjusted ${row.month} ${row.year} payroll for ${row.staff.firstName} ${row.staff.lastName}`,
      before: {
        basic: row.basic,
        allowances: row.allowances,
        deductions: row.deductions,
        net: row.net,
        notes: row.notes,
      },
      after: {
        basic: updated.basic,
        allowances: updated.allowances,
        deductions: updated.deductions,
        net: updated.net,
        notes: updated.notes,
      },
    });

    revalidatePath("/staff/payroll");
    revalidatePath(`/staff/${row.staffId}`);
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not update the payroll entry.") };
  }
}

export async function markPayrollPaid(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("staff.payroll");
  const id = text(formData, "id");
  const method = text(formData, "method").toUpperCase();
  if (!id) return { ok: false, error: "Missing payroll entry." };
  if (!(PAY_METHODS as readonly string[]).includes(method)) {
    return { ok: false, error: "Choose a valid payment method (cash, bank or cheque)." };
  }

  const row = await prisma.payroll.findUnique({
    where: { id },
    include: { staff: { select: { id: true, branchId: true, firstName: true, lastName: true } } },
  });
  if (!row) return { ok: false, error: "Payroll entry not found." };
  if (!canTouchBranch(user, row.staff.branchId)) {
    return { ok: false, error: "That payroll entry belongs to another campus." };
  }
  if (row.status === "PAID") {
    return { ok: false, error: "This payroll entry is already marked as paid." };
  }

  try {
    const paidAt = new Date();
    const updated = await prisma.payroll.update({
      where: { id },
      data: { status: "PAID", paidAt, method },
    });

    await recordAudit({
      action: "payroll.paid",
      entity: "Payroll",
      entityId: id,
      summary: `Marked ${row.month} ${row.year} payroll for ${row.staff.firstName} ${row.staff.lastName} as paid via ${method}`,
      before: { status: row.status, paidAt: row.paidAt, method: row.method },
      after: { status: updated.status, paidAt: updated.paidAt, method: updated.method, net: updated.net },
    });

    revalidatePath("/staff/payroll");
    revalidatePath(`/staff/${row.staffId}`);
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: describe(error, "Could not mark the payroll entry as paid.") };
  }
}
