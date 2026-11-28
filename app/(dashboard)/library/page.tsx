import type { Metadata } from "next";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { createBook, issueBook, returnBook } from "@/app/actions/library";
import {
  PageHeader,
  SectionCard,
  EmptyState,
  StatusPill,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { formatDate, formatPKR } from "@/lib/utils";
import { AlertCircle, BookCopy, BookPlus, Library as LibraryIcon, RotateCcw } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Library Catalogue & Circulation | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: { q?: string };
}) {
  const user = await requirePermission("library.read");
  const scope = branchScope(user);
  const canWrite = can(user.role, "library.write");
  const q = searchParams.q?.trim() ?? "";

  const bookBranchFilter = scope.branchId
    ? { OR: [{ branchId: scope.branchId }, { branchId: null }] }
    : {};

  const [books, issues, students, branches] = await Promise.all([
    prisma.libraryBook.findMany({
      where: {
        ...bookBranchFilter,
        ...(q
          ? {
              OR: [
                { title: { contains: q } },
                { author: { contains: q } },
                { isbn: { contains: q } },
                { category: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: [{ title: "asc" }],
    }),
    prisma.bookIssue.findMany({
      where: scope.branchId ? { student: { branchId: scope.branchId } } : {},
      include: {
        book: { select: { title: true, author: true } },
        student: { select: { firstName: true, lastName: true, rollNumber: true, className: true } },
      },
      orderBy: [{ returnedAt: "asc" }, { dueAt: "asc" }],
      take: 100,
    }),
    prisma.student.findMany({
      where: { ...scope, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, rollNumber: true, className: true },
      orderBy: [{ className: "asc" }, { rollNumber: "asc" }],
    }),
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
  ]);

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const totalCopies = books.reduce((sum, b) => sum + b.totalCopies, 0);
  const availableCopies = books.reduce((sum, b) => sum + b.availableCopies, 0);
  const activeLoans = issues.filter((i) => i.returnedAt === null && i.status !== "RETURNED");
  const overdueLoans = activeLoans.filter((i) => i.dueAt < now);

  const stats = [
    { label: "Catalogue Titles", value: String(books.length), hint: `${totalCopies} total copies`, icon: LibraryIcon, tone: "navy" as const },
    { label: "Available On Shelf", value: String(availableCopies), icon: BookCopy, tone: "emerald" as const },
    { label: "Active Loans", value: String(activeLoans.length), icon: BookCopy, tone: "royal" as const },
    { label: "Overdue Books", value: String(overdueLoans.length), hint: "PKR 20/day fine on return", icon: AlertCircle, tone: overdueLoans.length > 0 ? ("rose" as const) : ("slate" as const) },
  ];

  async function addBookAction(formData: FormData) {
    "use server";
    const result = await createBook(formData);
    flashResult("/library", result, "Book added to library catalogue.");
  }

  async function issueAction(formData: FormData) {
    "use server";
    const result = await issueBook(formData);
    flashResult("/library", result, "Book issued to student.");
  }

  async function returnAction(formData: FormData) {
    "use server";
    const result = await returnBook(formData);
    flashResult("/library", result, "Book return recorded.");
  }

  const defaultDue = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="School Extras"
        title="Library Catalogue & Circulation"
        description="Track book inventory, issue books to students with due dates, and automatically calculate late-return fines."
      />

      <StatGrid items={stats} />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={canWrite ? "lg:col-span-7 space-y-6" : "lg:col-span-12 space-y-6"}>
          <SectionCard title="Search Catalogue">
            <form method="GET" className="flex flex-wrap gap-3">
              <input
                name="q"
                defaultValue={q}
                placeholder="Search title, author, ISBN, or category…"
                className={`${inputClass} flex-1 min-w-[200px]`}
              />
              <button type="submit" className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-royal/90">
                Search
              </button>
            </form>
          </SectionCard>

          <SectionCard title={`Books (${books.length})`} padded={false}>
            {books.length === 0 ? (
              <EmptyState title="No books found" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Title & Author</th>
                      <th className="px-4 py-3">Category / Shelf</th>
                      <th className="px-4 py-3 text-right">Available</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {books.map((book) => (
                      <tr key={book.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-navy text-sm">{book.title}</p>
                          <p className="text-xs text-slate-500">
                            {book.author}{book.isbn ? ` • ISBN ${book.isbn}` : ""}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {book.category}{book.shelf ? ` • Shelf ${book.shelf}` : ""}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold">
                          <span className={book.availableCopies > 0 ? "text-emerald-700" : "text-rose-600"}>
                            {book.availableCopies}
                          </span>
                          <span className="text-slate-400"> / {book.totalCopies}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          <SectionCard title={`Circulation Log (${issues.length})`} padded={false}>
            {issues.length === 0 ? (
              <EmptyState title="No circulation records yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Book</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Due / Returned</th>
                      <th className="px-4 py-3">Status</th>
                      {canWrite && <th className="px-4 py-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {issues.map((issue) => {
                      const isReturned = issue.returnedAt !== null || issue.status === "RETURNED";
                      const isOverdue = !isReturned && issue.dueAt < now;
                      const displayStatus = isReturned ? "RETURNED" : isOverdue ? "OVERDUE" : "ISSUED";
                      return (
                        <tr key={issue.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-semibold text-navy">{issue.book.title}</td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800">
                              {issue.student.firstName} {issue.student.lastName}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {issue.student.className} • Roll {issue.student.rollNumber}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            <p>Due {formatDate(issue.dueAt)}</p>
                            {issue.returnedAt && (
                              <p className="text-[11px] text-emerald-700">
                                Returned {formatDate(issue.returnedAt)}
                                {issue.fine > 0 ? ` • Fine ${formatPKR(issue.fine)}` : ""}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill status={displayStatus} />
                          </td>
                          {canWrite && (
                            <td className="px-4 py-3 text-right">
                              {!isReturned && (
                                <form action={returnAction} className="inline">
                                  <input type="hidden" name="issueId" value={issue.id} />
                                  <SubmitButton size="sm" variant="outline" pendingLabel="Returning…">
                                    <RotateCcw className="h-3.5 w-3.5" /> Return
                                  </SubmitButton>
                                </form>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>

        {canWrite && (
          <div className="lg:col-span-5 space-y-6">
            <SectionCard title="Issue a Book">
              <form action={issueAction} className="space-y-3">
                <div>
                  <label className={labelClass}>Book Title *</label>
                  <select name="bookId" required className={inputClass}>
                    <option value="">Select available book…</option>
                    {books
                      .filter((b) => b.availableCopies > 0)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title} ({b.availableCopies} avail.)
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Student *</label>
                  <select name="studentId" required className={inputClass}>
                    <option value="">Select student…</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.rollNumber} — {s.firstName} {s.lastName} ({s.className})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Due Date *</label>
                  <input name="dueDate" type="date" defaultValue={defaultDue} required className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Notes</label>
                  <input name="notes" placeholder="Optional condition / note" className={inputClass} />
                </div>
                <SubmitButton pendingLabel="Issuing…" className="w-full">
                  Issue Book
                </SubmitButton>
              </form>
            </SectionCard>

            <SectionCard title="Add Book to Catalogue">
              <form action={addBookAction} className="space-y-3">
                <div>
                  <label className={labelClass}>Book Title *</label>
                  <input name="title" required className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Author *</label>
                  <input name="author" required className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Category</label>
                    <input name="category" defaultValue="Science" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Copies *</label>
                    <input name="totalCopies" type="number" min={1} defaultValue={5} required className={inputClass} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>ISBN</label>
                    <input name="isbn" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Shelf</label>
                    <input name="shelf" placeholder="A-12" className={inputClass} />
                  </div>
                </div>
                {user.role === "SUPER_ADMIN" && (
                  <div>
                    <label className={labelClass}>Campus</label>
                    <select name="branchId" defaultValue={branches[0]?.id} className={inputClass}>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <SubmitButton variant="gold" pendingLabel="Adding…" className="w-full">
                  <BookPlus className="h-4 w-4" /> Add Title
                </SubmitButton>
              </form>
            </SectionCard>
          </div>
        )}
      </div>
    </div>
  );
}
