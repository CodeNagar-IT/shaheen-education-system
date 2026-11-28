"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOut } from "next-auth/react";
import {
  Activity,
  BadgeCheck,
  Bell,
  BookOpen,
  Bus,
  CalendarClock,
  ClipboardCheck,
  Coins,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Home,
  LayoutDashboard,
  Library,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Receipt,
  School,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCog,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { Emblem } from "@/components/public/emblem";
import { cn } from "@/lib/utils";
import { can, type Permission } from "@/lib/rbac";

type NavItem = { href: string; label: string; icon: LucideIcon; permission: Permission };
type NavGroup = { title: string; items: NavItem[] };

const GROUPS: NavGroup[] = [
  {
    title: "Overview",
    items: [{ href: "/admin", label: "Executive Dashboard", icon: LayoutDashboard, permission: "dashboard.read" }],
  },
  {
    title: "Academics",
    items: [
      { href: "/students", label: "Students", icon: Users, permission: "students.read" },
      { href: "/guardians", label: "Parents & Guardians", icon: UserCog, permission: "guardians.read" },
      { href: "/attendance", label: "Attendance", icon: ClipboardCheck, permission: "attendance.read" },
      { href: "/results", label: "Exams & Results", icon: GraduationCap, permission: "results.read" },
      { href: "/timetable", label: "Timetable", icon: CalendarClock, permission: "timetable.read" },
      { href: "/homework", label: "Homework / Diary", icon: BookOpen, permission: "homework.read" },
    ],
  },
  {
    title: "Finance",
    items: [
      { href: "/fees", label: "Fees & Challans", icon: Wallet, permission: "fees.read" },
      { href: "/finance/collections", label: "Collection Reports", icon: Receipt, permission: "fees.reports" },
      { href: "/staff/payroll", label: "Payroll", icon: Coins, permission: "staff.payroll" },
    ],
  },
  {
    title: "People",
    items: [
      { href: "/staff", label: "Staff Directory", icon: BadgeCheck, permission: "staff.read" },
      { href: "/staff/attendance", label: "Staff Attendance", icon: Activity, permission: "staff.attendance" },
      { href: "/staff/leaves", label: "Leave Requests", icon: CalendarClock, permission: "staff.leave" },
    ],
  },
  {
    title: "Operations",
    items: [
      { href: "/notices", label: "Notice Board", icon: Megaphone, permission: "notices.read" },
      { href: "/notifications", label: "Alerts & Logs", icon: Bell, permission: "notifications.read" },
      { href: "/library", label: "Library", icon: Library, permission: "library.read" },
      { href: "/transport", label: "Transport", icon: Bus, permission: "transport.read" },
      { href: "/bulk", label: "Bulk & Exports", icon: FileSpreadsheet, permission: "bulk.read" },
    ],
  },
  {
    title: "Admissions",
    items: [
      { href: "/applications", label: "Applications", icon: FileText, permission: "admissions.read" },
      { href: "/inquiries", label: "Inquiries", icon: MessageSquare, permission: "inquiries.read" },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/audit", label: "Audit Trail", icon: ShieldCheck, permission: "audit.read" },
      { href: "/settings", label: "School Settings", icon: Settings, permission: "settings.write" },
    ],
  },
  {
    title: "My Portal",
    items: [
      { href: "/parent", label: "Family Dashboard", icon: Home, permission: "portal.read" },
      { href: "/parent/attendance", label: "Child Attendance", icon: ClipboardCheck, permission: "portal.read" },
      { href: "/parent/results", label: "Results", icon: GraduationCap, permission: "portal.read" },
      { href: "/parent/fees", label: "Fees", icon: Wallet, permission: "portal.read" },
      { href: "/parent/notices", label: "Notices", icon: Megaphone, permission: "portal.read" },
    ],
  },
];

function visibleGroups(role: string): NavGroup[] {
  return GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => can(role, item.permission)),
  })).filter((group) => group.items.length > 0);
}

function NavLinks({ role, onNavigate }: { role: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = visibleGroups(role);

  return (
    <nav className="flex-1 space-y-4 overflow-y-auto p-3">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="px-3 pb-1 pt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
            {group.title}
          </p>
          <div className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href !== "/parent" && pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition",
                    active
                      ? "border border-cyan-500/30 bg-gradient-to-r from-cyan-500/20 to-blue-600/10 font-semibold text-cyan-300"
                      : "border border-transparent text-slate-400 hover:bg-white/5 hover:text-white"
                  )}
                >
                  {active && (
                    <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
                  )}
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-transform group-hover:scale-110",
                      active ? "text-cyan-400" : "text-slate-400 group-hover:text-slate-200"
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function Brand({ user }: { user: SidebarUser }) {
  return (
    <>
      <div className="relative flex items-center gap-3 border-b border-cyan-500/15 bg-gradient-to-b from-cyan-950/30 to-transparent px-4 py-4">
        <div className="relative shrink-0">
          <div className="absolute -inset-1 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 opacity-60 blur-sm" />
          <div className="relative rounded-full border border-cyan-500/30 bg-slate-950 p-1">
            <Emblem className="h-9 w-9" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="truncate font-serif text-sm font-bold tracking-tight text-white">SHAHEEN SYSTEM</p>
          <div className="mt-0.5 flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <p className="truncate font-mono text-[10px] font-medium uppercase tracking-wider text-cyan-400">
              {user.role.replace(/_/g, " ")}
            </p>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between border-b border-cyan-500/10 bg-cyan-950/40 px-4 py-2 text-[11px]">
        <span className="flex min-w-0 items-center gap-1 text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <span className="truncate">{user.branchName ?? "HQ / All Branches"}</span>
        </span>
        <span className="rounded border border-cyan-500/30 bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[9px] uppercase text-cyan-300">
          Live
        </span>
      </div>
    </>
  );
}

function Footer({ user }: { user: SidebarUser }) {
  return (
    <div className="border-t border-cyan-500/15 bg-slate-950/80 p-4">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-gradient-to-tr from-cyan-500 to-emerald-500 text-xs font-bold text-white">
          {user.name ? user.name.slice(0, 2).toUpperCase() : "SE"}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-white">{user.name}</p>
          <p className="truncate font-mono text-[10px] text-cyan-400/80">{user.email}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link
          href="/"
          className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-2 text-[11px] font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <School className="h-3.5 w-3.5 text-emerald-400" /> Website
        </Link>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-2 text-[11px] font-medium text-slate-300 transition hover:border-rose-500/30 hover:bg-rose-500/20 hover:text-rose-200"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
      </div>
    </div>
  );
}

export type SidebarUser = {
  name?: string | null;
  email?: string | null;
  role: string;
  branchName?: string | null;
};

export function DashboardSidebar({ user }: { user: SidebarUser }) {
  return (
    <aside className="no-print sticky top-0 z-30 hidden h-screen w-64 shrink-0 flex-col border-r border-cyan-500/15 bg-slate-950/95 text-slate-200 shadow-2xl backdrop-blur-xl lg:flex">
      <Brand user={user} />
      <NavLinks role={user.role} />
      <Footer user={user} />
    </aside>
  );
}

export function MobileNav({ user }: { user: SidebarUser }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-slate-950 shadow-2xl">
            <div className="flex items-center justify-between pr-2">
              <div className="flex-1">
                <Brand user={user} />
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavLinks role={user.role} onNavigate={() => setOpen(false)} />
            <Footer user={user} />
          </div>
        </div>
      )}
    </>
  );
}

export function ReplayIntroButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        window.dispatchEvent(new CustomEvent("shaheen:replay-intro"));
      }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-500/20",
        className
      )}
    >
      <Sparkles className="h-3.5 w-3.5" /> Replay intro
    </button>
  );
}
