"use client";

import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Upload } from "lucide-react";

type ImportOutcome = {
  ok: boolean;
  error?: string;
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
};

export function ImportCard({
  title,
  description,
  templateCsvHref,
  templateXlsxHref,
  action,
  children,
}: {
  title: string;
  description: string;
  templateCsvHref: string;
  templateXlsxHref: string;
  action: (formData: FormData) => Promise<ImportOutcome>;
  children?: React.ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await action(formData);
      setOutcome(result);
    });
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-serif text-base font-bold text-navy">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{description}</p>
        </div>
        <div className="flex gap-1.5 text-[11px] font-semibold">
          <a
            href={templateCsvHref}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
          >
            Template CSV
          </a>
          <a
            href={templateXlsxHref}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
          >
            Template XLSX
          </a>
        </div>
      </div>

      <form action={handleSubmit} className="space-y-3">
        {children}
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Upload .csv, .xls, or .xlsx
          </label>
          <input
            type="file"
            name="file"
            accept=".csv,.xls,.xlsx"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-navy/90 disabled:opacity-60"
        >
          <Upload className="h-3.5 w-3.5" />
          {pending ? "Importing…" : `Import ${title}`}
        </button>
      </form>

      {outcome && (
        <div
          className={`rounded-xl border p-3 text-xs space-y-1.5 ${
            outcome.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <p className="flex items-center gap-1.5 font-semibold">
            {outcome.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-600" />
            )}
            {outcome.ok
              ? `Done: ${outcome.created} created, ${outcome.updated} updated, ${outcome.skipped} skipped.`
              : outcome.error ?? "Import failed."}
          </p>
          {outcome.errors.length > 0 && (
            <ul className="list-disc pl-5 text-[11px] space-y-0.5">
              {outcome.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
