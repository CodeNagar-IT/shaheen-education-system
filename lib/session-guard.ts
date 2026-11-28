import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can, isPortalRole, type Permission } from "@/lib/rbac";

export type SessionUser = {
  id: string;
  name?: string | null;
  email?: string | null;
  role: string;
  branchId: string | null;
  branchName: string | null;
  studentId: string | null;
};

/**
 * Any authenticated, active user. Redirects to /login when the session is missing.
 */
export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session?.user?.id) redirect("/login");
  return session.user as SessionUser;
}

export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) redirect("/denied");
  return user;
}

export async function requireAnyPermission(...permissions: Permission[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!permissions.some((permission) => can(user.role, permission))) redirect("/denied");
  return user;
}

export async function requireRoles(...roles: string[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/denied");
  return user;
}

/** Kept for backwards compatibility with existing pages. */
export async function requireStaff(): Promise<SessionUser> {
  const user = await requireUser();
  if (isPortalRole(user.role)) redirect("/denied");
  return user;
}

/** Branch filter fragment for Prisma `where` clauses. */
export function branchScope(user: { role: string; branchId: string | null }) {
  if (user.role === "SUPER_ADMIN") return {};
  if (user.branchId) return { branchId: user.branchId };
  return { branchId: "__none__" };
}

/** Same as branchScope but also usable for models that filter through `student`. */
export function studentBranchScope(user: { role: string; branchId: string | null }) {
  if (user.role === "SUPER_ADMIN") return {};
  if (user.branchId) return { student: { branchId: user.branchId } };
  return { student: { branchId: "__none__" } };
}

/**
 * The students a portal (parent/guardian/student) user is allowed to see.
 * Parents are scoped through explicit guardian links; students only see themselves.
 */
export async function getPortalStudents(user: SessionUser) {
  if (!isPortalRole(user.role)) return [];

  if (user.role === "STUDENT") {
    if (!user.studentId) return [];
    const student = await prisma.student.findUnique({
      where: { id: user.studentId },
      include: { branch: true },
    });
    return student ? [student] : [];
  }

  const links = await prisma.parentStudent.findMany({
    where: { userId: user.id },
    select: { studentId: true },
  });
  const ids = new Set(links.map((link) => link.studentId));
  if (user.studentId) ids.add(user.studentId);
  if (ids.size === 0) return [];

  return prisma.student.findMany({
    where: { id: { in: [...ids] } },
    include: { branch: true },
    orderBy: [{ className: "asc" }, { firstName: "asc" }],
  });
}

/** Portal users must never be able to address a student that is not theirs. */
export async function assertPortalStudentAccess(user: SessionUser, studentId: string) {
  const students = await getPortalStudents(user);
  const allowed = students.some((student) => student.id === studentId);
  if (!allowed) redirect("/denied");
  return allowed;
}
