"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session-guard";
import { recordAudit } from "@/lib/audit";
import { dispatchQueue, normalisePhone, notify, sendQueued } from "@/lib/notifications";
import type { Channel } from "@/lib/notifications";

/**
 * Notification queue operations.
 *
 * Every outbound message is persisted by the notification service before delivery
 * is attempted, so a provider outage never loses an alert. These actions expose
 * the queue to the dashboard: send an ad-hoc test message, drain due work and
 * retry individual failures.
 */

export type NotificationActionResult = {
  ok: boolean;
  error?: string;
  notificationId?: string;
  status?: string;
};

export type DispatchSummary = {
  ok: boolean;
  error?: string;
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
};

const CHANNELS: Channel[] = ["SMS", "WHATSAPP", "EMAIL"];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

/** Phone numbers are normalised the same way the provider adapters do. */
function normaliseRecipient(channel: Channel, raw: string): { to: string; error?: string } {
  if (channel === "EMAIL") {
    if (!EMAIL_PATTERN.test(raw)) {
      return { to: "", error: "That email address does not look valid." };
    }
    return { to: raw };
  }

  const to = normalisePhone(raw);
  if (to.length < 10 || to.length > 15) {
    return { to: "", error: "Enter a valid phone number, for example 03001234567." };
  }
  return { to };
}

/**
 * Sends an ad-hoc message through the live provider for a channel. This doubles
 * as an integration test: the outcome (and provider reference) lands in the log.
 */
export async function sendTestNotification(
  formData: FormData
): Promise<NotificationActionResult> {
  const user = await requirePermission("notifications.write");

  const requestedChannel = text(formData, "channel").toUpperCase();
  if (!CHANNELS.includes(requestedChannel as Channel)) {
    return { ok: false, error: "Choose a delivery channel." };
  }
  const channel = requestedChannel as Channel;

  const recipient = text(formData, "recipient");
  const subject = text(formData, "subject");
  const body = text(formData, "body");

  if (!recipient) {
    return {
      ok: false,
      error: channel === "EMAIL" ? "Enter an email address." : "Enter a phone number.",
    };
  }
  if (!body) return { ok: false, error: "Enter the message body." };
  if (body.length > 2000) {
    return { ok: false, error: "Keep the message under 2000 characters." };
  }
  if (subject.length > 160) {
    return { ok: false, error: "Keep the subject under 160 characters." };
  }

  const normalised = normaliseRecipient(channel, recipient);
  if (normalised.error) return { ok: false, error: normalised.error };

  const result = await notify({
    channel,
    template: "custom",
    to: normalised.to,
    recipientName: user.name ?? null,
    subject: subject || `Test message — ${channel}`,
    body,
    relatedType: "notification-test",
    createdById: user.id,
  });

  await recordAudit({
    action: "notification.test",
    entity: "Notification",
    entityId: result.notificationId,
    summary: `Sent a test ${channel} message to ${normalised.to}`,
    after: { channel, to: normalised.to, status: result.status },
  });

  revalidatePath("/notifications");

  if (result.status === "FAILED") {
    return {
      ok: false,
      notificationId: result.notificationId,
      status: result.status,
      error:
        result.error ??
        "The provider rejected the message. Review the queue row for the provider response.",
    };
  }
  if (result.status === "QUEUED") {
    return {
      ok: false,
      notificationId: result.notificationId,
      status: result.status,
      error:
        result.error ??
        "The provider did not accept the message yet — it stays queued and will be retried.",
    };
  }
  if (result.status === "SKIPPED") {
    return {
      ok: false,
      notificationId: result.notificationId,
      status: result.status,
      error: result.error ?? "No recipient address on file.",
    };
  }
  if (result.status === "MISSING") {
    return {
      ok: false,
      notificationId: result.notificationId,
      status: result.status,
      error: result.error ?? "The queued message could not be found.",
    };
  }

  return { ok: true, notificationId: result.notificationId, status: result.status };
}

/** Drains up to 50 due queued messages, recording failures for a later retry. */
export async function dispatchNotificationQueue(): Promise<DispatchSummary> {
  await requirePermission("notifications.write");

  const result = await dispatchQueue(50);

  await recordAudit({
    action: "notification.dispatch",
    entity: "Notification",
    summary: `Drained the alert queue: ${result.sent} sent, ${result.failed} failed, ${result.skipped} skipped`,
    after: result,
  });

  revalidatePath("/notifications");
  return { ok: true, ...result };
}

/** Re-sends one queued or failed message through the live provider. */
export async function retryNotification(
  formData: FormData
): Promise<NotificationActionResult> {
  await requirePermission("notifications.write");

  const id = text(formData, "id");
  if (!id) return { ok: false, error: "Missing notification." };

  const existing = await prisma.notification.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "That message no longer exists." };
  if (existing.status !== "QUEUED" && existing.status !== "FAILED") {
    return {
      ok: false,
      error: "Only queued or failed messages can be retried.",
      notificationId: existing.id,
      status: existing.status,
    };
  }

  const outcome = await sendQueued(existing.id);

  await recordAudit({
    action: "notification.retry",
    entity: "Notification",
    entityId: existing.id,
    summary: `Retried ${existing.channel} message to ${existing.recipient}`,
    before: { status: existing.status, attempts: existing.attempts },
    after: { status: outcome.status, error: outcome.error ?? null },
  });

  revalidatePath("/notifications");

  if (outcome.status === "SENT") {
    return { ok: true, notificationId: existing.id, status: outcome.status };
  }
  return {
    ok: false,
    notificationId: existing.id,
    status: outcome.status,
    error: outcome.error ?? `Delivery ${outcome.status.toLowerCase()}.`,
  };
}
