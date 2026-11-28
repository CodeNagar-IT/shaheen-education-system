"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission, type SessionUser } from "@/lib/session-guard";
import { recordAudit } from "@/lib/audit";
import { queueNotification, recipientFor, renderTemplate } from "@/lib/notifications";
import type { Channel } from "@/lib/notifications";
import { ROLES, type Role } from "@/lib/rbac";
import { formatDate } from "@/lib/utils";

/**
 * Notice board mutations.
 *
 * Every action requires `notices.write`, is scoped to the caller's campus (unless
 * the caller is a super admin) and records an append-only audit entry. Actions
 * return a plain `{ ok, error }` result so the calling page can redirect with a
 * flash message instead of throwing.
 */

export type NoticeActionResult = { ok: boolean; error?: string; id?: string };
export type NoticeBroadcastResult = {
  ok: boolean;
  error?: string;
  queued?: number;
  skipped?: number;
};

const CATEGORIES: string[] = [
  "General",
  "Exams",
  "Events",
  "Fees",
  "Holidays",
  "Admissions",
  "Staff",
];

const AUDIENCES: string[] = ["ALL", "CLASS", "ROLE", "STAFF"];

const STATUSES: string[] = ["DRAFT", "PUBLISHED", "ARCHIVED"];

const CHANNELS: Channel[] = ["SMS", "WHATSAPP", "EMAIL"];

/** Guardians of students that are no longer enrolled must not be messaged. */
const ACTIVE_STUDENT_STATUS = "ACTIVE";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function isChecked(formData: FormData, key: string) {
  const value = formData.get(key);
  return value === "on" || value === "true" || value === "1";
}

function readExpiry(value: string): { value: Date | null; invalid: boolean } {
  if (!value) return { value: null, invalid: false };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { value: null, invalid: true };
  return { value: date, invalid: false };
}

type AudienceFields = {
  audience: string;
  audienceRole: string | null;
  className: string | null;
  error?: string;
};

/** Normalises the audience and validates the field that audience depends on. */
function readAudience(formData: FormData): AudienceFields {
  const requested = text(formData, "audience").toUpperCase();
  const audience = AUDIENCES.includes(requested) ? requested : "ALL";

  if (audience === "CLASS") {
    const className = text(formData, "className");
    if (!className) {
      return {
        audience,
        audienceRole: null,
        className: null,
        error: "Enter the class this notice is for (for example “Class 10”).",
      };
    }
    return { audience, audienceRole: null, className };
  }

  if (audience === "ROLE") {
    const role = text(formData, "audienceRole").toUpperCase();
    if (!ROLES.includes(role as Role)) {
      return {
        audience,
        audienceRole: null,
        className: null,
        error: "Choose which role this notice is addressed to.",
      };
    }
    return { audience, audienceRole: role, className: null };
  }

  return { audience, audienceRole: null, className: null };
}

/**
 * Resolves the campus a notice belongs to.
 * Super admins may pick a campus (or leave it blank for a global notice); every
 * other role is pinned to its own campus.
 */
async function resolveBranchId(
  user: SessionUser,
  formData: FormData
): Promise<{ branchId: string | null; error?: string }> {
  if (user.role !== "SUPER_ADMIN") {
    if (!user.branchId) {
      return {
        branchId: null,
        error: "Your account is not linked to a campus yet, so notices cannot be scoped.",
      };
    }
    return { branchId: user.branchId };
  }

  const requested = text(formData, "branchId");
  if (!requested) return { branchId: null };

  const branch = await prisma.branch.findUnique({
    where: { id: requested },
    select: { id: true },
  });
  if (!branch) {
    return { branchId: null, error: "That campus no longer exists. Pick another campus." };
  }
  return { branchId: branch.id };
}

/** Non super admins may only touch notices owned by their own campus. */
function canManage(user: SessionUser, notice: { branchId: string | null }) {
  return user.role === "SUPER_ADMIN" || notice.branchId === user.branchId;
}

function validateContent(title: string, body: string): string | null {
  if (!title) return "A notice title is required.";
  if (title.length > 160) return "Keep the title under 160 characters.";
  if (!body) return "A notice body is required.";
  if (body.length > 5000) return "Keep the body under 5000 characters.";
  return null;
}

export async function createNotice(formData: FormData): Promise<NoticeActionResult> {
  const user = await requirePermission("notices.write");

  const title = text(formData, "title");
  const body = text(formData, "body");
  const invalid = validateContent(title, body);
  if (invalid) return { ok: false, error: invalid };

  const requestedCategory = text(formData, "category");
  const category = CATEGORIES.includes(requestedCategory) ? requestedCategory : "General";

  const audience = readAudience(formData);
  if (audience.error) return { ok: false, error: audience.error };

  const expiresAt = readExpiry(text(formData, "expiresAt"));
  if (expiresAt.invalid) return { ok: false, error: "That expiry date is not valid." };

  const branch = await resolveBranchId(user, formData);
  if (branch.error) return { ok: false, error: branch.error };

  const published = isChecked(formData, "publish");
  const status = published ? "PUBLISHED" : "DRAFT";

  const notice = await prisma.notice.create({
    data: {
      title,
      body,
      category,
      audience: audience.audience,
      audienceRole: audience.audienceRole,
      className: audience.className,
      status,
      pinned: isChecked(formData, "pinned"),
      expiresAt: expiresAt.value,
      branchId: branch.branchId,
      createdById: user.id,
    },
  });

  await recordAudit({
    action: "notice.create",
    entity: "Notice",
    entityId: notice.id,
    summary: `${published ? "Published" : "Drafted"} notice “${notice.title}”`,
    after: notice,
  });

  revalidatePath("/notices");
  return { ok: true, id: notice.id };
}

export async function updateNotice(formData: FormData): Promise<NoticeActionResult> {
  const user = await requirePermission("notices.write");

  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing notice." };

  const existing = await prisma.notice.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "That notice no longer exists." };
  if (!canManage(user, existing)) {
    return { ok: false, error: "You can only edit notices for your own campus." };
  }

  const title = text(formData, "title");
  const body = text(formData, "body");
  const invalid = validateContent(title, body);
  if (invalid) return { ok: false, error: invalid };

  const requestedCategory = text(formData, "category");
  const category = CATEGORIES.includes(requestedCategory) ? requestedCategory : existing.category;

  const audience = readAudience(formData);
  if (audience.error) return { ok: false, error: audience.error };

  const expiresAt = readExpiry(text(formData, "expiresAt"));
  if (expiresAt.invalid) return { ok: false, error: "That expiry date is not valid." };

  const branch = await resolveBranchId(user, formData);
  if (branch.error) return { ok: false, error: branch.error };

  // Unchecking “publish” returns a live notice to drafts; an archived notice
  // keeps its archive status until it is explicitly restored.
  const wantsPublished = isChecked(formData, "publish");
  const status = wantsPublished
    ? "PUBLISHED"
    : existing.status === "PUBLISHED"
    ? "DRAFT"
    : existing.status;
  const publishedAt =
    status === "PUBLISHED" && existing.status !== "PUBLISHED"
      ? new Date()
      : existing.publishedAt;

  const updated = await prisma.notice.update({
    where: { id },
    data: {
      title,
      body,
      category,
      audience: audience.audience,
      audienceRole: audience.audienceRole,
      className: audience.className,
      pinned: isChecked(formData, "pinned"),
      expiresAt: expiresAt.value,
      status,
      publishedAt,
      branchId: branch.branchId,
    },
  });

  await recordAudit({
    action: "notice.update",
    entity: "Notice",
    entityId: id,
    summary: `Updated notice “${updated.title}”`,
    before: existing,
    after: updated,
  });

  revalidatePath("/notices");
  return { ok: true, id };
}

export async function setNoticeStatus(formData: FormData): Promise<NoticeActionResult> {
  const user = await requirePermission("notices.write");

  const id = text(formData, "id");
  const requested = text(formData, "status").toUpperCase();
  if (!id) return { ok: false, error: "Missing notice." };
  if (!STATUSES.includes(requested)) {
    return { ok: false, error: "Unknown notice status." };
  }

  const existing = await prisma.notice.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "That notice no longer exists." };
  if (!canManage(user, existing)) {
    return { ok: false, error: "You can only manage notices for your own campus." };
  }
  if (existing.status === requested) return { ok: true, id };

  const updated = await prisma.notice.update({
    where: { id },
    data: {
      status: requested,
      ...(requested === "PUBLISHED" && existing.status !== "PUBLISHED"
        ? { publishedAt: new Date() }
        : {}),
    },
  });

  await recordAudit({
    action: "notice.status",
    entity: "Notice",
    entityId: id,
    summary: `Marked notice “${existing.title}” as ${requested}`,
    before: { status: existing.status },
    after: { status: updated.status, publishedAt: updated.publishedAt },
  });

  revalidatePath("/notices");
  return { ok: true, id };
}

export async function togglePin(formData: FormData): Promise<NoticeActionResult> {
  const user = await requirePermission("notices.write");

  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing notice." };

  const existing = await prisma.notice.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "That notice no longer exists." };
  if (!canManage(user, existing)) {
    return { ok: false, error: "You can only manage notices for your own campus." };
  }

  const pinned = !existing.pinned;
  const updated = await prisma.notice.update({
    where: { id },
    data: { pinned },
  });

  await recordAudit({
    action: "notice.pin",
    entity: "Notice",
    entityId: id,
    summary: `${pinned ? "Pinned" : "Unpinned"} notice “${existing.title}”`,
    before: { pinned: existing.pinned },
    after: { pinned: updated.pinned },
  });

  revalidatePath("/notices");
  return { ok: true, id };
}

export async function deleteNotice(formData: FormData): Promise<NoticeActionResult> {
  const user = await requirePermission("notices.write");

  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing notice." };

  const existing = await prisma.notice.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "That notice no longer exists." };
  if (!canManage(user, existing)) {
    return { ok: false, error: "You can only manage notices for your own campus." };
  }
  if (existing.status !== "ARCHIVED") {
    return {
      ok: false,
      error: "Archive this notice first. Published and draft notices are kept for the record.",
    };
  }

  await prisma.notice.delete({ where: { id } });

  await recordAudit({
    action: "notice.delete",
    entity: "Notice",
    entityId: id,
    summary: `Deleted archived notice “${existing.title}”`,
    before: existing,
  });

  revalidatePath("/notices");
  return { ok: true, id };
}

/**
 * Queues a published notice for guardian delivery over SMS, WhatsApp or email.
 * Recipients are the active students of the notice's campus (and class, when the
 * audience is a single class). Duplicate contact details — siblings sharing a
 * guardian phone — receive a single message.
 */
export async function broadcastNotice(formData: FormData): Promise<NoticeBroadcastResult> {
  const user = await requirePermission("notices.write");

  const id = text(formData, "id");
  const requestedChannel = text(formData, "channel").toUpperCase();
  if (!id) return { ok: false, error: "Missing notice." };
  if (!CHANNELS.includes(requestedChannel as Channel)) {
    return { ok: false, error: "Choose a valid delivery channel." };
  }
  const channel = requestedChannel as Channel;

  const notice = await prisma.notice.findUnique({ where: { id } });
  if (!notice) return { ok: false, error: "That notice no longer exists." };
  if (!canManage(user, notice)) {
    return { ok: false, error: "You can only broadcast notices for your own campus." };
  }
  if (notice.status === "DRAFT") {
    return { ok: false, error: "Publish this notice before broadcasting it." };
  }
  if (notice.audience === "CLASS" && !notice.className) {
    return {
      ok: false,
      error: "This notice has no class set. Edit it and choose the class before broadcasting.",
    };
  }
  if (
    notice.audience === "STAFF" ||
    (notice.audience === "ROLE" &&
      notice.audienceRole !== null &&
      notice.audienceRole !== "PARENT" &&
      notice.audienceRole !== "STUDENT")
  ) {
    return {
      ok: false,
      error:
        "This notice is addressed to staff. Broadcasts only reach guardians — use the Alerts & Logs composer for staff messages.",
    };
  }

  const students = await prisma.student.findMany({
    where: {
      status: ACTIVE_STUDENT_STATUS,
      ...(notice.branchId ? { branchId: notice.branchId } : {}),
      ...(notice.audience === "CLASS" && notice.className
        ? { className: notice.className }
        : {}),
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      guardianName: true,
      guardianPhone: true,
      guardianEmail: true,
    },
    orderBy: [{ className: "asc" }, { rollNumber: "asc" }],
    take: 500,
  });

  if (students.length === 0) {
    return {
      ok: false,
      error:
        notice.audience === "CLASS"
          ? `No active students found in ${notice.className ?? "that class"} for this campus.`
          : "No active students found for this campus, so there is nobody to notify.",
    };
  }

  const rendered = renderTemplate("notice", {
    title: notice.title,
    body: notice.body,
    date: formatDate(new Date()),
  });

  const delivered = new Set<string>();
  let queued = 0;
  let skipped = 0;

  for (const student of students) {
    const to = recipientFor(student, channel);
    if (!to || delivered.has(to)) {
      skipped += 1;
      continue;
    }
    delivered.add(to);

    await queueNotification({
      channel,
      template: "notice",
      to,
      recipientName: student.guardianName,
      subject: rendered.subject,
      body: rendered.body,
      relatedType: "notice",
      relatedId: notice.id,
      createdById: user.id,
    });
    queued += 1;
  }

  if (queued === 0) {
    return {
      ok: false,
      error:
        channel === "EMAIL"
          ? "None of the selected guardians have an email address on file."
          : "None of the selected guardians have a phone number on file.",
      queued,
      skipped,
    };
  }

  await recordAudit({
    action: "notice.broadcast",
    entity: "Notice",
    entityId: notice.id,
    summary: `Queued “${notice.title}” for ${queued} guardian(s) over ${channel}`,
    after: {
      channel,
      queued,
      skipped,
      candidates: students.length,
      audience: notice.audience,
      className: notice.className,
    },
  });

  revalidatePath("/notices");
  revalidatePath("/notifications");
  return { ok: true, queued, skipped };
}
