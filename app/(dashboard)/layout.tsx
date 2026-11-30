import { redirect } from "next/navigation";
import { ReactNode } from "react";
import { requireUser } from "@/lib/session-guard";
import { DashboardSidebar, MobileNav, ReplayIntroButton } from "@/components/dashboard/sidebar";
import { Breadcrumb } from "@/components/dashboard/breadcrumb";
import { PageTransition } from "@/components/dashboard/page-transition";
import { FlashMessage } from "@/components/dashboard/flash-message";
import { ThemeToggle } from "@/components/theme-toggle";
import { isPortalRole, ROLE_LABELS, type Role } from "@/lib/rbac";

export const metadata = { title: "SES Portal | Dashboard" };

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();

  // Parents and students have a purpose-built portal with no staff navigation.
  if (isPortalRole(user.role)) redirect("/parent");

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-[#060B18]">
      <DashboardSidebar user={user} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 lg:px-6">
          <MobileNav user={user} />
          <Breadcrumb />
          <div className="ml-auto flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <ThemeToggle />
            <ReplayIntroButton className="hidden sm:inline-flex" />
            <span className="hidden max-w-[160px] truncate md:block">{user.name ?? user.email}</span>
            <span className="rounded-full bg-navy px-2.5 py-0.5 text-[11px] font-semibold text-gold dark:border dark:border-amber-400/30 dark:bg-slate-800">
              {ROLE_LABELS[user.role as Role] ?? user.role.replace(/_/g, " ")}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <div className="mb-4">
            <FlashMessage />
          </div>
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
