"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { GraduationCap, User } from "lucide-react";

export type SwitcherChild = {
  id: string;
  firstName: string;
  lastName: string;
  className: string;
  section: string;
  rollNumber: string;
};

/**
 * Child selector for guardians with more than one enrolled child. The selection is
 * carried in the query string and validated server-side against the guardian's
 * linked students on every page.
 */
export function ChildSwitcher({
  students,
  selectedId,
}: {
  students: SwitcherChild[];
  selectedId: string;
}) {
  const pathname = usePathname();
  if (students.length === 0) return null;

  if (students.length === 1) {
    const child = students[0];
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-sm">
        <User className="h-3.5 w-3.5 text-cyan-600" />
        <span className="font-semibold text-navy">
          {child.firstName} {child.lastName}
        </span>
        <span className="text-slate-400">•</span>
        <span>
          {child.className} {child.section} • Roll {child.rollNumber}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Child</span>
      {students.map((child) => {
        const active = child.id === selectedId;
        return (
          <Link
            key={child.id}
            href={`${pathname}?studentId=${child.id}`}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
              active
                ? "border-cyan-500/40 bg-cyan-50 text-cyan-800"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            )}
          >
            <GraduationCap className={cn("h-3.5 w-3.5", active ? "text-cyan-600" : "text-slate-400")} />
            {child.firstName} {child.lastName}
          </Link>
        );
      })}
    </div>
  );
}
