import { redirect } from "next/navigation";
import Link from "next/link";
import { requireUser, getPortalStudents } from "@/lib/session-guard";
import { isPortalRole, landingFor, ROLE_LABELS, type Role } from "@/lib/rbac";
import { Emblem } from "@/components/public/emblem";
import { PortalNav } from "@/components/portal/portal-nav";
import { FlashMessage } from "@/components/dashboard/flash-message";
import { ThemeToggle } from "@/components/theme-toggle";
import { ShieldCheck } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Family portal | Shaheen Education System" };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!isPortalRole(user.role)) redirect(landingFor(user.role));

  const children_ = await getPortalStudents(user);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#060B18]">
      <header className="bg-[#060B18] text-white border-b border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/parent" className="flex items-center gap-3">
              <div className="rounded-full border border-cyan-500/30 bg-slate-950 p-1">
                <Emblem className="h-9 w-9" />
              </div>
              <div>
                <p className="font-serif text-sm font-bold leading-tight text-white sm:text-base">
                  Shaheen Education System
                </p>
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold">
                  <ShieldCheck className="h-3 w-3 text-emerald-400" />
                  Family Portal
                </p>
              </div>
            </Link>
            <div className="ml-auto flex items-center gap-3">
              <ThemeToggle className="border-white/15 bg-white/10 text-slate-200 hover:bg-white/15 hover:text-white" />
              <div className="text-right">
                <p className="truncate text-xs font-semibold text-white">{user.name ?? user.email}</p>
                <p className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
                  {ROLE_LABELS[user.role as Role] ?? user.role} •{" "}
                  {children_.length > 1 ? `${children_.length} children` : children_[0]?.className ?? "—"}
                </p>
              </div>
            </div>
          </div>
          <PortalNav />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-4">
          <FlashMessage />
        </div>
        {children}
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-8 text-center text-[11px] text-slate-400 sm:px-6">
        Access is limited to the students linked to your account. Questions? Call the campus office on{" "}
        <a href="tel:+923005512345" className="font-semibold text-slate-600 hover:underline">
          +92 300 5512345
        </a>
        .
      </footer>
    </div>
  );
}
