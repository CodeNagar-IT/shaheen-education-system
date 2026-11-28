"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  CalendarDays,
  ClipboardCheck,
  GraduationCap,
  Home,
  LogOut,
  Megaphone,
  NotebookPen,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/parent", label: "Overview", icon: Home },
  { href: "/parent/attendance", label: "Attendance", icon: ClipboardCheck },
  { href: "/parent/results", label: "Results", icon: GraduationCap },
  { href: "/parent/fees", label: "Fees", icon: Wallet },
  { href: "/parent/homework", label: "Homework", icon: NotebookPen },
  { href: "/parent/timetable", label: "Timetable", icon: CalendarDays },
  { href: "/parent/notices", label: "Notices", icon: Megaphone },
];

export function PortalNav({ studentId }: { studentId?: string }) {
  const pathname = usePathname();
  const suffix = studentId ? `?studentId=${studentId}` : "";

  return (
    <nav className="flex items-center gap-1 overflow-x-auto pb-1">
      {TABS.map((tab) => {
        const active = tab.href === "/parent" ? pathname === "/parent" : pathname.startsWith(tab.href);
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={`${tab.href}${suffix}`}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
              active
                ? "bg-cyan-500 text-slate-950 shadow-sm"
                : "text-slate-300 hover:bg-white/10 hover:text-white"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {tab.label}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={() => signOut({ callbackUrl: "/login" })}
        className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-rose-400/40 hover:bg-rose-500/20 hover:text-rose-100"
      >
        <LogOut className="h-3.5 w-3.5" /> Sign out
      </button>
    </nav>
  );
}
