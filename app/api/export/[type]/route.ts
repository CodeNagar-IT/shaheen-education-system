import { getSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { prisma } from "@/lib/db";
import { branchScope } from "@/lib/session-guard";
import {
  buildCsv,
  buildXlsx,
  parseDate,
  ATTENDANCE_IMPORT_COLUMNS,
  MARKS_IMPORT_COLUMNS,
  STUDENT_IMPORT_COLUMNS,
  type Column,
  type DataRow,
} from "@/lib/xlsx";
import { balanceOf, grossAmount, netAmount } from "@/lib/fees";

/**
 * Spreadsheet exports for the bulk-operations hub.
 *
 * GET /api/export/<type>?format=csv|xlsx&branchId=&className=&month=&examId=
 *
 * The route never redirects: it answers 401/403/400/404 as plain text and always
 * returns a downloadable file for a valid request — an empty dataset yields a
 * header-only workbook rather than a 500.
 */

export const dynamic = "force-dynamic";

type ExportFormat = "csv" | "xlsx";

const SEEDED_SUBJECTS = [
  "English",
  "Urdu",
  "Mathematics",
  "General Science",
  "Computer",
  "Islamiyat",
];

function todayStamp(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function fileResponse(
  type: string,
  format: ExportFormat,
  columns: Column[],
  rows: DataRow[],
  sheetName: string
): Response {
  const extension = format === "xlsx" ? "xlsx" : "csv";
  const headers = {
    "content-type":
      format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="${type}-${todayStamp()}.${extension}"`,
    "cache-control": "no-store",
  };

  if (format === "xlsx") {
    const buffer = buildXlsx(sheetName, columns, rows);
    return new Response(Uint8Array.from(buffer), { headers });
  }

  return new Response(buildCsv(columns, rows), { headers });
}

async function studentsExport(
  format: ExportFormat,
  branchId: string,
  className: string
): Promise<Response> {
  const students = await prisma.student.findMany({
    where: {
      ...(branchId ? { branchId } : {}),
      ...(className ? { className } : {}),
    },
    include: { branch: { select: { code: true, name: true } } },
    orderBy: [{ className: "asc" }, { section: "asc" }, { rollNumber: "asc" }],
  });

  const columns: Column[] = [
    { key: "rollNumber", label: "Roll Number", width: 12 },
    { key: "admissionNo", label: "Admission No", width: 16 },
    { key: "name", label: "Student Name", width: 26 },
    { key: "gender", label: "Gender", width: 10 },
    { key: "dateOfBirth", label: "Date of Birth", width: 14 },
    { key: "className", label: "Class", width: 14 },
    { key: "section", label: "Section", width: 10 },
    { key: "guardianName", label: "Guardian", width: 22 },
    { key: "guardianPhone", label: "Guardian Phone", width: 18 },
    { key: "guardianEmail", label: "Guardian Email", width: 26 },
    { key: "status", label: "Status", width: 10 },
    { key: "branch", label: "Campus", width: 26 },
  ];

  const rows: DataRow[] = students.map((student) => ({
    rollNumber: student.rollNumber,
    admissionNo: student.admissionNo,
    name: `${student.firstName} ${student.lastName}`,
    gender: student.gender,
    dateOfBirth: isoDate(student.dateOfBirth),
    className: student.className,
    section: student.section,
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone,
    guardianEmail: student.guardianEmail ?? "",
    status: student.status,
    branch: `${student.branch.code} — ${student.branch.name}`,
  }));

  return fileResponse("students", format, columns, rows, "Students");
}

async function feesExport(
  format: ExportFormat,
  branchId: string,
  className: string,
  month: string
): Promise<Response> {
  const studentFilter: { branchId?: string; className?: string } = {};
  if (branchId) studentFilter.branchId = branchId;
  if (className) studentFilter.className = className;

  const invoices = await prisma.feeInvoice.findMany({
    where: {
      ...(month ? { month } : {}),
      ...(Object.keys(studentFilter).length > 0 ? { student: studentFilter } : {}),
    },
    include: {
      student: {
        select: {
          firstName: true,
          lastName: true,
          className: true,
          section: true,
          rollNumber: true,
        },
      },
    },
    orderBy: [{ month: "desc" }, { challanNo: "asc" }],
  });

  const columns: Column[] = [
    { key: "challanNo", label: "Challan No", width: 16 },
    { key: "student", label: "Student", width: 26 },
    { key: "className", label: "Class", width: 14 },
    { key: "month", label: "Month", width: 16 },
    { key: "academicYear", label: "Academic Year", width: 14 },
    { key: "gross", label: "Gross", width: 12 },
    { key: "discount", label: "Discount", width: 12 },
    { key: "lateFee", label: "Late Fee", width: 12 },
    { key: "net", label: "Net Payable", width: 14 },
    { key: "paid", label: "Paid", width: 12 },
    { key: "balance", label: "Balance", width: 12 },
    { key: "status", label: "Status", width: 12 },
    { key: "dueDate", label: "Due Date", width: 14 },
  ];

  const rows: DataRow[] = invoices.map((invoice) => ({
    challanNo: invoice.challanNo,
    student: `${invoice.student.firstName} ${invoice.student.lastName} (${invoice.student.rollNumber})`,
    className: `${invoice.student.className} — ${invoice.student.section}`,
    month: invoice.month,
    academicYear: invoice.academicYear,
    gross: grossAmount(invoice),
    discount: invoice.discount,
    lateFee: invoice.lateFee,
    net: netAmount(invoice),
    paid: invoice.paidAmount,
    balance: balanceOf(invoice),
    status: invoice.status,
    dueDate: isoDate(invoice.dueDate),
  }));

  return fileResponse("fees", format, columns, rows, "Fee Invoices");
}

async function paymentsExport(
  format: ExportFormat,
  branchId: string,
  className: string,
  month: string
): Promise<Response> {
  const studentFilter: { branchId?: string; className?: string } = {};
  if (branchId) studentFilter.branchId = branchId;
  if (className) studentFilter.className = className;

  const invoiceFilter: {
    month?: string;
    student?: { branchId?: string; className?: string };
  } = {};
  if (month) invoiceFilter.month = month;
  if (Object.keys(studentFilter).length > 0) invoiceFilter.student = studentFilter;

  const payments = await prisma.feePayment.findMany({
    where:
      Object.keys(invoiceFilter).length > 0 ? { invoice: invoiceFilter } : {},
    include: {
      invoice: {
        select: {
          challanNo: true,
          student: { select: { firstName: true, lastName: true, rollNumber: true } },
        },
      },
    },
    orderBy: { paidAt: "desc" },
  });

  const columns: Column[] = [
    { key: "paidAt", label: "Payment Date", width: 14 },
    { key: "challanNo", label: "Challan No", width: 16 },
    { key: "student", label: "Student", width: 26 },
    { key: "amount", label: "Amount", width: 12 },
    { key: "method", label: "Method", width: 12 },
    { key: "reference", label: "Reference", width: 24 },
  ];

  const rows: DataRow[] = payments.map((payment) => ({
    paidAt: isoDate(payment.paidAt),
    challanNo: payment.invoice.challanNo,
    student: `${payment.invoice.student.firstName} ${payment.invoice.student.lastName} (${payment.invoice.student.rollNumber})`,
    amount: payment.amount,
    method: payment.method,
    reference: payment.reference ?? "",
  }));

  return fileResponse("payments", format, columns, rows, "Fee Payments");
}

async function attendanceExport(
  format: ExportFormat,
  branchId: string,
  className: string,
  dateParam: string
): Promise<Response> {
  let start: Date;
  let end: Date;

  if (dateParam) {
    const parsed = parseDate(dateParam);
    if (!parsed) {
      return new Response("Invalid date — use YYYY-MM-DD.", { status: 400 });
    }
    start = new Date(parsed);
    start.setHours(0, 0, 0, 0);
    end = new Date(parsed);
    end.setHours(23, 59, 59, 999);
  } else {
    end = new Date();
    end.setHours(23, 59, 59, 999);
    start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 29);
  }

  const studentFilter: { branchId?: string; className?: string } = {};
  if (branchId) studentFilter.branchId = branchId;
  if (className) studentFilter.className = className;

  const records = await prisma.attendance.findMany({
    where: {
      date: { gte: start, lte: end },
      ...(Object.keys(studentFilter).length > 0 ? { student: studentFilter } : {}),
    },
    include: {
      student: {
        select: {
          firstName: true,
          lastName: true,
          className: true,
          section: true,
          rollNumber: true,
        },
      },
    },
    orderBy: [{ date: "desc" }, { studentId: "asc" }],
  });

  const columns: Column[] = [
    { key: "date", label: "Date", width: 14 },
    { key: "student", label: "Student", width: 26 },
    { key: "className", label: "Class", width: 14 },
    { key: "rollNumber", label: "Roll Number", width: 12 },
    { key: "status", label: "Status", width: 12 },
  ];

  const rows: DataRow[] = records.map((record) => ({
    date: isoDate(record.date),
    student: `${record.student.firstName} ${record.student.lastName} (${record.student.rollNumber})`,
    className: `${record.student.className} — ${record.student.section}`,
    rollNumber: record.student.rollNumber,
    status: record.status,
  }));

  return fileResponse("attendance", format, columns, rows, "Attendance");
}

async function resultsExport(
  format: ExportFormat,
  branchId: string,
  className: string,
  examId: string
): Promise<Response> {
  if (!examId) {
    return new Response("examId is required to export results.", { status: 400 });
  }

  const studentFilter: { branchId?: string; className?: string } = {};
  if (branchId) studentFilter.branchId = branchId;
  if (className) studentFilter.className = className;

  const results = await prisma.result.findMany({
    where: {
      examId,
      ...(Object.keys(studentFilter).length > 0 ? { student: studentFilter } : {}),
    },
    include: {
      exam: { select: { name: true, academicYear: true } },
      student: {
        select: {
          firstName: true,
          lastName: true,
          className: true,
          section: true,
          rollNumber: true,
        },
      },
    },
    orderBy: [
      { student: { className: "asc" } },
      { student: { rollNumber: "asc" } },
      { subject: "asc" },
    ],
  });

  const columns: Column[] = [
    { key: "exam", label: "Exam", width: 24 },
    { key: "student", label: "Student", width: 26 },
    { key: "className", label: "Class", width: 14 },
    { key: "subject", label: "Subject", width: 20 },
    { key: "marks", label: "Marks", width: 10 },
    { key: "maxMarks", label: "Max Marks", width: 12 },
    { key: "grade", label: "Grade", width: 10 },
  ];

  const rows: DataRow[] = results.map((result) => ({
    exam: `${result.exam.name} (${result.exam.academicYear})`,
    student: `${result.student.firstName} ${result.student.lastName} (${result.student.rollNumber})`,
    className: `${result.student.className} — ${result.student.section}`,
    subject: result.subject,
    marks: result.marks,
    maxMarks: result.maxMarks,
    grade: result.grade,
  }));

  return fileResponse("results", format, columns, rows, "Results");
}

async function staffExport(format: ExportFormat, branchId: string): Promise<Response> {
  const staff = await prisma.staff.findMany({
    where: branchId ? { branchId } : {},
    orderBy: [{ department: "asc" }, { firstName: "asc" }],
  });

  const columns: Column[] = [
    { key: "employeeNo", label: "Employee No", width: 14 },
    { key: "name", label: "Staff Name", width: 24 },
    { key: "designation", label: "Designation", width: 22 },
    { key: "department", label: "Department", width: 18 },
    { key: "phone", label: "Phone", width: 16 },
    { key: "email", label: "Email", width: 26 },
    { key: "joiningDate", label: "Joining Date", width: 14 },
    { key: "salary", label: "Salary", width: 12 },
    { key: "status", label: "Status", width: 10 },
  ];

  const rows: DataRow[] = staff.map((member) => ({
    employeeNo: member.employeeNo,
    name: `${member.firstName} ${member.lastName}`,
    designation: member.designation,
    department: member.department,
    phone: member.phone,
    email: member.email ?? "",
    joiningDate: isoDate(member.joiningDate),
    salary: member.salary,
    status: member.status,
  }));

  return fileResponse("staff", format, columns, rows, "Staff");
}

async function payrollExport(
  format: ExportFormat,
  branchId: string,
  month: string,
  year: string
): Promise<Response> {
  const payrolls = await prisma.payroll.findMany({
    where: {
      ...(month ? { month } : {}),
      ...(year ? { year } : {}),
      ...(branchId ? { staff: { branchId } } : {}),
    },
    include: {
      staff: { select: { firstName: true, lastName: true, employeeNo: true } },
    },
    orderBy: [{ year: "desc" }, { month: "desc" }, { staffId: "asc" }],
  });

  const columns: Column[] = [
    { key: "month", label: "Month", width: 16 },
    { key: "year", label: "Year", width: 8 },
    { key: "staff", label: "Staff", width: 26 },
    { key: "basic", label: "Basic", width: 12 },
    { key: "allowances", label: "Allowances", width: 12 },
    { key: "deductions", label: "Deductions", width: 12 },
    { key: "net", label: "Net", width: 12 },
    { key: "status", label: "Status", width: 12 },
    { key: "paidAt", label: "Paid At", width: 14 },
  ];

  const rows: DataRow[] = payrolls.map((payroll) => ({
    month: payroll.month,
    year: payroll.year,
    staff: `${payroll.staff.firstName} ${payroll.staff.lastName} (${payroll.staff.employeeNo})`,
    basic: payroll.basic,
    allowances: payroll.allowances,
    deductions: payroll.deductions,
    net: payroll.net,
    status: payroll.status,
    paidAt: payroll.paidAt ? isoDate(payroll.paidAt) : "",
  }));

  return fileResponse("payroll", format, columns, rows, "Payroll");
}

async function marksTemplate(
  format: ExportFormat,
  branchId: string,
  className: string,
  examId: string
): Promise<Response> {
  if (!examId || !className) {
    return new Response("examId and className are required for the marks template.", {
      status: 400,
    });
  }

  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: { id: true },
  });
  if (!exam) {
    return new Response("Unknown examId — choose an examination first.", {
      status: 400,
    });
  }

  const students = await prisma.student.findMany({
    where: {
      className,
      status: "ACTIVE",
      ...(branchId ? { branchId } : {}),
    },
    select: {
      rollNumber: true,
      firstName: true,
      lastName: true,
      className: true,
    },
    orderBy: { rollNumber: "asc" },
  });

  const recorded = await prisma.result.findMany({
    where: {
      examId,
      student: {
        className,
        ...(branchId ? { branchId } : {}),
      },
    },
    select: { subject: true },
  });

  const uniqueSubjects = [...new Set(recorded.map((row) => row.subject))].sort();
  const subjects = uniqueSubjects.length > 0 ? uniqueSubjects : SEEDED_SUBJECTS;

  const rows: DataRow[] = [];
  for (const student of students) {
    for (const subject of subjects) {
      rows.push({
        rollNumber: student.rollNumber,
        studentName: `${student.firstName} ${student.lastName}`,
        className: student.className,
        subject,
        marks: "",
        maxMarks: 100,
      });
    }
  }

  return fileResponse("marks-template", format, MARKS_IMPORT_COLUMNS, rows, "Marks Import");
}

async function attendanceTemplate(
  format: ExportFormat,
  branchId: string,
  className: string
): Promise<Response> {
  if (!className) {
    return new Response("className is required for the attendance template.", {
      status: 400,
    });
  }

  const students = await prisma.student.findMany({
    where: {
      className,
      status: "ACTIVE",
      ...(branchId ? { branchId } : {}),
    },
    select: {
      rollNumber: true,
      firstName: true,
      lastName: true,
      className: true,
      section: true,
    },
    orderBy: [{ section: "asc" }, { rollNumber: "asc" }],
  });

  const today = isoDate(new Date());
  const rows: DataRow[] = students.map((student) => ({
    rollNumber: student.rollNumber,
    studentName: `${student.firstName} ${student.lastName}`,
    className: student.className,
    section: student.section,
    status: "PRESENT",
    date: today,
  }));

  return fileResponse(
    "attendance-template",
    format,
    ATTENDANCE_IMPORT_COLUMNS,
    rows,
    "Attendance Import"
  );
}

export async function GET(
  request: Request,
  { params }: { params: { type: string } }
): Promise<Response> {
  const session = await getSession();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  if (!can(session.user.role, "bulk.read")) {
    return new Response("Forbidden", { status: 403 });
  }

  const url = new URL(request.url);
  const format: ExportFormat =
    (url.searchParams.get("format") ?? "csv").toLowerCase() === "xlsx"
      ? "xlsx"
      : "csv";

  const scope = branchScope(session.user);
  const requestedBranch = url.searchParams.get("branchId")?.trim() ?? "";
  const branchId = scope.branchId ?? requestedBranch;
  const className = url.searchParams.get("className")?.trim() ?? "";
  const month = url.searchParams.get("month")?.trim() ?? "";
  const year = url.searchParams.get("year")?.trim() ?? "";
  const examId = url.searchParams.get("examId")?.trim() ?? "";
  const dateParam = url.searchParams.get("date")?.trim() ?? "";

  switch (params.type) {
    case "students":
      return studentsExport(format, branchId, className);
    case "fees":
      return feesExport(format, branchId, className, month);
    case "payments":
      return paymentsExport(format, branchId, className, month);
    case "attendance":
      return attendanceExport(format, branchId, className, dateParam);
    case "results":
      return resultsExport(format, branchId, className, examId);
    case "staff":
      return staffExport(format, branchId);
    case "payroll":
      return payrollExport(format, branchId, month, year);
    case "students-template":
      return fileResponse(
        "students-template",
        format,
        STUDENT_IMPORT_COLUMNS,
        [],
        "Student Import"
      );
    case "marks-template":
      return marksTemplate(format, branchId, className, examId);
    case "attendance-template":
      return attendanceTemplate(format, branchId, className);
    default:
      return new Response("Unknown export type.", { status: 404 });
  }
}
