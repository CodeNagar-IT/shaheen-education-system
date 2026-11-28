"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";

const LABELS: Record<string, string> = {
  admin: "Dashboard",
  students: "Students",
  guardians: "Parents & Guardians",
  attendance: "Attendance",
  results: "Exams & Results",
  exams: "Exams",
  timetable: "Timetable",
  staff: "Staff",
  fees: "Fees",
  finance: "Finance",
  collections: "Collections",
  applications: "Applications",
  inquiries: "Inquiries",
  notices: "Notice Board",
  notifications: "Alerts",
  bulk: "Bulk & Exports",
  audit: "Audit Trail",
  homework: "Homework",
  library: "Library",
  transport: "Transport",
  settings: "Settings",
  parent: "My Portal",
  payroll: "Payroll",
  leaves: "Leave Requests",
  new: "New",
  edit: "Edit",
  ledger: "Ledger",
  print: "Print",
  "report-card": "Report Card",
};

function prettify(segment: string) {
  return (
    LABELS[segment] ??
    segment
      .replace(/-/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase())
      .slice(0, 28)
  );
}

export function Breadcrumb() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments.map((segment, index) => ({
    label: prettify(segment),
    href: `/${segments.slice(0, index + 1).join("/")}`,
    last: index === segments.length - 1,
  }));

  return (
    <div className="flex min-w-0 items-center gap-1.5 text-sm text-slate-500">
      <Link href="/admin" className="font-semibold text-navy hover:text-cyan-600">
        SES Portal
      </Link>
      {crumbs.map((crumb) => (
        <span key={crumb.href} className="flex min-w-0 items-center gap-1.5">
          <span className="text-slate-300">/</span>
          {crumb.last ? (
            <span className="truncate font-medium text-slate-700">{crumb.label}</span>
          ) : (
            <Link href={crumb.href} className="truncate hover:text-cyan-600">
              {crumb.label}
            </Link>
          )}
        </span>
      ))}
    </div>
  );
}
