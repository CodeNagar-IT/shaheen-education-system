import type { Metadata } from "next";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { assignStudent, createRoute, unassignStudent } from "@/app/actions/transport";
import {
  PageHeader,
  SectionCard,
  EmptyState,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { formatPKR } from "@/lib/utils";
import { Bus, MapPin, PlusCircle, Trash2, Users } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "School Transport & Routes | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

function parseStops(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    /* fallback below */
  }
  return raw
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default async function TransportPage() {
  const user = await requirePermission("transport.read");
  const scope = branchScope(user);
  const canWrite = can(user.role, "transport.write");

  const [routes, students, branches] = await Promise.all([
    prisma.transportRoute.findMany({
      where: scope,
      include: {
        branch: { select: { name: true, code: true } },
        assignments: {
          where: { active: true },
          include: {
            student: {
              select: { id: true, firstName: true, lastName: true, rollNumber: true, className: true },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.student.findMany({
      where: { ...scope, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, rollNumber: true, className: true },
      orderBy: [{ className: "asc" }, { rollNumber: "asc" }],
    }),
    prisma.branch.findMany({ orderBy: [{ isMain: "desc" }, { name: "asc" }] }),
  ]);

  const totalSeats = routes.reduce((sum, r) => sum + r.capacity, 0);
  const totalAssigned = routes.reduce((sum, r) => sum + r.assignments.length, 0);
  const monthlyRevenue = routes.reduce(
    (sum, r) => sum + r.assignments.reduce((s, a) => s + a.monthlyFee, 0),
    0
  );

  const stats = [
    { label: "Active Routes", value: String(routes.length), icon: Bus, tone: "navy" as const },
    { label: "Assigned Riders", value: String(totalAssigned), hint: `of ${totalSeats} seats`, icon: Users, tone: "emerald" as const },
    { label: "Available Seats", value: String(Math.max(0, totalSeats - totalAssigned)), icon: Bus, tone: "royal" as const },
    { label: "Monthly Transport Fee", value: formatPKR(monthlyRevenue), icon: MapPin, tone: "gold" as const },
  ];

  async function createRouteAction(formData: FormData) {
    "use server";
    const result = await createRoute(formData);
    flashResult("/transport", result, "Transport route created.");
  }

  async function assignAction(formData: FormData) {
    "use server";
    const result = await assignStudent(formData);
    flashResult("/transport", result, "Student assigned to transport route.");
  }

  async function unassignAction(formData: FormData) {
    "use server";
    const result = await unassignStudent(formData);
    flashResult("/transport", result, "Student removed from route.");
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="School Extras"
        title="School Transport & Route Tracking"
        description="Manage campus vehicles, stops, seat capacity, and student pickup/drop-off assignments."
      />

      <StatGrid items={stats} />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={canWrite ? "lg:col-span-7 space-y-4" : "lg:col-span-12 space-y-4"}>
          {routes.length === 0 ? (
            <SectionCard>
              <EmptyState title="No transport routes configured" description="Create a bus or van route on the right." />
            </SectionCard>
          ) : (
            routes.map((route) => {
              const stops = parseStops(route.stops);
              const pct = route.capacity > 0 ? Math.round((route.assignments.length / route.capacity) * 100) : 0;
              return (
                <SectionCard
                  key={route.id}
                  title={`${route.name} (${route.vehicleNo})`}
                  description={`${route.branch.name} • Driver: ${route.driverName} (${route.driverPhone})`}
                  actions={
                    <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-bold text-navy">
                      {route.assignments.length}/{route.capacity} seats ({pct}%)
                    </span>
                  }
                >
                  <div className="space-y-4">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-cyan-500"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {stops.map((stop) => (
                        <span
                          key={stop}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700"
                        >
                          <MapPin className="h-3 w-3 text-cyan-600" /> {stop}
                        </span>
                      ))}
                    </div>

                    {route.assignments.length === 0 ? (
                      <p className="text-xs text-slate-400">No students assigned to this route yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                        {route.assignments.map((a) => (
                          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                            <div>
                              <span className="font-semibold text-navy">
                                {a.student.firstName} {a.student.lastName}
                              </span>{" "}
                              <span className="text-slate-400">
                                ({a.student.className} • Roll {a.student.rollNumber})
                              </span>
                              <p className="text-[11px] text-slate-500">
                                Pickup: {a.pickupStop} → Drop: {a.dropStop} • Fee: {formatPKR(a.monthlyFee)}/mo
                              </p>
                            </div>
                            {canWrite && (
                              <form action={unassignAction}>
                                <input type="hidden" name="assignmentId" value={a.id} />
                                <SubmitButton size="sm" variant="ghost" pendingLabel="…">
                                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                                </SubmitButton>
                              </form>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </SectionCard>
              );
            })
          )}
        </div>

        {canWrite && (
          <div className="lg:col-span-5 space-y-6">
            <SectionCard title="Assign Student to Route">
              <form action={assignAction} className="space-y-3">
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
                  <label className={labelClass}>Route *</label>
                  <select name="routeId" required className={inputClass}>
                    <option value="">Select route…</option>
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.assignments.length}/{r.capacity})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Pickup Stop *</label>
                    <input name="pickupStop" required placeholder="e.g. Chattar Chowk" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Drop-off Stop *</label>
                    <input name="dropStop" required placeholder="e.g. Main Campus" className={inputClass} />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Monthly Fee (PKR)</label>
                  <input name="monthlyFee" type="number" min={0} defaultValue={2500} className={inputClass} />
                </div>
                <SubmitButton pendingLabel="Assigning…" className="w-full">
                  Assign Rider
                </SubmitButton>
              </form>
            </SectionCard>

            <SectionCard title="Create Transport Route">
              <form action={createRouteAction} className="space-y-3">
                <div>
                  <label className={labelClass}>Route Name *</label>
                  <input name="name" required placeholder="e.g. Route D — Chehla Bandi" className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Driver Name *</label>
                    <input name="driverName" required className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Driver Phone *</label>
                    <input name="driverPhone" required placeholder="03xx-xxxxxxx" className={inputClass} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Vehicle No *</label>
                    <input name="vehicleNo" required placeholder="MZD-4421" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Capacity *</label>
                    <input name="capacity" type="number" min={1} defaultValue={28} required className={inputClass} />
                  </div>
                </div>
                {user.role === "SUPER_ADMIN" && (
                  <div>
                    <label className={labelClass}>Campus *</label>
                    <select name="branchId" defaultValue={branches[0]?.id} className={inputClass}>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className={labelClass}>Stops (one per line or comma-separated) *</label>
                  <textarea
                    name="stops"
                    rows={3}
                    required
                    placeholder={"Chehla Pull\nCMH Road\nUpper Chattar\nMain Campus"}
                    className={inputClass}
                  />
                </div>
                <SubmitButton variant="gold" pendingLabel="Creating…" className="w-full">
                  <PlusCircle className="h-4 w-4" /> Create Route
                </SubmitButton>
              </form>
            </SectionCard>
          </div>
        )}
      </div>
    </div>
  );
}
