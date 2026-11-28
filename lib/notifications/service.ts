import { prisma } from "@/lib/db";
import { adapterFor, normalisePhone, type Channel } from "@/lib/notifications/adapters";

/**
 * Notification service: templating, durable queue and provider dispatch.
 *
 * Every outbound message is persisted in the Notification table (the alert log)
 * before delivery is attempted, so nothing is lost when a provider is down. The
 * queue is drained by `/api/notifications/dispatch` (cron/manual) or inline by
 * `notify()` for user-triggered messages.
 */

export type TemplateKey =
  | "absence"
  | "fee-due"
  | "fee-paid"
  | "exam-schedule"
  | "notice"
  | "admission-update"
  | "leave-decision"
  | "custom";

type TemplateVars = Record<string, string | number | null | undefined>;

function fill(template: string, vars: TemplateVars): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => {
    const value = vars[key];
    return value === null || value === undefined ? "" : String(value);
  });
}

export const TEMPLATES: Record<
  TemplateKey,
  { label: string; subject: string; body: string }
> = {
  absence: {
    label: "Student absence alert",
    subject: "Absence notification — {{studentName}}",
    body: "Assalam-o-Alaikum {{guardianName}},\n\n{{studentName}} ({{className}} {{section}}, Roll {{rollNumber}}) was marked ABSENT on {{date}}.\n\nIf this is unexpected, please contact the campus office.\n\nShaheen Education System",
  },
  "fee-due": {
    label: "Fee due reminder",
    subject: "Fee reminder — {{challanNo}}",
    body: "Assalam-o-Alaikum {{guardianName}},\n\nFee challan {{challanNo}} for {{studentName}} ({{className}}) of {{month}} is due on {{dueDate}}.\nOutstanding balance: PKR {{balance}}.\n\nPlease pay at the campus office or through 1Link/1Bill.\n\nShaheen Education System",
  },
  "fee-paid": {
    label: "Payment receipt",
    subject: "Payment received — {{challanNo}}",
    body: "Assalam-o-Alaikum {{guardianName}},\n\nWe received PKR {{amount}} against challan {{challanNo}} for {{studentName}}.\nRemaining balance: PKR {{balance}}.\nReceipt: {{receiptNo}}.\n\nThank you.\nShaheen Education System",
  },
  "exam-schedule": {
    label: "Examination schedule",
    subject: "Examination schedule — {{examName}}",
    body: "Assalam-o-Alaikum {{guardianName}},\n\n{{examName}} for {{className}} begins on {{startDate}} and ends on {{endDate}}.\nThe date sheet is available on the school portal.\n\nShaheen Education System",
  },
  notice: {
    label: "Notice / circular",
    subject: "{{title}}",
    body: "{{body}}\n\n— Shaheen Education System, {{date}}",
  },
  "admission-update": {
    label: "Admission status update",
    subject: "Admission application {{trackingCode}} — {{status}}",
    body: "Assalam-o-Alaikum {{applicantName}},\n\nYour admission application {{trackingCode}} for {{classApplied}} is now: {{status}}.\n{{notes}}\n\nShaheen Education System",
  },
  "leave-decision": {
    label: "Leave request decision",
    subject: "Leave request {{status}}",
    body: "Assalam-o-Alaikum {{staffName}},\n\nYour {{leaveType}} leave request for {{fromDate}} to {{toDate}} has been {{status}}.\n{{notes}}\n\nShaheen Education System",
  },
  custom: {
    label: "Custom message",
    subject: "{{subject}}",
    body: "{{body}}",
  },
};

export function renderTemplate(
  key: TemplateKey,
  vars: TemplateVars
): { subject: string; body: string } {
  const template = TEMPLATES[key] ?? TEMPLATES.custom;
  return {
    subject: fill(template.subject, vars),
    body: fill(template.body, vars),
  };
}

export function recipientFor(
  student: { guardianPhone: string; guardianEmail: string | null },
  channel: Channel
): string {
  if (channel === "EMAIL") return student.guardianEmail?.trim() ?? "";
  return normalisePhone(student.guardianPhone);
}

export type QueueInput = {
  channel: Channel;
  template: TemplateKey | string;
  to: string;
  recipientName?: string | null;
  subject?: string;
  body: string;
  relatedType?: string;
  relatedId?: string;
  createdById?: string | null;
  scheduledAt?: Date | null;
};

const MAX_ATTEMPTS = 3;

export async function queueNotification(input: QueueInput) {
  return prisma.notification.create({
    data: {
      channel: input.channel,
      template: input.template,
      recipient: input.to,
      recipientName: input.recipientName ?? null,
      subject: input.subject ?? null,
      body: input.body,
      status: "QUEUED",
      relatedType: input.relatedType ?? null,
      relatedId: input.relatedId ?? null,
      createdById: input.createdById ?? null,
      scheduledAt: input.scheduledAt ?? null,
    },
  });
}

/** Attempts a single queued notification and records the outcome. */
export async function sendQueued(notificationId: string) {
  const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
  if (!notification) return { status: "MISSING" as const, error: "notification not found" };

  if (!notification.recipient) {
    await prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: "SKIPPED",
        error: "No recipient address on file",
        attempts: { increment: 1 },
      },
    });
    return { status: "SKIPPED" as const, error: "No recipient address on file" };
  }

  const adapter = adapterFor(notification.channel as Channel);
  let result;
  try {
    result = await adapter.send({
      to: notification.recipient,
      subject: notification.subject ?? undefined,
      body: notification.body,
    });
  } catch (error) {
    result = { ok: false, provider: adapter.provider, error: (error as Error).message };
  }

  const attempts = notification.attempts + 1;
  const status = result.ok ? "SENT" : attempts >= MAX_ATTEMPTS ? "FAILED" : "QUEUED";

  await prisma.notification.update({
    where: { id: notification.id },
    data: {
      status,
      provider: result.provider,
      providerRef: result.reference ?? null,
      error: result.ok ? null : result.error ?? "Unknown provider error",
      attempts,
      sentAt: result.ok ? new Date() : null,
    },
  });

  return { status, error: result.ok ? undefined : result.error };
}

/** Drains due queued notifications. Safe to call from a cron job. */
export async function dispatchQueue(limit = 25) {
  const due = await prisma.notification.findMany({
    where: {
      status: "QUEUED",
      attempts: { lt: MAX_ATTEMPTS },
      OR: [{ scheduledAt: null }, { scheduledAt: { lte: new Date() } }],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const notification of due) {
    const outcome = await sendQueued(notification.id);
    if (outcome.status === "SENT") sent += 1;
    else if (outcome.status === "SKIPPED") skipped += 1;
    else if (outcome.status === "FAILED") failed += 1;
  }
  return { processed: due.length, sent, failed, skipped };
}

/** Queue + immediate delivery, used for interactive sends. */
export async function notify(input: QueueInput) {
  const queued = await queueNotification(input);
  if (input.scheduledAt && input.scheduledAt.getTime() > Date.now()) {
    return { notificationId: queued.id, status: "QUEUED" as const, error: undefined };
  }
  const outcome = await sendQueued(queued.id);
  return { notificationId: queued.id, status: outcome.status, error: outcome.error };
}

/** Notify a guardian about one student on one channel. */
export async function notifyStudent(options: {
  student: {
    id: string;
    firstName: string;
    lastName: string;
    className: string;
    section: string;
    rollNumber: string;
    guardianName: string;
    guardianPhone: string;
    guardianEmail: string | null;
  };
  channel: Channel;
  template: TemplateKey;
  vars?: TemplateVars;
  relatedType?: string;
  relatedId?: string;
  createdById?: string | null;
}) {
  const to = recipientFor(options.student, options.channel);
  const vars: TemplateVars = {
    studentName: `${options.student.firstName} ${options.student.lastName}`,
    guardianName: options.student.guardianName,
    className: options.student.className,
    section: options.student.section,
    rollNumber: options.student.rollNumber,
    date: new Date().toLocaleDateString("en-GB"),
    ...options.vars,
  };
  const rendered = renderTemplate(options.template, vars);
  return notify({
    channel: options.channel,
    template: options.template,
    to,
    recipientName: options.student.guardianName,
    subject: rendered.subject,
    body: rendered.body,
    relatedType: options.relatedType ?? "student",
    relatedId: options.relatedId ?? options.student.id,
    createdById: options.createdById ?? null,
  });
}

/** Builds absence alerts for a date without sending them (queue only). */
export async function queueAbsenceAlerts(options: {
  date: Date;
  branchId?: string;
  channel?: Channel;
  createdById?: string | null;
}) {
  const day = new Date(options.date);
  day.setHours(0, 0, 0, 0);
  const nextDay = new Date(day);
  nextDay.setDate(day.getDate() + 1);

  const absences = await prisma.attendance.findMany({
    where: {
      date: { gte: day, lt: nextDay },
      status: "ABSENT",
      ...(options.branchId ? { student: { branchId: options.branchId } } : {}),
    },
    include: { student: true },
    take: 500,
  });

  const channel = options.channel ?? "SMS";
  const dateLabel = day.toLocaleDateString("en-GB");
  let queued = 0;

  for (const absence of absences) {
    const already = await prisma.notification.findFirst({
      where: {
        template: "absence",
        relatedId: absence.studentId,
        createdAt: { gte: day, lt: nextDay },
      },
      select: { id: true },
    });
    if (already) continue;

    const to = recipientFor(absence.student, channel);
    if (!to) continue;
    const rendered = renderTemplate("absence", {
      studentName: `${absence.student.firstName} ${absence.student.lastName}`,
      guardianName: absence.student.guardianName,
      className: absence.student.className,
      section: absence.student.section,
      rollNumber: absence.student.rollNumber,
      date: dateLabel,
    });
    await queueNotification({
      channel,
      template: "absence",
      to,
      recipientName: absence.student.guardianName,
      subject: rendered.subject,
      body: rendered.body,
      relatedType: "student",
      relatedId: absence.studentId,
      createdById: options.createdById ?? null,
    });
    queued += 1;
  }

  return { queued, candidates: absences.length };
}
