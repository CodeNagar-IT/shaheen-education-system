/**
 * Role-based access control.
 *
 * This module is intentionally free of Node/Prisma imports so it can be used from
 * middleware (edge runtime), server components, server actions and route handlers.
 */

export const ROLES = [
  "SUPER_ADMIN",
  "PRINCIPAL",
  "BRANCH_ADMIN",
  "ACCOUNTANT",
  "TEACHER",
  "PARENT",
  "STUDENT",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  PRINCIPAL: "Principal",
  BRANCH_ADMIN: "Branch Admin",
  ACCOUNTANT: "Accountant",
  TEACHER: "Teacher",
  PARENT: "Parent / Guardian",
  STUDENT: "Student",
};

export const PERMISSIONS = [
  "dashboard.read",
  "students.read",
  "students.write",
  "guardians.read",
  "guardians.write",
  "attendance.read",
  "attendance.write",
  "results.read",
  "results.write",
  "exams.write",
  "timetable.read",
  "timetable.write",
  "classes.write",
  "staff.read",
  "staff.write",
  "staff.attendance",
  "staff.leave",
  "staff.payroll",
  "fees.read",
  "fees.write",
  "fees.collect",
  "fees.reports",
  "admissions.read",
  "admissions.write",
  "inquiries.read",
  "inquiries.write",
  "notices.read",
  "notices.write",
  "notifications.read",
  "notifications.write",
  "bulk.read",
  "bulk.write",
  "audit.read",
  "settings.write",
  "homework.read",
  "homework.write",
  "library.read",
  "library.write",
  "transport.read",
  "transport.write",
  "portal.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ADMIN: Permission[] = [
  "dashboard.read",
  "students.read",
  "students.write",
  "guardians.read",
  "guardians.write",
  "attendance.read",
  "attendance.write",
  "results.read",
  "results.write",
  "exams.write",
  "timetable.read",
  "timetable.write",
  "classes.write",
  "staff.read",
  "staff.write",
  "staff.attendance",
  "staff.leave",
  "staff.payroll",
  "fees.read",
  "fees.write",
  "fees.collect",
  "fees.reports",
  "admissions.read",
  "admissions.write",
  "inquiries.read",
  "inquiries.write",
  "notices.read",
  "notices.write",
  "notifications.read",
  "notifications.write",
  "bulk.read",
  "bulk.write",
  "audit.read",
  "homework.read",
  "homework.write",
  "library.read",
  "library.write",
  "transport.read",
  "transport.write",
];

const MATRIX: Record<Role, Permission[]> = {
  SUPER_ADMIN: [...ADMIN, "settings.write"],
  PRINCIPAL: [...ADMIN, "settings.write"],
  BRANCH_ADMIN: ADMIN,
  ACCOUNTANT: [
    "dashboard.read",
    "students.read",
    "attendance.read",
    "results.read",
    "fees.read",
    "fees.write",
    "fees.collect",
    "fees.reports",
    "staff.read",
    "staff.payroll",
    "notices.read",
    "notifications.read",
    "notifications.write",
    "bulk.read",
    "bulk.write",
  ],
  TEACHER: [
    "dashboard.read",
    "students.read",
    "guardians.read",
    "attendance.read",
    "attendance.write",
    "results.read",
    "results.write",
    "exams.write",
    "timetable.read",
    "homework.read",
    "homework.write",
    "library.read",
    "notices.read",
    "bulk.read",
    "staff.read",
    "notifications.read",
  ],
  PARENT: [
    "portal.read",
    "attendance.read",
    "results.read",
    "fees.read",
    "notices.read",
    "homework.read",
    "timetable.read",
    "library.read",
    "transport.read",
  ],
  STUDENT: [
    "portal.read",
    "attendance.read",
    "results.read",
    "fees.read",
    "notices.read",
    "homework.read",
    "timetable.read",
    "library.read",
    "transport.read",
  ],
};

export function can(role: string | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  const permissions = MATRIX[role as Role];
  if (!permissions) return false;
  return permissions.includes(permission);
}

export function permissionsFor(role: string | null | undefined): Permission[] {
  if (!role) return [];
  return MATRIX[role as Role] ?? [];
}

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "SUPER_ADMIN" || role === "PRINCIPAL" || role === "BRANCH_ADMIN";
}

export function isStaffRole(role: string | null | undefined): boolean {
  return (
    role === "SUPER_ADMIN" ||
    role === "PRINCIPAL" ||
    role === "BRANCH_ADMIN" ||
    role === "ACCOUNTANT" ||
    role === "TEACHER"
  );
}

export function isPortalRole(role: string | null | undefined): boolean {
  return role === "PARENT" || role === "STUDENT";
}

/** Where a role lands after signing in. */
export function landingFor(role: string | null | undefined): string {
  switch (role) {
    case "PARENT":
    case "STUDENT":
      return "/parent";
    case "ACCOUNTANT":
      return "/fees";
    case "TEACHER":
      return "/attendance";
    default:
      return "/admin";
  }
}

/**
 * Route → permission map used by middleware and by the dashboard layout.
 * Longest matching prefix wins.
 */
export const ROUTE_PERMISSIONS: { prefix: string; permission: Permission }[] = [
  { prefix: "/admin", permission: "dashboard.read" },
  { prefix: "/students", permission: "students.read" },
  { prefix: "/guardians", permission: "guardians.read" },
  { prefix: "/attendance", permission: "attendance.read" },
  { prefix: "/results", permission: "results.read" },
  { prefix: "/exams", permission: "results.read" },
  { prefix: "/timetable", permission: "timetable.read" },
  { prefix: "/staff", permission: "staff.read" },
  { prefix: "/fees", permission: "fees.read" },
  { prefix: "/finance", permission: "fees.reports" },
  { prefix: "/applications", permission: "admissions.read" },
  { prefix: "/inquiries", permission: "inquiries.read" },
  { prefix: "/notices", permission: "notices.read" },
  { prefix: "/notifications", permission: "notifications.read" },
  { prefix: "/bulk", permission: "bulk.read" },
  { prefix: "/audit", permission: "audit.read" },
  { prefix: "/homework", permission: "homework.read" },
  { prefix: "/library", permission: "library.read" },
  { prefix: "/transport", permission: "transport.read" },
  { prefix: "/settings", permission: "settings.write" },
  { prefix: "/print/challans", permission: "fees.read" },
  { prefix: "/print/report-cards", permission: "results.read" },
  { prefix: "/print", permission: "bulk.read" },
  { prefix: "/parent", permission: "portal.read" },
];

export function permissionForPath(pathname: string): Permission | null {
  let match: { prefix: string; permission: Permission } | null = null;
  for (const entry of ROUTE_PERMISSIONS) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      if (!match || entry.prefix.length > match.prefix.length) match = entry;
    }
  }
  return match?.permission ?? null;
}
