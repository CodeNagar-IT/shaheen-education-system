import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { PageHeader, SectionCard, EmptyState } from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { formatDate } from "@/lib/utils";
import { Activity, ShieldCheck, UserCheck } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Immutable Audit Trail | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: { entity?: string; action?: string; actor?: string };
}) {
  await requirePermission("audit.read");

  const entity = searchParams.entity?.trim() ?? "";
  const action = searchParams.action?.trim() ?? "";
  const actor = searchParams.actor?.trim() ?? "";

  const [logs, totalCount, distinctEntities] = await Promise.all([
    prisma.auditLog.findMany({
      where: {
        ...(entity ? { entity } : {}),
        ...(action ? { action: { contains: action } } : {}),
        ...(actor ? { actorEmail: { contains: actor } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
    prisma.auditLog.count(),
    prisma.auditLog.findMany({
      select: { entity: true },
      distinct: ["entity"],
      orderBy: { entity: "asc" },
    }),
  ]);

  const actorsShown = new Set(logs.map((l) => l.actorEmail).filter(Boolean)).size;

  const stats = [
    { label: "Total Audit Events", value: String(totalCount), hint: "Append-only ledger", icon: ShieldCheck, tone: "navy" as const },
    { label: "Showing", value: String(logs.length), hint: "Latest 150 matching entries", icon: Activity, tone: "royal" as const },
    { label: "Actors in View", value: String(actorsShown), icon: UserCheck, tone: "emerald" as const },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Security & Governance"
        title="Append-Only Audit Trail"
        description="Immutable log of sensitive mutations across fees, payments, marks, students, staff, admissions, and settings."
      />

      <StatGrid items={stats} columns={3} />

      <SectionCard title="Filter Audit Events">
        <form method="GET" className="grid gap-3 sm:grid-cols-4 items-end">
          <div>
            <label className={labelClass}>Entity</label>
            <select name="entity" defaultValue={entity} className={inputClass}>
              <option value="">All entities</option>
              {distinctEntities.map((item) => (
                <option key={item.entity} value={item.entity}>
                  {item.entity}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Action contains</label>
            <input name="action" defaultValue={action} placeholder="e.g. fee., staff., result." className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Actor email contains</label>
            <input name="actor" defaultValue={actor} placeholder="admin@shaheen.edu.pk" className={inputClass} />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white hover:bg-royal/90">
              Filter
            </button>
            {(entity || action || actor) && (
              <Link href="/audit" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                Reset
              </Link>
            )}
          </div>
        </form>
      </SectionCard>

      <SectionCard title={`Audit Log (${logs.length})`} padded={false}>
        {logs.length === 0 ? (
          <EmptyState
            title="No audit events recorded yet"
            description="Sensitive mutations automatically write append-only records here."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((entry) => (
              <div key={entry.id} className="p-4 space-y-2 hover:bg-slate-50/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-navy px-2 py-0.5 font-mono text-[11px] font-bold text-gold">
                      {entry.action}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                      {entry.entity}{entry.entityId ? `:${entry.entityId.slice(0, 8)}` : ""}
                    </span>
                    <span className="text-sm font-semibold text-navy">
                      {entry.summary ?? entry.action}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    {formatDate(entry.createdAt)} {new Date(entry.createdAt).toLocaleTimeString("en-GB")}
                  </span>
                </div>

                <p className="text-xs text-slate-500">
                  Actor: <span className="font-mono text-slate-700">{entry.actorEmail ?? "system"}</span>
                  {entry.actorRole ? ` (${entry.actorRole})` : ""}
                  {entry.ip ? ` • IP ${entry.ip}` : ""}
                </p>

                {(entry.before || entry.after) && (
                  <details className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
                    <summary className="cursor-pointer font-semibold text-slate-600">
                      Inspect before / after snapshot
                    </summary>
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      {entry.before && (
                        <div>
                          <p className="mb-1 text-[10px] font-bold uppercase text-rose-700">Before</p>
                          <pre className="max-h-40 overflow-auto rounded bg-white p-2 font-mono text-[11px] text-slate-700">
                            {entry.before}
                          </pre>
                        </div>
                      )}
                      {entry.after && (
                        <div>
                          <p className="mb-1 text-[10px] font-bold uppercase text-emerald-700">After</p>
                          <pre className="max-h-40 overflow-auto rounded bg-white p-2 font-mono text-[11px] text-slate-700">
                            {entry.after}
                          </pre>
                        </div>
                      )}
                    </div>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
