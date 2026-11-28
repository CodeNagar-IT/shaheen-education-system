import type { Metadata } from "next";
import { requirePermission } from "@/lib/session-guard";
import { getAllSettings } from "@/lib/settings";
import { flashResult } from "@/lib/flash";
import { updateSchoolSettings } from "@/app/actions/settings";
import { PageHeader, SectionCard } from "@/components/dashboard/page-header";
import { SubmitButton } from "@/components/dashboard/submit-button";
import { Save } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "School Settings & Policies | SES Portal" };

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500";
const labelClass =
  "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500";

export default async function SettingsPage() {
  await requirePermission("settings.write");
  const settings = await getAllSettings();

  async function saveAction(formData: FormData) {
    "use server";
    const result = await updateSchoolSettings(formData);
    flashResult("/settings", result, "School settings saved.");
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        eyebrow="System Configuration"
        title="School Settings & Fee Policies"
        description="Configure academic session defaults, late-fee policy, challan bank details, and automated notification triggers."
      />

      <form action={saveAction} className="space-y-6">
        <SectionCard title="Academic & Fee Policy">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Academic Year</label>
              <input
                name="school.academicYear"
                defaultValue={settings["school.academicYear"]}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Challan Prefix</label>
              <input
                name="fee.challanPrefix"
                defaultValue={settings["fee.challanPrefix"]}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Late Fee Per Overdue Month (PKR)</label>
              <input
                name="fee.lateFeePerMonth"
                type="number"
                min={0}
                defaultValue={settings["fee.lateFeePerMonth"]}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Grace Period (Days)</label>
              <input
                name="fee.graceDays"
                type="number"
                min={0}
                defaultValue={settings["fee.graceDays"]}
                required
                className={inputClass}
              />
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Challan Bank & 1Link Details">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Bank Name</label>
              <input name="school.bankName" defaultValue={settings["school.bankName"]} required className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Account Number</label>
              <input name="school.bankAccount" defaultValue={settings["school.bankAccount"]} required className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Account Title</label>
              <input name="school.bankTitle" defaultValue={settings["school.bankTitle"]} required className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>1Link / 1Bill Prefix</label>
              <input name="school.oneLink" defaultValue={settings["school.oneLink"]} required className={inputClass} />
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Notices & Automated Alerts">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Default Notice Audience</label>
              <select name="notice.defaultAudience" defaultValue={settings["notice.defaultAudience"]} className={inputClass}>
                <option value="ALL">Everyone</option>
                <option value="CLASS">Specific Class</option>
                <option value="ROLE">Specific Role</option>
                <option value="STAFF">All Staff</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Auto-Queue Absence Alerts</label>
              <select
                name="notifications.absenceEnabled"
                defaultValue={settings["notifications.absenceEnabled"]}
                className={inputClass}
              >
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Fee Due Reminder Queueing</label>
              <select
                name="notifications.feeReminderEnabled"
                defaultValue={settings["notifications.feeReminderEnabled"]}
                className={inputClass}
              >
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </select>
            </div>
          </div>
        </SectionCard>

        <div className="flex justify-end">
          <SubmitButton pendingLabel="Saving settings…">
            <Save className="h-4 w-4" /> Save All Settings
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}
