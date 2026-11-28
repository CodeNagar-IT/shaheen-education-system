import { NextResponse } from "next/server";
import { withAuth } from "next-auth/middleware";
import { can, landingFor, permissionForPath } from "@/lib/rbac";

/**
 * Server-side route guard.
 *
 * Authentication is handled by NextAuth; authorisation is enforced here from the
 * permission matrix so a signed-in user cannot reach a module their role does not
 * own even by typing the URL directly. Server components re-check with
 * `requirePermission()` — defence in depth.
 */
export default withAuth(
  function middleware(request) {
    const { pathname } = request.nextUrl;
    const role = (request.nextauth.token?.role as string | undefined) ?? "";
    const permission = permissionForPath(pathname);

    if (permission && !can(role, permission)) {
      const denied = request.nextUrl.clone();
      denied.pathname = "/denied";
      denied.searchParams.set("from", pathname);
      return NextResponse.redirect(denied);
    }

    return NextResponse.next();
  },
  {
    secret: process.env.NEXTAUTH_SECRET,
    pages: { signIn: "/login" },
    callbacks: {
      authorized: ({ token }) => Boolean(token),
    },
  }
);

export const config = {
  matcher: [
    "/admin/:path*",
    "/students/:path*",
    "/guardians/:path*",
    "/attendance/:path*",
    "/results/:path*",
    "/exams/:path*",
    "/timetable/:path*",
    "/staff/:path*",
    "/fees/:path*",
    "/finance/:path*",
    "/applications/:path*",
    "/inquiries/:path*",
    "/notices/:path*",
    "/notifications/:path*",
    "/bulk/:path*",
    "/audit/:path*",
    "/homework/:path*",
    "/library/:path*",
    "/transport/:path*",
    "/settings/:path*",
    "/parent/:path*",
    "/print/:path*",
  ],
};
