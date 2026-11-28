import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { flashResult } from "@/lib/flash";
import { updateStudent } from "@/app/actions/students";
import { PageHeader, SectionCard } from "@/components/dashboard/page-header";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { ArrowLeft, Save } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit Student Record | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function EditStudentPage({ params }: { params: { id: string } }) {
  const user = await requirePermission("students.write");
  const scope = branchScope(user);

  const [student, branches] = await Promise.all([
    prisma.student.findFirst({ where: { id: params.id, ...scope } }),
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
  ]);

  if (!student) notFound();

  async function saveAction(formData: FormData) {
    "use server";
    const result = await updateStudent(formData);
    flashResult(`/students/${params.id}`, result, "Student record updated.");
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href={`/students/${student.id}`}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <PageHeader
          eyebrow={student.admissionNo}
          title={`Edit ${student.firstName} ${student.lastName}`}
          description="Changes are recorded in the school audit trail."
        />
      </div>

      <SectionCard title="Student Information">
        <form action={saveAction} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="id" value={student.id} />
          <div>
            <label className={labelClass}>First name *</label>
            <input name="firstName" defaultValue={student.firstName} required className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Last name *</label>
            <input name="lastName" defaultValue={student.lastName} required className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Gender *</label>
            <select name="gender" defaultValue={student.gender} className={inputClass}>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Date of Birth *</label>
            <input
              name="dateOfBirth"
              type="date"
              defaultValue={student.dateOfBirth.toISOString().slice(0, 10)}
              required
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Class *</label>
            <input name="className" defaultValue={student.className} required className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Section *</label>
            <input name="section" defaultValue={student.section} required className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Roll Number *</label>
            <input name="rollNumber" defaultValue={student.rollNumber} required className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Status</label>
            <select name="status" defaultValue={student.status} className={inputClass}>
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
              <option value="GRADUATED">GRADUATED</option>
              <option value="TRANSFERRED">TRANSFERRED</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Guardian Name *</label>
            <input name="guardianName" defaultValue={student.guardianName} required className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Relation</label>
            <input name="relation" defaultValue={student.relation} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Guardian Phone *</label>
            <input name="guardianPhone" defaultValue={student.guardianPhone} required className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Guardian Email</label>
            <input name="guardianEmail" type="email" defaultValue={student.guardianEmail ?? ""} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Blood Group</label>
            <input name="bloodGroup" defaultValue={student.bloodGroup ?? ""} className={inputClass} />
          </div>
          {user.role === "SUPER_ADMIN" && (
            <div>
              <label className={labelClass}>Campus</label>
              <select name="branchId" defaultValue={student.branchId} className={inputClass}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="sm:col-span-2">
            <label className={labelClass}>Residential Address *</label>
            <input name="address" defaultValue={student.address} required className={inputClass} />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Link
              href={`/students/${student.id}`}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </Link>
            <SubmitButton pendingLabel="Saving…">
              <Save className="h-4 w-4" /> Save Changes
            </SubmitButton>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}
