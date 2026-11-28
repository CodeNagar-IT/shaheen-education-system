"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/session-guard";
import { getAllSettings, setSetting, SETTING_DEFAULTS } from "@/lib/settings";
import { recordAudit } from "@/lib/audit";

const ALLOWED_KEYS = Object.keys(SETTING_DEFAULTS);

export async function updateSchoolSettings(formData: FormData) {
  await requirePermission("settings.write");

  const before = await getAllSettings();
  const updates: Record<string, string> = {};

  for (const key of ALLOWED_KEYS) {
    if (!formData.has(key)) continue;
    const raw = formData.get(key);
    let value = typeof raw === "string" ? raw.trim() : "";
    if (key === "notifications.absenceEnabled" || key === "notifications.feeReminderEnabled") {
      value = value === "true" || value === "on" ? "true" : "false";
    }
    if (key === "fee.lateFeePerMonth" || key === "fee.graceDays") {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) {
        return { ok: false, error: `${key} must be a non-negative number.` };
      }
      value = String(Math.round(n));
    }
    if (value !== before[key]) {
      updates[key] = value;
      await setSetting(key, value);
    }
  }

  if (Object.keys(updates).length > 0) {
    await recordAudit({
      action: "settings.update",
      entity: "Setting",
      summary: `Updated ${Object.keys(updates).length} school setting(s)`,
      before: Object.fromEntries(Object.keys(updates).map((k) => [k, before[k]])),
      after: updates,
    });
  }

  revalidatePath("/settings");
  revalidatePath("/fees");
  return { ok: true };
}
