import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { dispatchQueue } from "@/lib/notifications";

export const dynamic = "force-dynamic";

async function authorized(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET ?? "";
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") ?? "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const url = new URL(request.url);
    const querySecret = url.searchParams.get("secret") ?? "";
    if (bearer === cronSecret || querySecret === cronSecret) return true;
  }

  const session = await getSession();
  if (session?.user && can(session.user.role, "notifications.write")) {
    return true;
  }
  return false;
}

async function handle(request: Request) {
  if (!(await authorized(request))) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get("limit") ?? 25);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, Math.round(rawLimit)) : 25;

  const outcome = await dispatchQueue(limit);
  return NextResponse.json({ ok: true, ...outcome });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
