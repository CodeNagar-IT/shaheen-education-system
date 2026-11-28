import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import {
  createGuardianUser,
  linkGuardianStudent,
  unlinkGuardianStudent,
} from "@/app/actions/guardians";
import {
  PageHeader,
  SectionCard,
  EmptyState,
  StatusPill,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { Link2, ShieldCheck, Unlink, UserCog, UserPlus, Users } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Parents & Guardians Portal Links | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function GuardiansPage() {
  const user = await requirePermission("guardians.read");
  const scope = branchScope(user);
  const canWrite = can(user.role, "guardians.write");

  const [guardians, students, branches] = await Promise.all([
    prisma.user.findMany({
      where: {
        role: "PARENT",
        ...(scope.branchId ? { OR: [{ branchId: scope.branchId }, { branchId: null }] } : {}),
      },
      include: {
        branch: { select: { name: true } },
        guardianLinks: {
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                rollNumber: true,
                className: true,
                section: true,
                branchId: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.student.findMany({
      where: { ...scope, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, rollNumber: true, className: true, section: true },
      orderBy: [{ className: "asc" }, { rollNumber: "asc" }],
    }),
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
  ]);

  const totalLinks = guardians.reduce((sum, g) => sum + g.guardianLinks.length, 0);
  const unlinkedStudents = students.filter(
    (s) => !guardians.some((g) => g.guardianLinks.some((l) => l.studentId === s.id))
  );

  const stats = [
    { label: "Parent Accounts", value: String(guardians.length), icon: UserCog, tone: "navy" as const },
    { label: "Linked Child Records", value: String(totalLinks), icon: Link2, tone: "emerald" as const },
    { label: "Active Students", value: String(students.length), icon: Users, tone: "royal" as const },
    { label: "Unlinked Students", value: String(unlinkedStudents.length), hint: "Can still be linked anytime", icon: ShieldCheck, tone: "gold" as const },
  ];

  async function createAction(formData: FormData) {
    "use server";
    const result = await createGuardianUser(formData);
    flashResult("/guardians", result, "Parent portal account created.");
  }

  async function linkAction(formData: FormData) {
    "use server";
    const result = await linkGuardianStudent(formData);
    flashResult("/guardians", result, "Student linked to guardian account.");
  }

  async function unlinkAction(formData: FormData) {
    "use server";
    const result = await unlinkGuardianStudent(formData);
    flashResult("/guardians", result, "Student link removed.");
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Family Portal Access"
        title="Parents & Guardians"
        description="Manage restricted Parent Portal logins and strictly scope which children each guardian account can access."
      />

      <StatGrid items={stats} />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={canWrite ? "lg:col-span-7 space-y-6" : "lg:col-span-12 space-y-6"}>
          <SectionCard
            title={`Guardian Accounts (${guardians.length})`}
            description="Guardians can only view attendance, results, fee challans, and notices for the children linked below."
            padded={false}
          >
            {guardians.length === 0 ? (
              <EmptyState title="No parent accounts configured yet" />
            ) : (
              <div className="divide-y divide-slate-100">
                {guardians.map((g) => (
                  <div key={g.id} className="space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-navy">{g.name}</p>
                        <p className="font-mono text-xs text-slate-500">
                          {g.email} • {g.branch?.name ?? "All Campuses"}
                        </p>
                      </div>
                      <StatusPill status={g.active ? "ACTIVE" : "INACTIVE"} />
                    </div>

                    {g.guardianLinks.length === 0 ? (
                      <p className="text-xs text-amber-700">No children linked to this account yet.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {g.guardianLinks.map((link) => (
                          <div
                            key={link.id}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                          >
                            <Link href={`/students/${link.student.id}`} className="font-semibold text-royal hover:underline">
                              {link.student.firstName} {link.student.lastName}
                            </Link>
                            <span className="text-slate-500">
                              ({link.student.className} {link.student.section} • {link.relation})
                            </span>
                            {canWrite && (
                              <form action={unlinkAction} className="inline">
                                <input type="hidden" name="id" value={link.id} />
                                <button
                                  type="submit"
                                  title="Unlink child"
                                  className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Unlink className="h-3.5 w-3.5" />
                                </button>
                              </form>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        {canWrite && (
          <div className="lg:col-span-5 space-y-6">
            <SectionCard title="Link Child to Existing Guardian">
              <form action={linkAction} className="space-y-3">
                <div>
                  <label className={labelClass}>Parent / Guardian Account *</label>
                  <select name="userId" required className={inputClass}>
                    <option value="">Select guardian…</option>
                    {guardians.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.email})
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
                <div className="grid grid-cols-2 gap-3 items-center">
                  <div>
                    <label className={labelClass}>Relation</label>
                    <select name="relation" defaultValue="Father" className={inputClass}>
                      <option value="Father">Father</option>
                      <option value="Mother">Mother</option>
                      <option value="Guardian">Guardian</option>
                    </select>
                  </div>
                  <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input type="checkbox" name="isPrimary" defaultChecked className="h-4 w-4" />
                    Primary guardian
                  </label>
                </div>
                <SubmitButton pendingLabel="Linking…" className="w-full">
                  <Link2 className="h-4 w-4" /> Link Student
                </SubmitButton>
              </form>
            </SectionCard>

            <SectionCard title="Create Parent Portal Account">
              <form action={createAction} className="space-y-3">
                <div>
                  <label className={labelClass}>Guardian Full Name *</label>
                  <input name="name" required placeholder="e.g. Tariq Malik" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Portal Login Email *</label>
                  <input name="email" type="email" required placeholder="parent@example.com" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Initial Password *</label>
                  <input name="password" type="password" required minLength={6} placeholder="At least 6 characters" className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Initial Linked Student</label>
                    <select name="studentId" className={inputClass}>
                      <option value="">Optional…</option>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.rollNumber} — {s.firstName} {s.lastName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Relation</label>
                    <select name="relation" defaultValue="Father" className={inputClass}>
                      <option value="Father">Father</option>
                      <option value="Mother">Mother</option>
                      <option value="Guardian">Guardian</option>
                    </select>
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
                <SubmitButton variant="gold" pendingLabel="Creating…" className="w-full">
                  <UserPlus className="h-4 w-4" /> Create Guardian Account
                </SubmitButton>
              </form>
            </SectionCard>
          </div>
        )}
      </div>
    </div>
  );
}
