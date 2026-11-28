import Link from "next/link";
import { ShieldAlert, ArrowLeft, Home } from "lucide-react";
import { getSession } from "@/lib/auth";
import { landingFor, ROLE_LABELS, type Role } from "@/lib/rbac";

export const metadata = { title: "Access denied | Shaheen Education System" };

export default async function DeniedPage({
  searchParams,
}: {
  searchParams: { from?: string };
}) {
  const session = await getSession();
  const role = session?.user?.role ?? "";
  const home = session?.user ? landingFor(role) : "/login";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#040814] px-4 text-slate-100">
      <div className="w-full max-w-lg rounded-3xl border border-rose-500/30 bg-slate-900/80 p-8 text-center shadow-2xl backdrop-blur-xl">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/10">
          <ShieldAlert className="h-8 w-8 text-rose-400" />
        </div>
        <p className="text-[11px] font-mono uppercase tracking-[0.25em] text-rose-400">
          Authorisation required
        </p>
        <h1 className="mt-2 font-serif text-2xl font-bold text-white">Access denied</h1>
        <p className="mt-3 text-sm text-slate-300">
          {session?.user
            ? `Your role (${ROLE_LABELS[role as Role] ?? role}) does not have permission to open this module.`
            : "You need to sign in to continue."}
        </p>
        {searchParams.from && (
          <p className="mt-2 font-mono text-xs text-slate-500">Requested: {searchParams.from}</p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={home}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-cyan-400"
          >
            <Home className="h-4 w-4" /> Go to my dashboard
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" /> Public site
          </Link>
        </div>
      </div>
    </main>
  );
}
