import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requirePermission, branchScope } from "@/lib/session-guard";
import { prisma } from "@/lib/db";
import { can, ROLE_LABELS, ROLES, type Role } from "@/lib/rbac";
import { flashError, flashResult, flashSuccess } from "@/lib/flash";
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
  createNotice,
  updateNotice,
  setNoticeStatus,
  togglePin,
  deleteNotice,
  broadcastNotice,
} from "@/app/actions/notices";
import { cn, formatDate } from "@/lib/utils";
import { Archive, FileText, Megaphone, Pin, Star, Trash2 } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Notice board & circulars | SES Portal" };

const CATEGORY_OPTIONS = [
  "General",
  "Exams",
  "Events",
  "Fees",
  "Holidays",
  "Admissions",
  "Staff",
];

const AUDIENCE_OPTIONS = [
  { value: "ALL", label: "Everyone" },
  { value: "CLASS", label: "A single class" },
  { value: "ROLE", label: "A specific role" },
  { value: "STAFF", label: "All staff" },
];

const STATUS_OPTIONS = ["PUBLISHED", "DRAFT", "ARCHIVED"];

const CHANNEL_OPTIONS = [
  { value: "SMS", label: "SMS" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
];

const noticeInclude = {
  branch: { select: { name: true } },
  createdBy: { select: { name: true, email: true } },
} satisfies Prisma.NoticeInclude;

type NoticeRow = Prisma.NoticeGetPayload<{ include: typeof noticeInclude }>;

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

function toDateInput(value: Date | null) {
  return value ? value.toISOString().slice(0, 10) : "";
}

function audienceLabel(notice: {
  audience: string;
  audienceRole: string | null;
  className: string | null;
}) {
  if (notice.audience === "CLASS") {
    return notice.className ? `Class: ${notice.className}` : "Selected class";
  }
  if (notice.audience === "ROLE") {
    return notice.audienceRole
      ? ROLE_LABELS[notice.audienceRole as Role] ?? notice.audienceRole
      : "Selected role";
  }
  if (notice.audience === "STAFF") return "All staff";
  return "Everyone";
}

/** Guardian broadcasts only make sense for families, not staff audiences. */
function isGuardianAudience(notice: { audience: string; audienceRole: string | null }) {
  if (notice.audience === "STAFF") return false;
  if (notice.audience === "ROLE" && notice.audienceRole !== null) {
    return notice.audienceRole === "PARENT" || notice.audienceRole === "STUDENT";
  }
  return true;
}

function NoticeCard({
  notice,
  canWrite,
  canBroadcast,
}: {
  notice: NoticeRow;
  canWrite: boolean;
  canBroadcast: boolean;
}) {
  const expired = notice.expiresAt !== null && notice.expiresAt.getTime() < Date.now();
  const broadcastable = canBroadcast && notice.status !== "DRAFT" && isGuardianAudience(notice);
  const headingId = `notice-heading-${notice.id}`;

  return (
    <article
      aria-labelledby={headingId}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cyan-800">
              {notice.category}
            </span>
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
              {audienceLabel(notice)}
            </span>
            {notice.pinned && (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                <Pin className="h-3 w-3" /> Pinned
              </span>
            )}
            <StatusPill status={notice.status} />
          </div>
          <h3 id={headingId} className="font-serif text-lg font-bold leading-snug text-navy">
            {notice.title}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-500">
            {notice.branch?.name ?? "All campuses"}
          </span>
          {canWrite && (
            <form
              action={async (formData: FormData) => {
                "use server";
                const result = await togglePin(formData);
                flashResult(
                  "/notices",
                  result,
                  result.ok ? "Pinned state updated" : "Could not update the pinned state"
                );
              }}
            >
              <input type="hidden" name="id" value={notice.id} />
              <SubmitButton
                variant="ghost"
                size="sm"
                aria-label={notice.pinned ? `Unpin ${notice.title}` : `Pin ${notice.title}`}
                title={notice.pinned ? "Unpin notice" : "Pin notice"}
              >
                <Star
                  className={cn(
                    "h-4 w-4",
                    notice.pinned ? "fill-gold text-gold" : "text-slate-400"
                  )}
                />
              </SubmitButton>
            </form>
          )}
        </div>
      </div>

      <div className="space-y-3 px-5 py-4">
        <p className="line-clamp-3 whitespace-pre-line text-sm text-slate-600">{notice.body}</p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span>Published {formatDate(notice.publishedAt)}</span>
          {notice.expiresAt && (
            <span className={expired ? "font-semibold text-rose-600" : undefined}>
              {expired ? "Expired" : "Expires"} {formatDate(notice.expiresAt)}
            </span>
          )}
          <span>
            By {notice.createdBy?.name ?? notice.createdBy?.email ?? "System"}
          </span>
          <span>Updated {formatDate(notice.updatedAt)}</span>
        </div>

        {canWrite && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              {notice.status === "DRAFT" && (
                <form
                  action={async (formData: FormData) => {
                    "use server";
                    const result = await setNoticeStatus(formData);
                    flashResult("/notices", result, "Notice published");
                  }}
                >
                  <input type="hidden" name="id" value={notice.id} />
                  <input type="hidden" name="status" value="PUBLISHED" />
                  <SubmitButton variant="success" size="sm">
                    Publish
                  </SubmitButton>
                </form>
              )}
              {notice.status === "PUBLISHED" && (
                <form
                  action={async (formData: FormData) => {
                    "use server";
                    const result = await setNoticeStatus(formData);
                    flashResult("/notices", result, "Notice archived");
                  }}
                >
                  <input type="hidden" name="id" value={notice.id} />
                  <input type="hidden" name="status" value="ARCHIVED" />
                  <SubmitButton variant="outline" size="sm">
                    Archive
                  </SubmitButton>
                </form>
              )}
              {notice.status === "ARCHIVED" && (
                <form
                  action={async (formData: FormData) => {
                    "use server";
                    const result = await setNoticeStatus(formData);
                    flashResult("/notices", result, "Notice restored to the board");
                  }}
                >
                  <input type="hidden" name="id" value={notice.id} />
                  <input type="hidden" name="status" value="PUBLISHED" />
                  <SubmitButton variant="success" size="sm">
                    Restore
                  </SubmitButton>
                </form>
              )}
            </div>

            <details className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                Edit notice
              </summary>
              <form
                action={async (formData: FormData) => {
                  "use server";
                  const result = await updateNotice(formData);
                  flashResult("/notices", result, "Notice updated");
                }}
                className="mt-3 grid gap-3 sm:grid-cols-2"
              >
                <input type="hidden" name="id" value={notice.id} />
                <label className="block sm:col-span-2">
                  <span className={labelClass}>Title</span>
                  <input
                    name="title"
                    defaultValue={notice.title}
                    required
                    maxLength={160}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Category</span>
                  <select name="category" defaultValue={notice.category} className={inputClass}>
                    {!CATEGORY_OPTIONS.includes(notice.category) && (
                      <option value={notice.category}>{notice.category}</option>
                    )}
                    {CATEGORY_OPTIONS.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={labelClass}>Audience</span>
                  <select name="audience" defaultValue={notice.audience} className={inputClass}>
                    {!AUDIENCE_OPTIONS.some((option) => option.value === notice.audience) && (
                      <option value={notice.audience}>{notice.audience}</option>
                    )}
                    {AUDIENCE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={labelClass}>Class (audience = class)</span>
                  <input
                    name="className"
                    defaultValue={notice.className ?? ""}
                    placeholder="e.g. Class 10"
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Role (audience = role)</span>
                  <select
                    name="audienceRole"
                    defaultValue={notice.audienceRole ?? ""}
                    className={inputClass}
                  >
                    <option value="">— not role specific —</option>
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={labelClass}>Expiry date</span>
                  <input
                    type="date"
                    name="expiresAt"
                    defaultValue={toDateInput(notice.expiresAt)}
                    className={inputClass}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      name="pinned"
                      defaultChecked={notice.pinned}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Pin to the top
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      name="publish"
                      defaultChecked={notice.status === "PUBLISHED"}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Published
                  </label>
                </div>
                <label className="block sm:col-span-2">
                  <span className={labelClass}>Body</span>
                  <textarea
                    name="body"
                    defaultValue={notice.body}
                    required
                    rows={5}
                    maxLength={5000}
                    className={inputClass}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                  <SubmitButton size="sm">Save changes</SubmitButton>
                  <span className="text-[11px] text-slate-500">
                    Unchecking “Published” moves a live notice back to drafts. Archived notices stay
                    archived until restored.
                  </span>
                </div>
              </form>
            </details>

            {broadcastable && (
              <details className="rounded-xl border border-cyan-200 bg-cyan-50/40 px-3 py-2">
                <summary className="cursor-pointer text-xs font-semibold text-cyan-900">
                  Broadcast to guardians
                </summary>
                <form
                  action={async (formData: FormData) => {
                    "use server";
                    const result = await broadcastNotice(formData);
                    if (!result.ok) {
                      flashError(
                        "/notices",
                        result.error ?? "The broadcast could not be queued."
                      );
                    }
                    flashSuccess(
                      "/notices",
                      `Queued ${result.queued ?? 0} message(s); ${result.skipped ?? 0} skipped.`
                    );
                  }}
                  className="mt-3 flex flex-wrap items-end gap-2"
                >
                  <input type="hidden" name="id" value={notice.id} />
                  <label className="block">
                    <span className={labelClass}>Channel</span>
                    <select name="channel" className={inputClass} defaultValue="SMS">
                      {CHANNEL_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <SubmitButton size="sm" variant="gold">
                    Queue broadcast
                  </SubmitButton>
                </form>
                <p className="mt-2 text-[11px] text-slate-600">
                  One queued message per guardian of an active student in this notice&apos;s audience.
                  Recipients without a contact address, and siblings sharing one guardian contact, are
                  skipped. Messages are delivered from Alerts &amp; Logs.
                </p>
              </details>
            )}

            {notice.status === "ARCHIVED" && (
              <details className="rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2">
                <summary className="cursor-pointer text-xs font-semibold text-rose-700">
                  Delete archived notice
                </summary>
                <form
                  action={async (formData: FormData) => {
                    "use server";
                    const result = await deleteNotice(formData);
                    flashResult("/notices", result, "Archived notice deleted");
                  }}
                  className="mt-3 flex flex-wrap items-center gap-2"
                >
                  <input type="hidden" name="id" value={notice.id} />
                  <SubmitButton variant="danger" size="sm">
                    <Trash2 className="h-3.5 w-3.5" /> Confirm permanent delete
                  </SubmitButton>
                  <span className="text-[11px] text-rose-700">
                    The notice is removed from the board; the audit trail keeps a snapshot.
                  </span>
                </form>
              </details>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default async function NoticesPage({
  searchParams,
}: {
  searchParams: { status?: string; audience?: string; category?: string; q?: string };
}) {
  const user = await requirePermission("notices.read");
  const canWrite = can(user.role, "notices.write");
  const canNotify = can(user.role, "notifications.write");
  const canBroadcast = canWrite && canNotify;

  const requestedStatus = (searchParams.status ?? "").toUpperCase();
  const requestedAudience = (searchParams.audience ?? "").toUpperCase();
  const requestedCategory = searchParams.category ?? "";
  const query = (searchParams.q ?? "").trim();

  const statusFilter = STATUS_OPTIONS.includes(requestedStatus) ? requestedStatus : "";
  const audienceFilter = AUDIENCE_OPTIONS.some((option) => option.value === requestedAudience)
    ? requestedAudience
    : "";
  const categoryFilter = CATEGORY_OPTIONS.includes(requestedCategory) ? requestedCategory : "";
  const hasFilters = Boolean(statusFilter || audienceFilter || categoryFilter || query);

  const scope = branchScope(user);

  const where: Prisma.NoticeWhereInput = {
    ...scope,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(audienceFilter ? { audience: audienceFilter } : {}),
    ...(categoryFilter ? { category: categoryFilter } : {}),
    ...(query
      ? { OR: [{ title: { contains: query } }, { body: { contains: query } }] }
      : {}),
  };

  const [notices, publishedCount, draftCount, archivedCount, pinnedCount] = await Promise.all([
    prisma.notice.findMany({
      where,
      include: noticeInclude,
      orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
      take: 200,
    }),
    prisma.notice.count({ where: { ...scope, status: "PUBLISHED" } }),
    prisma.notice.count({ where: { ...scope, status: "DRAFT" } }),
    prisma.notice.count({ where: { ...scope, status: "ARCHIVED" } }),
    prisma.notice.count({ where: { ...scope, pinned: true } }),
  ]);

  const branches =
    user.role === "SUPER_ADMIN"
      ? await prisma.branch.findMany({
          select: { id: true, name: true },
          orderBy: [{ isMain: "desc" }, { name: "asc" }],
        })
      : [];

  const stats = [
    {
      label: "Published",
      value: String(publishedCount),
      hint: "Live on the notice board",
      icon: Megaphone,
      tone: "royal" as const,
    },
    {
      label: "Drafts",
      value: String(draftCount),
      hint: "Not visible to families yet",
      icon: FileText,
      tone: "slate" as const,
    },
    {
      label: "Archived",
      value: String(archivedCount),
      hint: "Kept for the record",
      icon: Archive,
      tone: "navy" as const,
    },
    {
      label: "Pinned",
      value: String(pinnedCount),
      hint: "Shown first on the board",
      icon: Pin,
      tone: "gold" as const,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Notice board & circulars"
        description="Publish circulars for the whole school, a class, a role or staff — then push the same notice to guardians over SMS, WhatsApp or email."
        actions={
          canNotify ? (
            <HeaderLink href="/notifications" tone="outline">
              Alert queue &amp; logs
            </HeaderLink>
          ) : undefined
        }
      />

      <StatGrid items={stats} />

      {canWrite && (
        <SectionCard
          title="Compose a notice"
          description="Publish immediately, or save a draft and publish once it has been reviewed."
        >
          <form
            action={async (formData: FormData) => {
              "use server";
              const result = await createNotice(formData);
              flashResult("/notices", result, "Notice saved");
            }}
            className="grid gap-4 lg:grid-cols-2"
          >
            <label className="block lg:col-span-2">
              <span className={labelClass}>Title</span>
              <input
                name="title"
                required
                maxLength={160}
                placeholder="e.g. Winter uniform from 15 November"
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className={labelClass}>Category</span>
              <select name="category" defaultValue="General" className={inputClass}>
                {CATEGORY_OPTIONS.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>Audience</span>
              <select name="audience" defaultValue="ALL" className={inputClass}>
                {AUDIENCE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>Class (only when audience = class)</span>
              <input
                name="className"
                placeholder="e.g. Class 10"
                maxLength={40}
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className={labelClass}>Role (only when audience = role)</span>
              <select name="audienceRole" defaultValue="" className={inputClass}>
                <option value="">— not role specific —</option>
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>Expiry date (optional)</span>
              <input type="date" name="expiresAt" className={inputClass} />
            </label>

            {user.role === "SUPER_ADMIN" && (
              <label className="block">
                <span className={labelClass}>Campus</span>
                <select name="branchId" defaultValue="" className={inputClass}>
                  <option value="">All campuses (global notice)</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block lg:col-span-2">
              <span className={labelClass}>Body</span>
              <textarea
                name="body"
                required
                rows={6}
                maxLength={5000}
                placeholder="Write the circular exactly as families should read it…"
                className={inputClass}
              />
            </label>

            <div className="flex flex-wrap items-center gap-5 lg:col-span-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="pinned"
                  className="h-4 w-4 rounded border-slate-300"
                />
                Pin to the top
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="publish"
                  defaultChecked
                  className="h-4 w-4 rounded border-slate-300"
                />
                Publish immediately
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 lg:col-span-2">
              <SubmitButton>Save notice</SubmitButton>
              <p className="text-[11px] text-slate-500">
                Every change is written to the audit trail. Leave “Publish immediately” unchecked to
                keep the notice as a draft.
              </p>
            </div>
          </form>
        </SectionCard>
      )}

      <form
        method="GET"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <label className="block min-w-[220px] flex-1">
          <span className={labelClass}>Search</span>
          <input
            name="q"
            defaultValue={query}
            placeholder="Search title or body…"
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
          <span className={labelClass}>Audience</span>
          <select name="audience" defaultValue={audienceFilter} className={inputClass}>
            <option value="">All audiences</option>
            {AUDIENCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Category</span>
          <select name="category" defaultValue={categoryFilter} className={inputClass}>
            <option value="">All categories</option>
            {CATEGORY_OPTIONS.map((category) => (
              <option key={category} value={category}>
                {category}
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
            href="/notices"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 transition hover:bg-slate-50"
          >
            Reset
          </Link>
        )}
      </form>

      {notices.length === 0 ? (
        <SectionCard>
          <EmptyState
            title={hasFilters ? "No notices match these filters" : "No notices yet"}
            description={
              hasFilters
                ? "Try a different status, audience, category or search term."
                : canWrite
                ? "Compose the first circular for your campus using the form above."
                : "Notices published for your campus will appear here."
            }
            action={
              hasFilters ? (
                <HeaderLink href="/notices" tone="outline">
                  Clear filters
                </HeaderLink>
              ) : undefined
            }
          />
        </SectionCard>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-bold text-navy">Notice board</h2>
            <p className="text-xs text-slate-500">
              {notices.length}
              {notices.length === 200 ? " (latest 200)" : ""} notice
              {notices.length === 1 ? "" : "s"} matching
            </p>
          </div>
          {notices.map((notice) => (
            <NoticeCard
              key={notice.id}
              notice={notice}
              canWrite={canWrite}
              canBroadcast={canBroadcast}
            />
          ))}
        </div>
      )}
    </div>
  );
}
