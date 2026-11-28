import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getPortalStudents, requireUser, type SessionUser } from "@/lib/session-guard";
import { isPortalRole, landingFor } from "@/lib/rbac";

/**
 * Shared context for every /parent page.
 *
 * A guardian only ever sees the students linked through ParentStudent, and a
 * student only ever sees themself. Any `studentId` in the query string is
 * validated against that list, so the portal cannot be used to read another
 * family's records by editing the URL.
 */
export async function getPortalContext(searchParams?: { studentId?: string }) {
  const user = await requireUser();
  if (!isPortalRole(user.role)) redirect(landingFor(user.role));

  const children = await getPortalStudents(user);
  const requested = searchParams?.studentId;
  const selected =
    (requested ? children.find((child) => child.id === requested) : undefined) ?? children[0] ?? null;

  return { user, children, selected };
}

export async function getOrRedirectToChild(studentId: string | undefined) {
  const { user, children, selected } = await getPortalContext(
    studentId ? { studentId } : undefined
  );
  if (!selected) redirect("/parent");
  return { user, children, selected };
}

export type PortalChild = Awaited<ReturnType<typeof getPortalStudents>>[number];

export function childName(child: { firstName: string; lastName: string }) {
  return `${child.firstName} ${child.lastName}`;
}

export async function getAttendanceSummary(studentId: string, days = 90) {
  const since = new Date();
  since.setDate(since.getDate() - days);
  since.setHours(0, 0, 0, 0);

  const rows = await prisma.attendance.findMany({
    where: { studentId, date: { gte: since } },
    orderBy: { date: "desc" },
  });

  const counts = rows.reduce<Record<string, number>>((acc, row) => {
    acc[row.status] = (acc[row.status] ?? 0) + 1;
    return acc;
  }, {});
  const total = rows.length;
  const present = counts.PRESENT ?? 0;
  return {
    total,
    present,
    absent: counts.ABSENT ?? 0,
    late: counts.LATE ?? 0,
    leave: counts.LEAVE ?? 0,
    percentage: total > 0 ? Math.round((present / total) * 100) : null,
    recent: rows.slice(0, 30),
  };
}

export async function getExamResults(studentId: string) {
  const results = await prisma.result.findMany({
    where: { studentId },
    include: { exam: true },
    orderBy: [{ exam: { academicYear: "desc" } }, { subject: "asc" }],
  });

  const byExam = new Map<
    string,
    {
      exam: { id: string; name: string; term: string; academicYear: string };
      subjects: typeof results;
      total: number;
      max: number;
    }
  >();

  for (const result of results) {
    const entry =
      byExam.get(result.examId) ??
      {
        exam: {
          id: result.exam.id,
          name: result.exam.name,
          term: result.exam.term,
          academicYear: result.exam.academicYear,
        },
        subjects: [],
        total: 0,
        max: 0,
      };
    entry.subjects.push(result);
    entry.total += result.marks;
    entry.max += result.maxMarks;
    byExam.set(result.examId, entry);
  }

  return [...byExam.values()].map((entry) => ({
    ...entry,
    percentage: entry.max > 0 ? Math.round((entry.total / entry.max) * 100) : 0,
  }));
}

export async function getStudentFeeSummary(studentId: string) {
  const invoices = await prisma.feeInvoice.findMany({
    where: { studentId },
    include: { payments: true },
    orderBy: { dueDate: "desc" },
  });

  let billed = 0;
  let paid = 0;
  for (const invoice of invoices) {
    const net = invoice.tuition + invoice.lab + invoice.exam + invoice.other - invoice.discount + invoice.lateFee;
    billed += net;
    paid += invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
  }

  const nextDue = invoices
    .filter((invoice) => invoice.status !== "PAID")
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];

  return { invoices, billed, paid, outstanding: Math.max(0, billed - paid), nextDue };
}

/** Published notices addressed to this portal user (school-wide, role or class). */
export async function getPortalNotices(options: {
  role: string;
  branchId: string | null;
  className: string | null;
  take?: number;
}) {
  const now = new Date();
  return prisma.notice.findMany({
    where: {
      status: "PUBLISHED",
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] },
        {
          OR: [
            { audience: "ALL" },
            { audience: "ROLE", audienceRole: options.role },
            ...(options.className
              ? [{ audience: "CLASS", className: options.className }]
              : []),
          ],
        },
        ...(options.branchId
          ? [{ OR: [{ branchId: options.branchId }, { branchId: null }] }]
          : []),
      ],
    },
    include: { branch: true },
    orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
    take: options.take ?? 20,
  });
}

export async function getStudentTimetable(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { classId: true },
  });
  if (!student?.classId) return { periods: [], entries: [] };

  const [periods, entries] = await Promise.all([
    prisma.period.findMany({
      where: { branchId: (await prisma.schoolClass.findUnique({ where: { id: student.classId }, select: { branchId: true } }))?.branchId ?? "" },
      orderBy: { order: "asc" },
    }),
    prisma.timetableEntry.findMany({
      where: { classId: student.classId },
      include: { subject: true, staff: true, room: true },
    }),
  ]);
  return { periods, entries };
}

export async function getStudentHomework(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { classId: true, className: true },
  });
  if (!student) return [];
  return prisma.homework.findMany({
    where: {
      OR: [
        ...(student.classId ? [{ classId: student.classId }] : []),
        { class: { name: student.className } },
      ],
    },
    include: { subject: true, staff: true, class: true },
    orderBy: { dueDate: "asc" },
    take: 20,
  });
}

export function requireSelectedChild<T>(value: T | null): T {
  if (!value) redirect("/parent");
  return value;
}

export type PortalUser = SessionUser;
