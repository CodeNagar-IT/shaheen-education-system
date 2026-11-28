import { cache } from "react";
import { prisma } from "@/lib/db";

export const SETTING_DEFAULTS: Record<string, string> = {
  "school.academicYear": "2026-27",
  "fee.lateFeePerMonth": "500",
  "fee.graceDays": "5",
  "fee.challanPrefix": "CH",
  "school.bankName": "Askari Bank / Bank Alfalah",
  "school.bankAccount": "0184-1005928491",
  "school.bankTitle": "Shaheen Education System Muzaffarabad",
  "school.oneLink": "100928",
  "notice.defaultAudience": "ALL",
  "notifications.absenceEnabled": "true",
  "notifications.feeReminderEnabled": "true",
};

/** All settings, memoised per request. */
export const getAllSettings = cache(async (): Promise<Record<string, string>> => {
  try {
    const rows = await prisma.setting.findMany();
    const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    return { ...SETTING_DEFAULTS, ...stored };
  } catch (error) {
    console.warn("[settings] falling back to defaults:", error);
    return { ...SETTING_DEFAULTS };
  }
});

export async function getSetting(key: string): Promise<string> {
  const all = await getAllSettings();
  return all[key] ?? "";
}

export async function setSetting(key: string, value: string) {
  return prisma.setting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

export type FeePolicy = {
  lateFeePerMonth: number;
  graceDays: number;
  academicYear: string;
  challanPrefix: string;
};

export async function getFeePolicy(): Promise<FeePolicy> {
  const all = await getAllSettings();
  const lateFee = Number(
    process.env.FEE_LATE_FEE_PER_MONTH ?? all["fee.lateFeePerMonth"] ?? 500
  );
  const graceDays = Number(process.env.FEE_GRACE_DAYS ?? all["fee.graceDays"] ?? 5);
  return {
    lateFeePerMonth: Number.isFinite(lateFee) && lateFee >= 0 ? lateFee : 500,
    graceDays: Number.isFinite(graceDays) && graceDays >= 0 ? graceDays : 5,
    academicYear:
      all["school.academicYear"] ??
      process.env.NEXT_PUBLIC_SCHOOL_ACADEMIC_YEAR ??
      "2026-27",
    challanPrefix: all["fee.challanPrefix"] ?? "CH",
  };
}

export async function getBankDetails() {
  const all = await getAllSettings();
  return {
    bankName: all["school.bankName"],
    account: all["school.bankAccount"],
    title: all["school.bankTitle"],
    oneLink: all["school.oneLink"],
  };
}
