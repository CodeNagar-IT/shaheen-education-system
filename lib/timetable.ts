import { prisma } from "@/lib/db";

export const DAYS = [
  { value: 1, label: "Monday", short: "Mon" },
  { value: 2, label: "Tuesday", short: "Tue" },
  { value: 3, label: "Wednesday", short: "Wed" },
  { value: 4, label: "Thursday", short: "Thu" },
  { value: 5, label: "Friday", short: "Fri" },
  { value: 6, label: "Saturday", short: "Sat" },
];

export function dayLabel(value: number) {
  return DAYS.find((day) => day.value === value)?.label ?? `Day ${value}`;
}

export type SlotInput = {
  branchId: string;
  classId: string;
  staffId: string;
  roomId: string;
  periodId: string;
  dayOfWeek: number;
  /** Existing entry being edited — excluded from conflict detection. */
  ignoreEntryId?: string;
};

export type Conflict = {
  type: "SECTION" | "TEACHER" | "ROOM";
  message: string;
  entryId: string;
  detail: string;
};

/**
 * Real-time conflict detection for timetable writes.
 *
 * A slot is valid only if the section, the teacher and the room are all free in
 * that day/period. The database additionally enforces the same rules with three
 * unique constraints, so a race between two concurrent requests cannot corrupt
 * the timetable — this function exists to produce a helpful message before that.
 */
export async function findSlotConflicts(input: SlotInput): Promise<Conflict[]> {
  const [{ classId, staffId, roomId, periodId, dayOfWeek }] = [{ ...input }];
  const branches = [
    { classId },
    { staffId },
    { roomId },
  ];

  const entries = await prisma.timetableEntry.findMany({
    where: {
      dayOfWeek,
      periodId,
      OR: branches,
      ...(input.ignoreEntryId ? { NOT: { id: input.ignoreEntryId } } : {}),
    },
    include: {
      class: { select: { name: true, section: true } },
      staff: { select: { firstName: true, lastName: true } },
      room: { select: { name: true } },
      subject: { select: { name: true } },
      period: { select: { name: true, startTime: true, endTime: true } },
    },
  });

  const conflicts: Conflict[] = [];
  for (const entry of entries) {
    const slot = `${dayLabel(dayOfWeek)} ${entry.period.name} (${entry.period.startTime}–${entry.period.endTime})`;
    const sectionName = `${entry.class.name} ${entry.class.section}`;
    if (entry.classId === classId) {
      conflicts.push({
        type: "SECTION",
        entryId: entry.id,
        message: `Section conflict: ${sectionName} already has ${entry.subject.name} in ${slot}.`,
        detail: `${sectionName} • ${slot}`,
      });
    }
    if (entry.staffId === staffId) {
      conflicts.push({
        type: "TEACHER",
        entryId: entry.id,
        message: `Teacher conflict: ${entry.staff.firstName} ${entry.staff.lastName} is already teaching ${entry.subject.name} to ${sectionName} in ${slot}.`,
        detail: `${entry.staff.firstName} ${entry.staff.lastName} • ${slot}`,
      });
    }
    if (entry.roomId === roomId) {
      conflicts.push({
        type: "ROOM",
        entryId: entry.id,
        message: `Room conflict: ${entry.room.name} is already booked by ${sectionName} in ${slot}.`,
        detail: `${entry.room.name} • ${slot}`,
      });
    }
  }
  return conflicts;
}

export class TimetableConflictError extends Error {
  conflicts: Conflict[];
  constructor(conflicts: Conflict[]) {
    super(conflicts.map((conflict) => conflict.message).join(" "));
    this.name = "TimetableConflictError";
    this.conflicts = conflicts;
  }
}

/** Returns the conflicts for a candidate slot (empty array = safe to save). */
export async function checkSlot(input: SlotInput) {
  return findSlotConflicts(input);
}

/** Loads a full week grid for a class. */
export async function getClassTimetable(classId: string) {
  const [periods, entries] = await Promise.all([
    prisma.period.findMany({
      where: { branchId: (await prisma.schoolClass.findUnique({ where: { id: classId }, select: { branchId: true } }))?.branchId ?? "" },
      orderBy: { order: "asc" },
    }),
    prisma.timetableEntry.findMany({
      where: { classId },
      include: {
        subject: true,
        staff: true,
        room: true,
        period: true,
      },
    }),
  ]);

  const grid = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) {
    grid.set(`${entry.dayOfWeek}|${entry.periodId}`, entry);
  }
  return { periods, entries, grid };
}
