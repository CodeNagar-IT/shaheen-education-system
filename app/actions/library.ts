"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/session-guard";

/**
 * Library circulation actions.
 *
 * Overdue state is derived at read time (a loan is overdue when it is still out and
 * its due date has passed), so nothing has to be rewritten every night. The stored
 * `status` column only ever holds ISSUED | RETURNED, plus the legacy OVERDUE value
 * that older rows may carry — both are treated as "still out".
 */

const DAY_MS = 86_400_000;
const FINE_PER_DAY = 20;
const PK_TIME_ZONE = "Asia/Karachi";
const MAX_NOTES = 500;

type ActionResult = { ok: boolean; error?: string };
type IssueOutcome = { issued: true; issueId: string } | { issued: false; error: string };
type ReturnOutcome = { returned: true } | { returned: false; error: string };

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function readPositiveInt(formData: FormData, key: string): number | null {
  const raw = readText(formData, key);
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Calendar date key (YYYY-MM-DD) for an instant, resolved in Pakistan Standard Time. */
function pkDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: PK_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Today at 00:00 anchored to the Pakistani calendar date, as a UTC instant. */
function startOfToday(): Date {
  return new Date(`${pkDateKey(new Date())}T00:00:00.000Z`);
}

function dueDateIn(days: number): Date {
  const date = startOfToday();
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function parseDateInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Whole days a loan is past due, measured at midnight in Asia/Karachi. */
function overdueDays(dueAt: Date, today: Date): number {
  const due = new Date(`${pkDateKey(dueAt)}T00:00:00.000Z`);
  return Math.max(0, Math.round((today.getTime() - due.getTime()) / DAY_MS));
}

function withinBranch(
  user: { role: string; branchId: string | null },
  branchId: string | null
): boolean {
  if (user.role === "SUPER_ADMIN") return true;
  return Boolean(user.branchId) && branchId === user.branchId;
}

export async function createBook(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("library.write");

  const title = readText(formData, "title");
  const author = readText(formData, "author");
  const isbn = readText(formData, "isbn");
  const category = readText(formData, "category") || "General";
  const shelf = readText(formData, "shelf");
  const totalCopies = readPositiveInt(formData, "totalCopies");
  const branchId = readText(formData, "branchId") || user.branchId || "";

  if (!title) return { ok: false, error: "Enter the book title." };
  if (!author) return { ok: false, error: "Enter the author's name." };
  if (totalCopies === null) {
    return { ok: false, error: "Total copies must be a whole number of at least 1." };
  }
  if (!branchId) return { ok: false, error: "Select the campus that owns this stock." };
  if (!withinBranch(user, branchId)) {
    return { ok: false, error: "You can only add stock to your own campus." };
  }

  if (user.role === "SUPER_ADMIN") {
    const branch = await prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true },
    });
    if (!branch) return { ok: false, error: "That campus could not be found." };
  }

  const book = await prisma.libraryBook.create({
    data: {
      title,
      author,
      isbn: isbn || null,
      category,
      totalCopies,
      availableCopies: totalCopies,
      shelf: shelf || null,
      branchId,
    },
  });

  await recordAudit({
    action: "library.book.create",
    entity: "LibraryBook",
    entityId: book.id,
    summary: `Added "${book.title}" to the catalogue with ${totalCopies} copies`,
    after: book,
  });

  revalidatePath("/library");
  return { ok: true };
}

export async function updateBook(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("library.write");

  const id = readText(formData, "id");
  if (!id) return { ok: false, error: "Missing the book reference." };

  const book = await prisma.libraryBook.findUnique({ where: { id } });
  if (!book) return { ok: false, error: "That book is no longer in the catalogue." };
  if (!withinBranch(user, book.branchId)) {
    return { ok: false, error: "This title belongs to another campus." };
  }

  let totalCopies = book.totalCopies;
  if (formData.has("totalCopies")) {
    const parsed = readPositiveInt(formData, "totalCopies");
    if (parsed === null) {
      return { ok: false, error: "Total copies must be a whole number of at least 1." };
    }
    totalCopies = parsed;
  }

  // Keep the shelf count in step with the copies that are already out on loan.
  const onLoan = Math.max(0, Math.min(book.totalCopies, book.totalCopies - book.availableCopies));
  const availableCopies = Math.max(0, Math.min(totalCopies, totalCopies - onLoan));
  const category = formData.has("category")
    ? readText(formData, "category") || "General"
    : book.category;
  const shelf = formData.has("shelf") ? readText(formData, "shelf") || null : book.shelf;

  const updated = await prisma.libraryBook.update({
    where: { id },
    data: { totalCopies, availableCopies, category, shelf },
  });

  await recordAudit({
    action: "library.book.update",
    entity: "LibraryBook",
    entityId: id,
    summary: `Updated "${book.title}": copies ${book.totalCopies} → ${totalCopies}`,
    before: {
      totalCopies: book.totalCopies,
      availableCopies: book.availableCopies,
      category: book.category,
      shelf: book.shelf,
    },
    after: {
      totalCopies: updated.totalCopies,
      availableCopies: updated.availableCopies,
      category: updated.category,
      shelf: updated.shelf,
    },
  });

  revalidatePath("/library");
  return { ok: true };
}

export async function issueBook(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("library.write");

  const bookId = readText(formData, "bookId");
  const studentId = readText(formData, "studentId");
  const notes = readText(formData, "notes").slice(0, MAX_NOTES);
  const dueInput = readText(formData, "dueDate");
  const dueAt = dueInput ? parseDateInput(dueInput) : dueDateIn(14);

  if (!bookId) return { ok: false, error: "Choose a book to issue." };
  if (!studentId) return { ok: false, error: "Choose the student who is borrowing the book." };
  if (!dueAt) return { ok: false, error: "Enter a valid due date (YYYY-MM-DD)." };
  if (dueAt.getTime() < startOfToday().getTime()) {
    return { ok: false, error: "The due date cannot be in the past." };
  }

  const book = await prisma.libraryBook.findUnique({
    where: { id: bookId },
    select: { id: true, title: true, branchId: true, availableCopies: true },
  });
  if (!book) return { ok: false, error: "That book is no longer in the catalogue." };
  if (!withinBranch(user, book.branchId)) {
    return { ok: false, error: "This title belongs to another campus." };
  }
  if (book.availableCopies <= 0) {
    return { ok: false, error: `Every copy of "${book.title}" is already on loan.` };
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { id: true, firstName: true, lastName: true, status: true, branchId: true },
  });
  if (!student) return { ok: false, error: "That student could not be found." };
  if (user.role !== "SUPER_ADMIN" && student.branchId !== user.branchId) {
    return { ok: false, error: "That student belongs to another campus." };
  }
  if (student.status !== "ACTIVE") {
    return { ok: false, error: "Only active students can borrow books." };
  }

  const existingLoan = await prisma.bookIssue.findFirst({
    where: {
      studentId,
      returnedAt: null,
      status: { in: ["ISSUED", "OVERDUE"] },
      book: { title: book.title },
    },
    select: { id: true },
  });
  if (existingLoan) {
    return {
      ok: false,
      error: `${student.firstName} ${student.lastName} already has "${book.title}" on loan.`,
    };
  }

  const outcome: IssueOutcome = await prisma.$transaction(
    async (tx): Promise<IssueOutcome> => {
      // Conditional decrement keeps two concurrent issues from over-borrowing stock.
      const decremented = await tx.libraryBook.updateMany({
        where: { id: book.id, availableCopies: { gt: 0 } },
        data: { availableCopies: { decrement: 1 } },
      });
      if (decremented.count === 0) {
        return { issued: false, error: `Every copy of "${book.title}" is already on loan.` };
      }

      const issue = await tx.bookIssue.create({
        data: {
          bookId: book.id,
          studentId: student.id,
          dueAt,
          status: "ISSUED",
          issuedById: user.id,
          notes: notes || null,
        },
        select: { id: true },
      });

      return { issued: true, issueId: issue.id };
    }
  );

  if (!outcome.issued) return { ok: false, error: outcome.error };

  await recordAudit({
    action: "library.issue",
    entity: "BookIssue",
    entityId: outcome.issueId,
    summary: `Issued "${book.title}" to ${student.firstName} ${student.lastName}, due ${pkDateKey(dueAt)}`,
    after: {
      bookId: book.id,
      bookTitle: book.title,
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      dueAt,
      status: "ISSUED",
    },
  });

  revalidatePath("/library");
  return { ok: true };
}

export async function returnBook(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("library.write");

  const issueId = readText(formData, "issueId");
  const notes = readText(formData, "notes").slice(0, MAX_NOTES);
  if (!issueId) return { ok: false, error: "Missing the loan reference." };

  const issue = await prisma.bookIssue.findUnique({
    where: { id: issueId },
    select: {
      id: true,
      bookId: true,
      status: true,
      fine: true,
      notes: true,
      dueAt: true,
      returnedAt: true,
      book: { select: { title: true } },
      student: { select: { firstName: true, lastName: true, branchId: true } },
    },
  });
  if (!issue) return { ok: false, error: "That loan could not be found." };
  if (issue.returnedAt !== null || issue.status === "RETURNED") {
    return { ok: false, error: "This copy has already been returned." };
  }
  if (user.role !== "SUPER_ADMIN" && issue.student.branchId !== user.branchId) {
    return { ok: false, error: "This loan belongs to another campus." };
  }

  const today = startOfToday();
  const daysLate = overdueDays(issue.dueAt, today);
  const fine = daysLate * FINE_PER_DAY;

  const outcome: ReturnOutcome = await prisma.$transaction(
    async (tx): Promise<ReturnOutcome> => {
      const closed = await tx.bookIssue.updateMany({
        where: { id: issue.id, returnedAt: null, status: { in: ["ISSUED", "OVERDUE"] } },
        data: {
          returnedAt: new Date(),
          fine,
          status: "RETURNED",
          notes: notes || issue.notes,
        },
      });
      if (closed.count === 0) {
        return { returned: false, error: "This copy has already been returned." };
      }

      const book = await tx.libraryBook.findUnique({
        where: { id: issue.bookId },
        select: { totalCopies: true, availableCopies: true },
      });
      if (book) {
        await tx.libraryBook.update({
          where: { id: issue.bookId },
          data: {
            availableCopies: Math.max(0, Math.min(book.totalCopies, book.availableCopies + 1)),
          },
        });
      }

      return { returned: true };
    }
  );

  if (!outcome.returned) return { ok: false, error: outcome.error };

  await recordAudit({
    action: "library.return",
    entity: "BookIssue",
    entityId: issue.id,
    summary: `Returned "${issue.book.title}" by ${issue.student.firstName} ${issue.student.lastName}${
      daysLate > 0 ? ` — ${daysLate} day(s) late, fine ${fine}` : ""
    }`,
    before: { status: issue.status, fine: issue.fine, returnedAt: issue.returnedAt },
    after: { status: "RETURNED", fine, returnedAt: new Date(), daysLate },
  });

  revalidatePath("/library");
  return { ok: true };
}
