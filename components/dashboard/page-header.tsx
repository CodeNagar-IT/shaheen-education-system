import Link from "next/link";
import { cn } from "@/lib/utils";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-700">{eyebrow}</p>
        )}
        <h1 className="font-serif text-2xl font-bold tracking-tight text-navy">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function HeaderLink({
  href,
  children,
  tone = "navy",
}: {
  href: string;
  children: React.ReactNode;
  tone?: "navy" | "outline" | "gold";
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition",
        tone === "navy" && "bg-navy text-white hover:bg-navy/90",
        tone === "gold" && "bg-gold text-navy hover:bg-yellow-400",
        tone === "outline" && "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      )}
    >
      {children}
    </Link>
  );
}

export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
  padded = true,
}: {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm",
        className
      )}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            {title && <h2 className="font-serif text-base font-bold text-navy">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {description && <p className="max-w-md text-xs text-slate-500">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

const TONES: Record<string, string> = {
  paid: "bg-emerald-100 text-emerald-800 border-emerald-200",
  sent: "bg-emerald-100 text-emerald-800 border-emerald-200",
  approved: "bg-emerald-100 text-emerald-800 border-emerald-200",
  present: "bg-emerald-100 text-emerald-800 border-emerald-200",
  active: "bg-emerald-100 text-emerald-800 border-emerald-200",
  returning: "bg-emerald-100 text-emerald-800 border-emerald-200",
  published: "bg-cyan-100 text-cyan-800 border-cyan-200",
  pending: "bg-amber-100 text-amber-800 border-amber-200",
  partial: "bg-amber-100 text-amber-800 border-amber-200",
  queued: "bg-amber-100 text-amber-800 border-amber-200",
  late: "bg-amber-100 text-amber-800 border-amber-200",
  submitted: "bg-amber-100 text-amber-800 border-amber-200",
  "under_review": "bg-sky-100 text-sky-800 border-sky-200",
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  archived: "bg-slate-100 text-slate-700 border-slate-200",
  inactive: "bg-slate-100 text-slate-700 border-slate-200",
  leave: "bg-slate-100 text-slate-700 border-slate-200",
  overdue: "bg-rose-100 text-rose-800 border-rose-200",
  failed: "bg-rose-100 text-rose-800 border-rose-200",
  rejected: "bg-rose-100 text-rose-800 border-rose-200",
  absent: "bg-rose-100 text-rose-800 border-rose-200",
  issued: "bg-sky-100 text-sky-800 border-sky-200",
};

export function StatusPill({ status, className }: { status: string; className?: string }) {
  const key = status.toLowerCase();
  const tone = TONES[key] ?? "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide",
        tone,
        className
      )}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}
