import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatTone = "navy" | "royal" | "gold" | "emerald" | "rose" | "slate";

const TONE_STYLES: Record<StatTone, { icon: string; bar: string }> = {
  navy: { icon: "bg-slate-900 text-cyan-400 border border-cyan-500/30", bar: "bg-cyan-500" },
  royal: { icon: "bg-cyan-500/15 text-cyan-700 border border-cyan-500/20", bar: "bg-sky-500" },
  gold: { icon: "bg-amber-500/15 text-amber-700 border border-amber-500/20", bar: "bg-gold" },
  emerald: { icon: "bg-emerald-500/15 text-emerald-700 border border-emerald-500/20", bar: "bg-emerald-500" },
  rose: { icon: "bg-rose-500/15 text-rose-700 border border-rose-500/20", bar: "bg-rose-500" },
  slate: { icon: "bg-slate-100 text-slate-600 border border-slate-200", bar: "bg-slate-400" },
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "navy",
  progress,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  tone?: StatTone;
  progress?: number;
}) {
  const styles = TONE_STYLES[tone];
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-cyan-500/40 hover:shadow-lg">
      <div className="absolute right-0 top-0 -mr-6 -mt-6 h-24 w-24 rounded-full bg-cyan-500/10 opacity-0 blur-xl transition-opacity duration-300 group-hover:opacity-100" />
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        {Icon && (
          <span className={cn("rounded-xl p-2.5", styles.icon)}>
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <p className="mt-3 font-serif text-3xl font-black tracking-tight text-navy">{value}</p>
      {typeof progress === "number" && (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={cn("h-full rounded-full", styles.bar)}
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      )}
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function StatGrid({
  items,
  columns = 4,
}: {
  items: React.ComponentProps<typeof StatCard>[];
  columns?: 2 | 3 | 4;
}) {
  return (
    <div
      className={cn(
        "grid gap-4",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "sm:grid-cols-2 xl:grid-cols-3",
        columns === 4 && "sm:grid-cols-2 xl:grid-cols-4"
      )}
    >
      {items.map((item) => (
        <StatCard key={item.label} {...item} />
      ))}
    </div>
  );
}
