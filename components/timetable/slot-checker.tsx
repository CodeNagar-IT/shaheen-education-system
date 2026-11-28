"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, TriangleAlert } from "lucide-react";
import { createTimetableEntry } from "@/app/actions/timetable";
import { DAYS } from "@/lib/timetable";

export type SlotCheckerProps = {
  classes: { id: string; name: string; section: string }[];
  periods: { id: string; name: string; startTime: string; endTime: string }[];
  subjects: { id: string; name: string; className: string }[];
  staff: { id: string; name: string; designation: string }[];
  rooms: { id: string; name: string }[];
};

type Conflict = { type: string; message: string; detail: string };

/**
 * Timetable slot editor with live conflict detection.
 *
 * Every change to class / day / period / teacher / room triggers a debounced call
 * to /api/timetable/check so clashes are visible before the user submits. The
 * server action re-validates on save, so the UI check is a convenience, not the
 * security boundary.
 */
export function SlotChecker({ classes, periods, subjects, staff, rooms }: SlotCheckerProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [checking, setChecking] = useState(false);
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [dayOfWeek, setDayOfWeek] = useState("1");
  const [periodId, setPeriodId] = useState(periods[0]?.id ?? "");
  const [staffId, setStaffId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [subjectId, setSubjectId] = useState("");

  const selectedClass = classes.find((item) => item.id === classId);
  const relevantSubjects = useMemo(() => {
    if (!selectedClass) return subjects;
    const filtered = subjects.filter((subject) => subject.className === selectedClass.name);
    return filtered.length > 0 ? filtered : subjects;
  }, [selectedClass, subjects]);

  useEffect(() => {
    if (relevantSubjects.length > 0 && !relevantSubjects.some((s) => s.id === subjectId)) {
      setSubjectId(relevantSubjects[0].id);
    }
  }, [relevantSubjects, subjectId]);

  useEffect(() => {
    setSaved(null);
    if (!classId || !periodId || !dayOfWeek) {
      setConflicts(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setChecking(true);
      try {
        const params = new URLSearchParams({ classId, periodId, dayOfWeek });
        if (staffId) params.set("staffId", staffId);
        if (roomId) params.set("roomId", roomId);
        const response = await fetch(`/api/timetable/check?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) {
          setConflicts(null);
          return;
        }
        const data = (await response.json()) as { conflicts?: Conflict[] };
        setConflicts(data.conflicts ?? []);
      } catch (fetchError) {
        if ((fetchError as Error).name !== "AbortError") setConflicts(null);
      } finally {
        setChecking(false);
      }
    }, 250);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [classId, dayOfWeek, periodId, staffId, roomId]);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setError(null);
    setSaved(null);
    startTransition(async () => {
      const result = await createTimetableEntry(formData);
      if (!result.ok) {
        setError(result.error ?? "Could not save the period.");
        return;
      }
      setSaved("Period scheduled successfully.");
      setConflicts(null);
      router.refresh();
    });
  }

  const blocked = (conflicts?.length ?? 0) > 0;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Class & section">
          <select
            name="classId"
            value={classId}
            onChange={(event) => setClassId(event.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {classes.length === 0 && <option value="">No classes yet</option>}
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} — {item.section}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Day">
          <select
            name="dayOfWeek"
            value={dayOfWeek}
            onChange={(event) => setDayOfWeek(event.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {DAYS.map((day) => (
              <option key={day.value} value={day.value}>
                {day.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Period">
          <select
            name="periodId"
            value={periodId}
            onChange={(event) => setPeriodId(event.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {periods.length === 0 && <option value="">No periods configured</option>}
            {periods.map((period) => (
              <option key={period.id} value={period.id}>
                {period.name} ({period.startTime}–{period.endTime})
              </option>
            ))}
          </select>
        </Field>

        <Field label="Subject">
          <select
            name="subjectId"
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {relevantSubjects.length === 0 && <option value="">No subjects configured</option>}
            {relevantSubjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Teacher">
          <select
            name="staffId"
            value={staffId}
            onChange={(event) => setStaffId(event.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select teacher…</option>
            {staff.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} — {member.designation}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Room">
          <select
            name="roomId"
            value={roomId}
            onChange={(event) => setRoomId(event.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select room…</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div aria-live="polite" className="min-h-[44px]">
        {checking && (
          <p className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking availability…
          </p>
        )}
        {!checking && conflicts && conflicts.length > 0 && (
          <ul className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-3">
            {conflicts.map((conflict) => (
              <li key={`${conflict.type}-${conflict.detail}`} className="flex items-start gap-2 text-xs text-rose-800">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{conflict.message}</span>
              </li>
            ))}
          </ul>
        )}
        {!checking && conflicts && conflicts.length === 0 && staffId && roomId && (
          <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" /> Slot is free — section, teacher and room are all available.
          </p>
        )}
        {error && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
            {error}
          </p>
        )}
        {saved && (
          <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" /> {saved}
          </p>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending || blocked || classes.length === 0 || periods.length === 0}
          className="rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white transition hover:bg-navy/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Scheduling…" : "Schedule period"}
        </button>
        <p className="text-xs text-slate-500">
          Double-booking of a section, teacher or room is blocked automatically.
        </p>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  );
}
