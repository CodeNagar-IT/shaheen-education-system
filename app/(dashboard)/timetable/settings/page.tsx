import type { Metadata } from "next";
import { requirePermission } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { PageHeader, SectionCard, HeaderLink, EmptyState, StatusPill } from "@/components/dashboard/page-header";
import { SubmitButton } from "@/components/dashboard/submit-button";
import {
  createRoom,
  deleteRoom,
  createPeriod,
  deletePeriod,
  createSubject,
  deleteSubject,
  createClassSection,
} from "@/app/actions/timetable";
import { CalendarClock, Trash2 } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Timetable setup | SES Portal" };

export default async function TimetableSettingsPage({
  searchParams,
}: {
  searchParams: { branchId?: string };
}) {
  const user = await requirePermission("timetable.read");
  const canWrite = can(user.role, "classes.write");

  const branches = await prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] });
  const branchId =
    user.role === "SUPER_ADMIN"
      ? searchParams.branchId || branches.find((branch) => branch.isMain)?.id || branches[0]?.id || ""
      : user.branchId ?? branches[0]?.id ?? "";

  const [rooms, periods, subjects, classes, staff] = await Promise.all([
    prisma.room.findMany({ where: { branchId }, orderBy: { name: "asc" } }),
    prisma.period.findMany({ where: { branchId }, orderBy: { order: "asc" } }),
    prisma.subject.findMany({ where: { branchId }, orderBy: [{ className: "asc" }, { name: "asc" }] }),
    prisma.schoolClass.findMany({ where: { branchId }, orderBy: [{ name: "asc" }, { section: "asc" }] }),
    prisma.staff.findMany({ where: { branchId, status: "ACTIVE" }, orderBy: { firstName: "asc" } }),
  ]);

  const field = "rounded-lg border border-slate-300 px-3 py-2 text-sm";
  const label = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Academics"
        title="Timetable setup"
        description="Rooms, bell periods, subjects and class sections are the building blocks of the weekly grid."
        actions={<HeaderLink href="/timetable" tone="outline">Back to timetable</HeaderLink>}
      />

      {user.role === "SUPER_ADMIN" && (
        <form method="GET" className="flex items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <label className="block">
            <span className={label}>Campus</span>
            <select name="branchId" defaultValue={branchId} className={field}>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            Switch campus
          </button>
        </form>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Class sections" description={`${classes.length} sections registered on this campus.`}>
          {classes.length === 0 ? (
            <EmptyState title="No class sections yet" description="Add one below to start scheduling." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Class</th>
                    <th className="px-3 py-2">Section</th>
                    <th className="px-3 py-2">Room</th>
                    <th className="px-3 py-2">Class teacher</th>
                    <th className="px-3 py-2 text-right">Capacity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classes.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium text-navy">{item.name}</td>
                      <td className="px-3 py-2 text-slate-600">{item.section}</td>
                      <td className="px-3 py-2 font-mono text-xs text-slate-600">{item.room || "—"}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">
                        {staff.find((member) => member.id === item.classTeacherId)
                          ? `${staff.find((member) => member.id === item.classTeacherId)!.firstName} ${
                              staff.find((member) => member.id === item.classTeacherId)!.lastName
                            }`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-right text-xs text-slate-600">{item.capacity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {canWrite && (
            <form
              action={async (formData) => {
                "use server";
                const result = await createClassSection(formData);
                flashResult("/timetable/settings", result, "Class section created");
              }}
              className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2"
            >
              <input type="hidden" name="branchId" value={branchId} />
              <label className="block">
                <span className={label}>Class name</span>
                <input name="name" required placeholder="Class 6" className={field} />
              </label>
              <label className="block">
                <span className={label}>Section</span>
                <input name="section" required placeholder="A" className={field} />
              </label>
              <label className="block">
                <span className={label}>Capacity</span>
                <input name="capacity" type="number" min="1" defaultValue="40" className={field} />
              </label>
              <label className="block">
                <span className={label}>Home room</span>
                <select name="roomId" className={field}>
                  <option value="">Not assigned</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className={label}>Class teacher</span>
                <select name="classTeacherId" className={field}>
                  <option value="">Not assigned</option>
                  {staff.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.firstName} {member.lastName} — {member.designation}
                    </option>
                  ))}
                </select>
              </label>
              <div className="sm:col-span-2">
                <SubmitButton pendingLabel="Creating…">Add class section</SubmitButton>
              </div>
            </form>
          )}
        </SectionCard>

        <SectionCard title="Bell periods" description="Times are campus-specific and drive the timetable grid.">
          {periods.length === 0 ? (
            <EmptyState title="No periods configured" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {periods.map((period) => (
                <li key={period.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="flex items-center gap-3">
                    <span className="w-6 text-center font-mono text-xs text-slate-400">{period.order}</span>
                    <div>
                      <p className="text-sm font-semibold text-navy">{period.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {period.startTime} – {period.endTime}
                      </p>
                    </div>
                    {period.isBreak && <StatusPill status="Break" className="bg-amber-100 text-amber-800" />}
                  </div>
                  {canWrite && (
                    <form
                      action={async (formData) => {
                        "use server";
                        const result = await deletePeriod(formData);
                        flashResult("/timetable/settings", result, "Period deleted");
                      }}
                    >
                      <input type="hidden" name="id" value={period.id} />
                      <button type="submit" className="rounded p-1.5 text-rose-600 hover:bg-rose-50" aria-label={`Delete ${period.name}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}

          {canWrite && (
            <form
              action={async (formData) => {
                "use server";
                const result = await createPeriod(formData);
                flashResult("/timetable/settings", result, "Period created");
              }}
              className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2"
            >
              <input type="hidden" name="branchId" value={branchId} />
              <label className="block">
                <span className={label}>Name</span>
                <input name="name" required placeholder="Period 7" className={field} />
              </label>
              <label className="block">
                <span className={label}>Order</span>
                <input name="order" type="number" min="1" required defaultValue={periods.length + 1} className={field} />
              </label>
              <label className="block">
                <span className={label}>Start</span>
                <input name="startTime" type="time" required defaultValue="08:00" className={field} />
              </label>
              <label className="block">
                <span className={label}>End</span>
                <input name="endTime" type="time" required defaultValue="08:45" className={field} />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                <input type="checkbox" name="isBreak" className="h-4 w-4" /> This period is a break
              </label>
              <div className="sm:col-span-2">
                <SubmitButton pendingLabel="Creating…">Add period</SubmitButton>
              </div>
            </form>
          )}
        </SectionCard>

        <SectionCard title="Rooms" description="Labs, classrooms and shared spaces that can be allocated per period.">
          {rooms.length === 0 ? (
            <EmptyState title="No rooms yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Room</th>
                    <th className="px-3 py-2">Building</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2 text-right">Seats</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rooms.map((room) => (
                    <tr key={room.id}>
                      <td className="px-3 py-2 font-mono text-xs font-semibold text-navy">{room.name}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{room.building}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{room.type}</td>
                      <td className="px-3 py-2 text-right text-xs text-slate-600">{room.capacity}</td>
                      <td className="px-3 py-2 text-right">
                        {canWrite && (
                          <form
                            action={async (formData) => {
                              "use server";
                              const result = await deleteRoom(formData);
                              flashResult("/timetable/settings", result, "Room deleted");
                            }}
                          >
                            <input type="hidden" name="id" value={room.id} />
                            <button type="submit" className="rounded p-1 text-rose-600 hover:bg-rose-50" aria-label={`Delete ${room.name}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {canWrite && (
            <form
              action={async (formData) => {
                "use server";
                const result = await createRoom(formData);
                flashResult("/timetable/settings", result, "Room created");
              }}
              className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2"
            >
              <input type="hidden" name="branchId" value={branchId} />
              <label className="block">
                <span className={label}>Room name</span>
                <input name="name" required placeholder="Lab-2" className={field} />
              </label>
              <label className="block">
                <span className={label}>Building</span>
                <input name="building" placeholder="Science Block" className={field} />
              </label>
              <label className="block">
                <span className={label}>Type</span>
                <select name="type" className={field}>
                  <option value="CLASSROOM">Classroom</option>
                  <option value="LAB">Laboratory</option>
                  <option value="LIBRARY">Library</option>
                  <option value="HALL">Hall</option>
                  <option value="GROUND">Ground</option>
                </select>
              </label>
              <label className="block">
                <span className={label}>Capacity</span>
                <input name="capacity" type="number" min="1" defaultValue="40" className={field} />
              </label>
              <div className="sm:col-span-2">
                <SubmitButton pendingLabel="Creating…">Add room</SubmitButton>
              </div>
            </form>
          )}
        </SectionCard>

        <SectionCard title="Subjects" description="Subjects are scoped to a class so the timetable offers the right choices.">
          {subjects.length === 0 ? (
            <EmptyState title="No subjects yet" />
          ) : (
            <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-100">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Subject</th>
                    <th className="px-3 py-2">Class</th>
                    <th className="px-3 py-2">Code</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjects.map((subject) => (
                    <tr key={subject.id}>
                      <td className="px-3 py-2 font-medium text-navy">{subject.name}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{subject.className || "All classes"}</td>
                      <td className="px-3 py-2 font-mono text-xs text-slate-500">{subject.code}</td>
                      <td className="px-3 py-2 text-right">
                        {canWrite && (
                          <form
                            action={async (formData) => {
                              "use server";
                              const result = await deleteSubject(formData);
                              flashResult("/timetable/settings", result, "Subject deleted");
                            }}
                          >
                            <input type="hidden" name="id" value={subject.id} />
                            <button type="submit" className="rounded p-1 text-rose-600 hover:bg-rose-50" aria-label={`Delete ${subject.name}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {canWrite && (
            <form
              action={async (formData) => {
                "use server";
                const result = await createSubject(formData);
                flashResult("/timetable/settings", result, "Subject created");
              }}
              className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3"
            >
              <input type="hidden" name="branchId" value={branchId} />
              <label className="block">
                <span className={label}>Subject</span>
                <input name="name" required placeholder="Chemistry" className={field} />
              </label>
              <label className="block">
                <span className={label}>Class</span>
                <input name="className" list="class-section-names" placeholder="Class 9" className={field} />
                <datalist id="class-section-names">
                  {[...new Set(classes.map((item) => item.name))].map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <label className="block">
                <span className={label}>Code</span>
                <input name="code" placeholder="CHE" className={field} />
              </label>
              <div className="sm:col-span-3">
                <SubmitButton pendingLabel="Creating…">Add subject</SubmitButton>
              </div>
            </form>
          )}
        </SectionCard>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-3 text-xs text-cyan-900">
        <CalendarClock className="h-4 w-4 shrink-0" />
        <p>
          Every timetable write is validated against existing entries, and the database enforces unique
          constraints on section, teacher and room per period — so a double-booking cannot be saved even
          under concurrent edits.
        </p>
      </div>
    </div>
  );
}
