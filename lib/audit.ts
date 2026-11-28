import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

/**
 * Append-only audit trail for sensitive mutations.
 *
 * There is deliberately no update or delete helper. `npm run verify` fails the
 * build if any code path tries to mutate or delete an audit row:
 *   scripts/check-audit-immutability.mjs
 */
export type AuditInput = {
  action: string;
  entity: string;
  entityId?: string | null;
  summary?: string;
  before?: unknown;
  after?: unknown;
};

const MAX_SNAPSHOT = 8000;

function snapshot(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    const serialised = JSON.stringify(value, (_key, val) => {
      if (val instanceof Date) return val.toISOString();
      if (typeof val === "bigint") return val.toString();
      return val;
    });
    if (!serialised) return null;
    return serialised.length > MAX_SNAPSHOT ? `${serialised.slice(0, MAX_SNAPSHOT)}…` : serialised;
  } catch {
    return null;
  }
}

/**
 * Records an audit entry. Never throws: an audit failure must not roll back the
 * business operation the user asked for, but it is always logged server-side.
 */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    const session = await getSession();
    let ip: string | null = null;
    let userAgent: string | null = null;
    try {
      const headerBag = headers();
      ip =
        headerBag.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        headerBag.get("x-real-ip") ??
        null;
      userAgent = headerBag.get("user-agent");
    } catch {
      /* outside a request scope (e.g. seed script) */
    }

    await prisma.auditLog.create({
      data: {
        actorId: session?.user?.id ?? null,
        actorEmail: session?.user?.email ?? null,
        actorRole: session?.user?.role ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        summary: input.summary ?? null,
        before: snapshot(input.before),
        after: snapshot(input.after),
        ip,
        userAgent,
      },
    });
  } catch (error) {
    console.error("[audit] failed to record entry", error);
  }
}

/** Convenience wrapper for bulk operations: writes one entry summarising N ids. */
export async function recordBulkAudit(
  input: AuditInput & { entityIds: string[] }
): Promise<void> {
  await recordAudit({
    ...input,
    entityId: input.entityIds.length === 1 ? input.entityIds[0] : null,
    summary: `${input.summary ?? input.action} (${input.entityIds.length} records)`,
    after: { ids: input.entityIds.slice(0, 200) },
  });
}
