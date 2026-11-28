"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { requirePermission, branchScope, type SessionUser } from "@/lib/session-guard";
import {
  parseTabular,
  pick,
  parseDate,
  type DataRow,
} from "@/lib/xlsx";
import { formatDate, gradeFromPercent, remarksFromGrade } from "@/lib/utils";
import {
  queueNotification,
  recipientFor,
  renderTemplate,
} from "@/lib/notifications";
import { balanceOf } from "@/lib/fees";

/**
 * Bulk import / reminder server actions.
 *
 * Every action is defensive: a bad file, an empty workbook or a single malformed
 * row must never take the request down. Invalid rows are skipped and reported
 * (capped) while the valid remainder is committed, and every mutation is written
 * to the append-only audit trail as one summary entry.
 */

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ERRORS = 20;
const MAX_ROWS = 5000;

const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const;
type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

type ImportOutcome = {
  ok: boolean;
  error?: string;
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
};

type ReminderOutcome = {
  ok: boolean;
  error?: string;
  queued: number;
  skipped: number;
};

type UploadResult =
  | { ok: true; rows: DataRow[]; fileName: string }
  | { ok: false; error: string };

function emptyOutcome(error: string): ImportOutcome {
  return { ok: false, error, created: 0, updated: 0, skipped: 0, errors: [] };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function describeImportError(error: unknown): string {
  if (isUniqueViolation(error)) return "duplicate roll number or admission number";
  if (error instanceof Error && error.message) return error.message;
  return "could not be saved";
}

function normaliseGender(raw: string): string {
  const value = raw.trim().toLowerCase();
  if (value.startsWith("f")) return "Female";
  if (value.startsWith("m")) return "Male";
  return "Unspecified";
}

function isAttendanceStatus(value: string): value is AttendanceStatus {
  return (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

/** Strict numeric parser: blank and non-numeric values return null. */
function toNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function midnight(date: Date): Date {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}

/** Reads and parses the `file` field of an import form. */
async function readUpload(formData: FormData): Promise<UploadResult> {
  const entry = formData.get("file");
  if (!entry || typeof entry === "string") {
    return { ok: false, error: "Choose a .csv, .xls or .xlsx file to import." };
  }
  if (entry.size === 0) {
    return { ok: false, error: "The selected file is empty." };
  }
  if (entry.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: "The file is larger than 10 MB. Split it into smaller batches.",
    };
  }

  let rows: DataRow[];
  try {
    const buffer = Buffer.from(await entry.arrayBuffer());
    rows = parseTabular(buffer);
  } catch {
    return {
      ok: false,
      error: "That file could not be read. Upload a valid .csv, .xls or .xlsx workbook.",
    };
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: "No data rows found. The first row must contain column headings.",
    };
  }
  if (rows.length > MAX_ROWS) {
    return {
      ok: false,
      error: `This file has ${rows.length} rows; the limit is ${MAX_ROWS} per import. Split it into smaller files.`,
    };
  }

  return { ok: true, rows, fileName: entry.name || "upload" };
}

/** Non-super users are locked to their own campus; super admins may choose one. */
async function resolveBranchId(user: SessionUser, requested: string): Promise<string> {
  if (user.role !== "SUPER_ADMIN" && user.branchId) return user.branchId;
  const explicit = requested.trim();
  if (explicit) return explicit;
  if (user.branchId) return user.branchId;
  const first = await prisma.branch.findFirst({
    orderBy: { isMain: "desc" },
    select: { id: true },
  });
  return first?.id ?? "";
}

/** Finds (or creates, capacity 40) the class row behind a uploaded class/section. */
async function ensureClass(
  branchId: string,
  name: string,
  section: string
): Promise<string> {
  const where = { branchId_name_section: { branchId, name, section } };
  const existing = await prisma.schoolClass.findUnique({
    where,
    select: { id: true },
  });
  if (existing) return existing.id;

  try {
    const created = await prisma.schoolClass.create({
      data: { name, section, branchId, capacity: 40 },
      select: { id: true },
    });
    return created.id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      const raced = await prisma.schoolClass.findUnique({
        where,
        select: { id: true },
      });
      if (raced) return raced.id;
    }
    throw error;
  }
}

/**
 * Imports students from a spreadsheet.
 *
 * Rows are matched on the natural key `branchId + rollNumber`: an existing
 * student is updated in place, a new one is created with a generated admission
 * number (retried on a unique-key race). Missing classes are created.
 */
export async function importStudents(formData: FormData): Promise<ImportOutcome> {
  const user = await requirePermission("bulk.write");

  const upload = await readUpload(formData);
  if (!upload.ok) return emptyOutcome(upload.error);

  const branchId = await resolveBranchId(
    user,
    String(formData.get("branchId") ?? "")
  );
  if (!branchId) {
    return emptyOutcome(
      "No campus is configured. Create a campus before importing students."
    );
  }

  const errors: string[] = [];
  const pushError = (message: string) => {
    if (errors.length < MAX_ERRORS) errors.push(message);
  };

  const year = new Date().getFullYear();
  let sequence = (await prisma.student.count()) + 1;
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const classCache = new Map<string, string>();

  for (let index = 0; index < upload.rows.length; index += 1) {
    const row = upload.rows[index];
    const rowNumber = index + 2; // header occupies row 1

    try {
      const firstName = pick(row, "First Name", "firstName");
      const lastName = pick(row, "Last Name", "lastName");
      const className = pick(row, "Class", "className", "class name");
      const section = pick(row, "Section", "section");
      const rollNumber = pick(row, "Roll Number", "rollNumber", "roll no", "roll");
      const guardianName = pick(
        row,
        "Guardian Name",
        "guardianName",
        "guardian",
        "father name"
      );
      const guardianPhone = pick(
        row,
        "Guardian Phone",
        "guardianPhone",
        "phone",
        "mobile"
      );
      const address = pick(row, "Address", "address");
      const rawDob = pick(row, "Date of Birth", "dateOfBirth", "dob");
      const dateOfBirth = parseDate(rawDob);

      const guardianEmail = pick(row, "Guardian Email", "guardianEmail", "email");
      const relation = pick(row, "Relation", "relation");
      const bloodGroup = pick(row, "Blood Group", "bloodGroup");
      const gender = pick(row, "Gender", "gender");
      const admissionNoRaw = pick(
        row,
        "Admission No",
        "admissionNo",
        "admission number"
      );

      const missing: string[] = [];
      if (!firstName) missing.push("first name");
      if (!lastName) missing.push("last name");
      if (!className) missing.push("class");
      if (!section) missing.push("section");
      if (!rollNumber) missing.push("roll number");
      if (!guardianName) missing.push("guardian name");
      if (!guardianPhone) missing.push("guardian phone");
      if (!address) missing.push("address");
      if (!rawDob) missing.push("date of birth");
      else if (!dateOfBirth) missing.push("a valid date of birth");

      if (missing.length > 0) {
        skipped += 1;
        pushError(`Row ${rowNumber}: missing ${missing.join(", ")}`);
        continue;
      }
      if (!dateOfBirth) {
        skipped += 1;
        pushError(`Row ${rowNumber}: missing a valid date of birth`);
        continue;
      }

      const classKey = `${className}|${section}`;
      let classId = classCache.get(classKey);
      if (!classId) {
        classId = await ensureClass(branchId, className, section);
        classCache.set(classKey, classId);
      }

      const mutable = {
        firstName,
        lastName,
        gender: normaliseGender(gender),
        dateOfBirth,
        className,
        section,
        classId,
        guardianName,
        guardianPhone,
        guardianEmail: guardianEmail || null,
        relation: relation || "Father",
        address,
        bloodGroup: bloodGroup || null,
      };

      const existing = await prisma.student.findUnique({
        where: { branchId_rollNumber: { branchId, rollNumber } },
        select: { id: true },
      });

      if (existing) {
        await prisma.student.update({ where: { id: existing.id }, data: mutable });
        updated += 1;
        continue;
      }

      let saved = false;
      let savedAsUpdate = false;
      for (let attempt = 0; attempt < 5 && !saved; attempt += 1) {
        const generated = `ADM-${year}-${String(sequence).padStart(4, "0")}`;
        sequence += 1;
        const admissionNo =
          attempt === 0 && admissionNoRaw ? admissionNoRaw : generated;

        try {
          await prisma.student.create({
            data: {
              ...mutable,
              rollNumber,
              admissionNo,
              branchId,
              status: "ACTIVE",
            },
          });
          saved = true;
        } catch (error) {
          if (!isUniqueViolation(error)) throw error;
          // A concurrent import may have created the same roll number first.
          const raced = await prisma.student.findUnique({
            where: { branchId_rollNumber: { branchId, rollNumber } },
            select: { id: true },
          });
          if (raced) {
            await prisma.student.update({ where: { id: raced.id }, data: mutable });
            saved = true;
            savedAsUpdate = true;
          }
        }
      }

      if (!saved) {
        throw new Error("could not allocate a unique admission number");
      }
      if (savedAsUpdate) updated += 1;
      else created += 1;
    } catch (error) {
      skipped += 1;
      pushError(`Row ${rowNumber}: ${describeImportError(error)}`);
    }
  }

  await recordAudit({
    action: "student.import",
    entity: "student",
    summary: `Imported ${upload.fileName}: ${created} created, ${updated} updated, ${skipped} skipped.`,
    after: {
      branchId,
      created,
      updated,
      skipped,
      errors: errors.slice(0, 10),
    },
  });

  revalidatePath("/students");
  revalidatePath("/bulk");

  return { ok: true, created, updated, skipped, errors };
}

/**
 * Imports subject marks for one examination. Rows resolve the student by
 * branch + roll number (and class when supplied), then upsert the result on
 * `studentId + examId + subject`, recomputing grade and remarks.
 */
export async function importMarks(formData: FormData): Promise<ImportOutcome> {
  const user = await requirePermission("bulk.write");

  const upload = await readUpload(formData);
  if (!upload.ok) return emptyOutcome(upload.error);

  const examId = String(formData.get("examId") ?? "").trim();
  if (!examId) {
    return emptyOutcome("Select the examination these marks belong to.");
  }
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: { id: true, name: true },
  });
  if (!exam) {
    return emptyOutcome("That examination no longer exists. Pick another one.");
  }

  const scope = branchScope(user);
  const fallbackClass = String(formData.get("className") ?? "").trim();

  const errors: string[] = [];
  const pushError = (message: string) => {
    if (errors.length < MAX_ERRORS) errors.push(message);
  };

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (let index = 0; index < upload.rows.length; index += 1) {
    const row = upload.rows[index];
    const rowNumber = index + 2;

    try {
      const rollNumber = pick(row, "Roll Number", "rollNumber", "roll");
      const subject = pick(row, "Subject", "subject");
      const rowClass = pick(row, "Class", "className");
      const className = rowClass || fallbackClass;
      const marksRaw = pick(row, "Marks", "marks", "marks obtained");
      const maxMarksRaw = pick(row, "Max Marks", "maxMarks", "maximum marks");

      const missing: string[] = [];
      if (!rollNumber) missing.push("roll number");
      if (!subject) missing.push("subject");
      if (!marksRaw) missing.push("marks");
      if (missing.length > 0) {
        skipped += 1;
        pushError(`Row ${rowNumber}: missing ${missing.join(", ")}`);
        continue;
      }

      const marks = toNumber(marksRaw);
      const maxMarks = maxMarksRaw ? toNumber(maxMarksRaw) : 100;
      if (marks === null) {
        skipped += 1;
        pushError(`Row ${rowNumber}: "${marksRaw}" is not a valid mark`);
        continue;
      }
      if (maxMarks === null || maxMarks <= 0) {
        skipped += 1;
        pushError(`Row ${rowNumber}: maximum marks must be greater than zero`);
        continue;
      }
      if (marks < 0 || marks > maxMarks) {
        skipped += 1;
        pushError(
          `Row ${rowNumber}: marks ${marks} must be between 0 and ${maxMarks}`
        );
        continue;
      }

      const student = await prisma.student.findFirst({
        where: {
          ...scope,
          rollNumber,
          ...(className ? { className } : {}),
        },
        select: { id: true, className: true },
      });
      if (!student) {
        skipped += 1;
        pushError(
          `Row ${rowNumber}: no student with roll ${rollNumber}${
            className ? ` in ${className}` : ""
          }`
        );
        continue;
      }

      const percent = (marks / maxMarks) * 100;
      const grade = gradeFromPercent(percent);
      const remarks = remarksFromGrade(grade);

      const existing = await prisma.result.findUnique({
        where: {
          studentId_examId_subject: {
            studentId: student.id,
            examId,
            subject,
          },
        },
        select: { id: true },
      });

      if (existing) {
        await prisma.result.update({
          where: { id: existing.id },
          data: { marks, maxMarks, grade, remarks },
        });
        updated += 1;
      } else {
        await prisma.result.create({
          data: {
            studentId: student.id,
            examId,
            subject,
            marks,
            maxMarks,
            grade,
            remarks,
          },
        });
        created += 1;
      }
    } catch (error) {
      skipped += 1;
      pushError(`Row ${rowNumber}: ${describeImportError(error)}`);
    }
  }

  await recordAudit({
    action: "result.import",
    entity: "result",
    summary: `Imported marks for ${exam.name} from ${upload.fileName}: ${created} created, ${updated} updated, ${skipped} skipped.`,
    after: {
      examId,
      created,
      updated,
      skipped,
      errors: errors.slice(0, 10),
    },
  });

  revalidatePath("/results");

  return { ok: true, created, updated, skipped, errors };
}

/**
 * Imports attendance rows. Status must be PRESENT / ABSENT / LATE / LEAVE and
 * dates are normalised to local midnight so the unique key behaves predictably.
 */
export async function importAttendance(formData: FormData): Promise<ImportOutcome> {
  const user = await requirePermission("bulk.write");

  const upload = await readUpload(formData);
  if (!upload.ok) return emptyOutcome(upload.error);

  const dateOverrideRaw = String(formData.get("date") ?? "").trim();
  const dateOverride = dateOverrideRaw ? parseDate(dateOverrideRaw) : null;
  if (dateOverrideRaw && !dateOverride) {
    return emptyOutcome("The attendance date is not valid.");
  }

  const scope = branchScope(user);
  const fallbackClass = String(formData.get("className") ?? "").trim();

  const errors: string[] = [];
  const pushError = (message: string) => {
    if (errors.length < MAX_ERRORS) errors.push(message);
  };

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (let index = 0; index < upload.rows.length; index += 1) {
    const row = upload.rows[index];
    const rowNumber = index + 2;

    try {
      const rollNumber = pick(row, "Roll Number", "rollNumber", "roll");
      const rawStatus = pick(row, "Status", "status").toUpperCase();
      const rowClass = pick(row, "Class", "className");
      const className = rowClass || fallbackClass;
      const dateRaw = pick(row, "Date", "date");

      if (!rollNumber) {
        skipped += 1;
        pushError(`Row ${rowNumber}: missing roll number`);
        continue;
      }
      if (!isAttendanceStatus(rawStatus)) {
        skipped += 1;
        pushError(
          `Row ${rowNumber}: status "${rawStatus || "blank"}" must be PRESENT, ABSENT, LATE or LEAVE`
        );
        continue;
      }

      const date = dateOverride ?? parseDate(dateRaw) ?? new Date();
      const day = midnight(date);

      const student = await prisma.student.findFirst({
        where: {
          ...scope,
          rollNumber,
          ...(className ? { className } : {}),
        },
        select: { id: true },
      });
      if (!student) {
        skipped += 1;
        pushError(
          `Row ${rowNumber}: no student with roll ${rollNumber}${
            className ? ` in ${className}` : ""
          }`
        );
        continue;
      }

      const existing = await prisma.attendance.findUnique({
        where: { studentId_date: { studentId: student.id, date: day } },
        select: { id: true },
      });

      if (existing) {
        await prisma.attendance.update({
          where: { id: existing.id },
          data: { status: rawStatus, markedById: user.id },
        });
        updated += 1;
      } else {
        await prisma.attendance.create({
          data: {
            studentId: student.id,
            date: day,
            status: rawStatus,
            markedById: user.id,
          },
        });
        created += 1;
      }
    } catch (error) {
      skipped += 1;
      pushError(`Row ${rowNumber}: ${describeImportError(error)}`);
    }
  }

  await recordAudit({
    action: "attendance.import",
    entity: "attendance",
    summary: `Imported attendance from ${upload.fileName}: ${created} created, ${updated} updated, ${skipped} skipped.`,
    after: {
      date: dateOverride ? dateOverride.toISOString() : null,
      created,
      updated,
      skipped,
      errors: errors.slice(0, 10),
    },
  });

  revalidatePath("/attendance");

  return { ok: true, created, updated, skipped, errors };
}

/**
 * Queues fee-due SMS reminders for every invoice that still carries a balance.
 * Invoices without a usable guardian phone are skipped rather than failed.
 */
export async function sendFeeReminders(formData: FormData): Promise<ReminderOutcome> {
  const user = await requirePermission("bulk.write");

  const month = String(formData.get("month") ?? "").trim();
  const className = String(formData.get("className") ?? "").trim();
  const scope = branchScope(user);

  const studentFilter: { branchId?: string; className?: string } = {};
  if (scope.branchId) studentFilter.branchId = scope.branchId;
  if (className) studentFilter.className = className;

  const invoices = await prisma.feeInvoice.findMany({
    where: {
      status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
      ...(month ? { month } : {}),
      ...(Object.keys(studentFilter).length > 0 ? { student: studentFilter } : {}),
    },
    include: { student: true },
    orderBy: { dueDate: "asc" },
    take: 500,
  });

  let queued = 0;
  let skipped = 0;

  for (const invoice of invoices) {
    const balance = balanceOf(invoice);
    if (balance <= 0) {
      skipped += 1;
      continue;
    }

    const to = recipientFor(invoice.student, "SMS");
    if (!to) {
      skipped += 1;
      continue;
    }

    const rendered = renderTemplate("fee-due", {
      studentName: `${invoice.student.firstName} ${invoice.student.lastName}`,
      guardianName: invoice.student.guardianName,
      challanNo: invoice.challanNo,
      className: invoice.student.className,
      month: invoice.month,
      dueDate: formatDate(invoice.dueDate),
      balance: balance.toLocaleString("en-PK"),
    });

    await queueNotification({
      channel: "SMS",
      template: "fee-due",
      to,
      recipientName: invoice.student.guardianName,
      subject: rendered.subject,
      body: rendered.body,
      relatedType: "feeInvoice",
      relatedId: invoice.id,
      createdById: user.id,
    });
    queued += 1;
  }

  await recordAudit({
    action: "fee.reminders",
    entity: "feeInvoice",
    summary: `Queued ${queued} fee reminders${month ? ` for ${month}` : ""}${className ? ` (${className})` : ""}; ${skipped} skipped.`,
    after: { month: month || null, className: className || null, queued, skipped },
  });

  return { ok: true, queued, skipped };
}
