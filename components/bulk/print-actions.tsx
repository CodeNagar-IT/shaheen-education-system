"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Print toolbar shared by the batch-printing screens. Mirrors the `no-print`
 * action bar used by the single challan / report-card templates: a dark glass
 * strip that disappears when the page is printed.
 */
export function PrintActions({
  title,
  subtitle,
  backHref = "/bulk",
  backLabel = "Back to Bulk & Exports",
  printLabel = "Print",
  className,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  printLabel?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/20 bg-slate-900/90 p-4 text-white shadow-xl backdrop-blur-xl",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <Link
          href={backHref}
          aria-label={backLabel}
          title={backLabel}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-cyan-400 transition hover:bg-white/10"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="truncate font-serif text-lg font-bold text-white">{title}</h1>
          {subtitle && (
            <p className="mt-0.5 truncate font-mono text-xs text-slate-400">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Link
          href={backHref}
          className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 sm:inline-flex"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110 active:scale-95"
        >
          <Printer className="h-4 w-4" /> {printLabel}
        </button>
      </div>
    </div>
  );
}
