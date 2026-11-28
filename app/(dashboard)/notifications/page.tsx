import type { Metadata } from "next";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { flashResult } from "@/lib/flash";
import { channelStatuses } from "@/lib/notifications";
import type { ChannelStatus } from "@/lib/notifications";
import {
  PageHeader,
  SectionCard,
  EmptyState,
  StatusPill,
  HeaderLink,
} from "@/components/dashboard/page-header";
import { StatGrid } from "@/components/dashboard/stat-card";
import { SubmitButton } from "@/components/dashboard/submit-button";
import {
  dispatchNotificationQueue,
  retryNotification,
  sendTestNotification,
} from "@/app/actions/notifications";
import { cn, formatDate } from "@/lib/utils";
import {
  CheckCircle2,
  Clock,
  Mail,
  MessageCircle,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  SkipForward,
  XCircle,
} from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Alerts, queue & delivery logs | SES Portal" };

const STATUS_OPTIONS = ["QUEUED", "SENT", "FAILED", "SKIPPED"];

const CHANNEL_OPTIONS = [
  { value: "SMS", label: "SMS" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
];

const CHANNEL_ICONS: Record<string, LucideIcon> = {
  SMS: MessageSquare,
  WHATSAPP: MessageCircle,
  EMAIL: Mail,
};

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

function channelChipClass(channel: string) {
  if (channel === "SMS") return "border-sky-200 bg-sky-50 text-sky-800";
  if (channel === "WHATSAPP") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (channel === "EMAIL") return "border-violet-200 bg-violet-50 text-violet-800";
  return "border-slate-200 bg-slate-50 text-slate-700";
}

function ProviderCard({ status }: { status: ChannelStatus }) {
  const Icon = CHANNEL_ICONS[status.channel] ?? MessageSquare;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
          <Icon className="h-4 w-4 text-cyan-700" />
          {status.channel}
        </span>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
            status.configured
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-amber-200 bg-amber-50 text-amber-800"
          )}
        >
          {status.configured ? "Configured" : "Console fallback"}
        </span>
      </div>
      <p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        Active provider
      </p>
      <p className="font-mono text-sm font-bold text-navy">{status.provider}</p>
      <ul className="mt-3 space-y-1">
        {status.available.map((candidate) => (
          <li
            key={candidate.provider}
            className="flex items-center justify-between gap-2 text-[11px]"
          >
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  candidate.ready ? "bg-emerald-500" : "bg-slate-300"
                )}
              />
              <span
                className={
                  candidate.provider === status.provider
                    ? "font-semibold text-slate-700"
                    : "text-slate-500"
                }
              >
                {candidate.provider}
              </span>
            </span>
            <span className={candidate.ready ? "text-emerald-700" : "text-slate-400"}>
              {candidate.ready ? "ready" : "not ready"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: { status?: string; channel?: string; q?: string };
}) {
  const user = await requirePermission("notifications.read");
  const canWrite = can(user.role, "notifications.write");

  const requestedStatus = (searchParams.status ?? "").toUpperCase();
  const requestedChannel = (searchParams.channel ?? "").toUpperCase();
  const query = (searchParams.q ?? "").trim();

  const statusFilter = STATUS_OPTIONS.includes(requestedStatus) ? requestedStatus : "";
  const channelFilter = CHANNEL_OPTIONS.some((option) => option.value === requestedChannel)
    ? requestedChannel
    : "";
  const hasFilters = Boolean(statusFilter || channelFilter || query);

  const where: Prisma.NotificationWhereInput = {
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(channelFilter ? { channel: channelFilter } : {}),
    ...(query
      ? {
          OR: [
            { recipient: { contains: query } },
            { subject: { contains: query } },
            { recipientName: { contains: query } },
          ],
        }
      : {}),
  };

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [rows, queuedCount, sentToday, failedCount, skippedCount, totalCount, sentTotal] =
    await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.notification.count({ where: { status: "QUEUED" } }),
      prisma.notification.count({ where: { status: "SENT", sentAt: { gte: since } } }),
      prisma.notification.count({ where: { status: "FAILED" } }),
      prisma.notification.count({ where: { status: "SKIPPED" } }),
      prisma.notification.count(),
      prisma.notification.count({ where: { status: "SENT" } }),
    ]);

  const providers = channelStatuses();
  const deliveryRate = totalCount > 0 ? Math.round((sentTotal / totalCount) * 100) : 0;

  const stats = [
    {
      label: "Queued",
      value: String(queuedCount),
      hint: "Waiting for the next drain",
      icon: Clock,
      tone: "gold" as const,
    },
    {
      label: "Sent (24h)",
      value: String(sentToday),
      hint: "Accepted by a provider",
      icon: CheckCircle2,
      tone: "emerald" as const,
    },
    {
      label: "Failed",
      value: String(failedCount),
      hint: "Retries exhausted",
      icon: XCircle,
      tone: "rose" as const,
    },
    {
      label: "Skipped",
      value: String(skippedCount),
      hint: "No contact address on file",
      icon: SkipForward,
      tone: "slate" as const,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Alerts, queue & delivery logs"
        description="Every outbound SMS, WhatsApp and email is persisted before delivery, so a provider outage never loses a message. Failed deliveries stay in the queue for a retry."
        actions={
          <HeaderLink href="/notices" tone="outline">
            Notice board
          </HeaderLink>
        }
      />

      <StatGrid items={stats} />

      <SectionCard
        title="Provider status"
        description="The active adapter for each channel, resolved from environment configuration at request time."
      >
        <div className="grid gap-4 md:grid-cols-3">
          {providers.map((status) => (
            <ProviderCard key={status.channel} status={status} />
          ))}
        </div>
        <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
          Providers are configured with environment variables:{" "}
          <code className="rounded bg-white px-1 py-0.5 font-mono">NOTIFY_SMS_PROVIDER</code>,{" "}
          <code className="rounded bg-white px-1 py-0.5 font-mono">NOTIFY_WHATSAPP_PROVIDER</code>,{" "}
          <code className="rounded bg-white px-1 py-0.5 font-mono">NOTIFY_EMAIL_PROVIDER</code>,{" "}
          <code className="rounded bg-white px-1 py-0.5 font-mono">TWILIO_*</code>,{" "}
          <code className="rounded bg-white px-1 py-0.5 font-mono">WHATSAPP_*</code>,{" "}
          <code className="rounded bg-white px-1 py-0.5 font-mono">RESEND_API_KEY</code>,{" "}
          <code className="rounded bg-white px-1 py-0.5 font-mono">SMTP_*</code> and{" "}
          <code className="rounded bg-white px-1 py-0.5 font-mono">NOTIFY_WEBHOOK_URL</code>. A
          channel without credentials falls back to the console adapter — the message is still queued
          and logged, never silently dropped.
        </p>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-3">
        {canWrite ? (
          <SectionCard
            className="lg:col-span-2"
            title="Send a test message"
            description="Delivers immediately through the live provider for the chosen channel and records the result in the log below — this is the integration check for your credentials."
          >
            <form
              action={async (formData: FormData) => {
                "use server";
                const result = await sendTestNotification(formData);
                flashResult(
                  "/notifications",
                  result,
                  "Test message accepted by the provider — check the log row for its reference."
                );
              }}
              className="grid gap-4 sm:grid-cols-2"
            >
              <label className="block">
                <span className={labelClass}>Channel</span>
                <select name="channel" defaultValue="SMS" className={inputClass}>
                  {CHANNEL_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={labelClass}>Recipient (phone or email)</span>
                <input
                  name="recipient"
                  required
                  placeholder="03001234567 or parent@example.com"
                  className={inputClass}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={labelClass}>Subject (email only)</span>
                <input
                  name="subject"
                  maxLength={160}
                  placeholder="Shaheen Education System — test message"
                  className={inputClass}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={labelClass}>Body</span>
                <textarea
                  name="body"
                  required
                  rows={4}
                  maxLength={2000}
                  defaultValue="Assalam-o-Alaikum, this is a test message from the Shaheen Education System portal."
                  className={inputClass}
                />
              </label>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <SubmitButton>
                  <Send className="h-3.5 w-3.5" /> Send test message
                </SubmitButton>
                <p className="text-[11px] text-slate-500">
                  Phone numbers are normalised to international format before sending.
                </p>
              </div>
            </form>
          </SectionCard>
        ) : (
          <SectionCard
            className="lg:col-span-2"
            title="Send a test message"
            description="Your role can review alerts but not send them."
          >
            <p className="text-sm text-slate-500">
              Ask a branch administrator to test provider credentials from this page.
            </p>
          </SectionCard>
        )}

        <SectionCard
          title="Queue health"
          description="Drain due messages now, or let the scheduled dispatcher do it."
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Delivery rate
              </p>
              <p className="mt-1 font-serif text-2xl font-black text-navy">{deliveryRate}%</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {sentTotal} sent of {totalCount} total message{totalCount === 1 ? "" : "s"}
              </p>
            </div>

            {canWrite ? (
              <form
                action={async () => {
                  "use server";
                  const result = await dispatchNotificationQueue();
                  flashResult(
                    "/notifications",
                    result,
                    `Queue drained — ${result.processed} processed, ${result.sent} sent, ${result.failed} failed, ${result.skipped} skipped.`
                  );
                }}
              >
                <SubmitButton className="w-full">
                  <Play className="h-3.5 w-3.5" /> Drain queue (up to 50)
                </SubmitButton>
              </form>
            ) : (
              <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-500">
                You can review the queue but not dispatch it.
              </p>
            )}

            <p className="text-[11px] leading-relaxed text-slate-500">
              {queuedCount} message{queuedCount === 1 ? "" : "s"} waiting. Each drain retries the
              oldest due messages; a message is marked failed after three unsuccessful attempts and
              can still be retried by hand.
            </p>
          </div>
        </SectionCard>
      </div>

      <form
        method="GET"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <label className="block min-w-[220px] flex-1">
          <span className={labelClass}>Search</span>
          <input
            name="q"
            defaultValue={query}
            placeholder="Recipient or subject…"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Status</span>
          <select name="status" defaultValue={statusFilter} className={inputClass}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Channel</span>
          <select name="channel" defaultValue={channelFilter} className={inputClass}>
            <option value="">All channels</option>
            {CHANNEL_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded-lg bg-royal px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          Apply filters
        </button>
        {hasFilters && (
          <Link
            href="/notifications"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 transition hover:bg-slate-50"
          >
            Reset
          </Link>
        )}
      </form>

      <SectionCard
        title="Message log"
        description={`Latest ${rows.length === 100 ? "100" : rows.length} of ${totalCount} message${
          totalCount === 1 ? "" : "s"
        }, newest first.`}
        padded={false}
      >
        {rows.length === 0 ? (
          <EmptyState
            title={hasFilters ? "No messages match these filters" : "No messages yet"}
            description={
              hasFilters
                ? "Try a different status, channel or search term."
                : "Alerts appear here as soon as attendance, fee and notice workflows queue them — or send a test message above."
            }
            action={
              hasFilters ? (
                <HeaderLink href="/notifications" tone="outline">
                  Clear filters
                </HeaderLink>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Created</th>
                    <th className="px-4 py-3 font-semibold">Channel</th>
                    <th className="px-4 py-3 font-semibold">Template</th>
                    <th className="px-4 py-3 font-semibold">Recipient</th>
                    <th className="px-4 py-3 font-semibold">Subject</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Provider</th>
                    <th className="px-4 py-3 font-semibold">Attempts</th>
                    <th className="px-4 py-3 font-semibold">Error</th>
                    <th className="px-4 py-3 font-semibold">Sent at</th>
                    {canWrite && <th className="px-4 py-3 text-right font-semibold">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <tr key={row.id} className="align-top hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-600">
                        <span className="block">{formatDate(row.createdAt)}</span>
                        <span className="block font-mono text-[10px] text-slate-400">
                          {formatDate(row.createdAt, { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                            channelChipClass(row.channel)
                          )}
                        >
                          {row.channel}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {row.template}
                      </td>
                      <td className="px-4 py-3">
                        <span className="block font-mono text-[11px] text-slate-700">
                          {row.recipient || "—"}
                        </span>
                        {row.recipientName && (
                          <span className="block text-[10px] text-slate-400">
                            {row.recipientName}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {row.subject ? (
                          <span
                            title={row.subject}
                            className="block max-w-[200px] truncate text-[11px] text-slate-600"
                          >
                            {row.subject}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill status={row.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {row.provider ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-center text-[11px] text-slate-600">
                        {row.attempts}
                      </td>
                      <td className="px-4 py-3">
                        {row.error ? (
                          <span
                            title={row.error}
                            className="block max-w-[200px] truncate text-[11px] text-rose-700"
                          >
                            {row.error}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-500">
                        {row.sentAt ? formatDate(row.sentAt) : "—"}
                      </td>
                      {canWrite && (
                        <td className="px-4 py-3 text-right">
                          {row.status === "QUEUED" || row.status === "FAILED" ? (
                            <form
                              action={async (formData: FormData) => {
                                "use server";
                                const result = await retryNotification(formData);
                                flashResult("/notifications", result, "Message sent");
                              }}
                            >
                              <input type="hidden" name="id" value={row.id} />
                              <SubmitButton variant="outline" size="sm">
                                <RefreshCw className="h-3 w-3" /> Retry
                              </SubmitButton>
                            </form>
                          ) : (
                            <span className="text-[11px] text-slate-300">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 text-[11px] text-slate-600">
              <span className="font-semibold text-navy">
                {sentTotal} sent of {totalCount} total
              </span>
              <span>{queuedCount} queued</span>
              <span>{failedCount} failed</span>
              <span>{skippedCount} skipped</span>
              <span className="ml-auto hidden max-w-md text-right sm:block">
                <strong className="font-semibold text-slate-700">Legend:</strong> QUEUED waiting for
                dispatch · SENT accepted by the provider · FAILED retries exhausted · SKIPPED no
                recipient address
              </span>
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
