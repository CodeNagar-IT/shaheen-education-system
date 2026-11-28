"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/session-guard";

/**
 * Transport (fleet + route assignment) actions.
 *
 * A route stores its stops as a JSON array string, so everything that reads the
 * column goes through a tolerant parser: malformed JSON degrades to a
 * comma/newline split instead of throwing.
 */

const MAX_STOPS = 40;
const MAX_STOP_LENGTH = 80;

type ActionResult = { ok: boolean; error?: string };

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function readPositiveInt(formData: FormData, key: string): number | null {
  const raw = readText(formData, key);
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function readNonNegativeInt(formData: FormData, key: string): number | null {
  const raw = readText(formData, key);
  if (raw === "") return 0;
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

/** Comma or newline separated stop names → de-duplicated, trimmed array. */
function parseStopsInput(raw: string): string[] {
  const stops: string[] = [];
  const seen = new Set<string>();

  for (const part of raw.split(/[\n,]/)) {
    const stop = part.trim().slice(0, MAX_STOP_LENGTH);
    if (!stop) continue;
    const key = stop.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    stops.push(stop);
    if (stops.length >= MAX_STOPS) break;
  }

  return stops;
}

function isUsablePhone(phone: string): boolean {
  return phone.replace(/\D/g, "").length >= 7;
}

function withinBranch(
  user: { role: string; branchId: string | null },
  branchId: string | null
): boolean {
  if (user.role === "SUPER_ADMIN") return true;
  return Boolean(user.branchId) && branchId === user.branchId;
}

export async function createRoute(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("transport.write");

  const name = readText(formData, "name");
  const driverName = readText(formData, "driverName");
  const driverPhone = readText(formData, "driverPhone");
  const vehicleNo = readText(formData, "vehicleNo");
  const stops = parseStopsInput(readText(formData, "stops"));
  const capacity = readPositiveInt(formData, "capacity");
  const branchId = readText(formData, "branchId") || user.branchId || "";

  if (!name) return { ok: false, error: "Enter a route name." };
  if (!driverName) return { ok: false, error: "Enter the driver's name." };
  if (!isUsablePhone(driverPhone)) {
    return { ok: false, error: "Enter a valid driver phone number." };
  }
  if (!vehicleNo) return { ok: false, error: "Enter the vehicle registration number." };
  if (capacity === null) return { ok: false, error: "Capacity must be a whole number of at least 1." };
  if (stops.length === 0) return { ok: false, error: "Add at least one stop, one per line." };
  if (!branchId) return { ok: false, error: "Select the campus this route serves." };
  if (!withinBranch(user, branchId)) {
    return { ok: false, error: "You can only create routes for your own campus." };
  }

  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true },
  });
  if (!branch) return { ok: false, error: "That campus could not be found." };

  const duplicate = await prisma.transportRoute.findFirst({
    where: { branchId, name },
    select: { id: true },
  });
  if (duplicate) {
    return { ok: false, error: "A route with this name already exists for this campus." };
  }

  const route = await prisma.transportRoute.create({
    data: {
      name,
      driverName,
      driverPhone,
      vehicleNo,
      capacity,
      stops: JSON.stringify(stops),
      branchId,
    },
  });

  await recordAudit({
    action: "transport.route.create",
    entity: "TransportRoute",
    entityId: route.id,
    summary: `Created ${name} (${vehicleNo}) with ${stops.length} stops and ${capacity} seats`,
    after: route,
  });

  revalidatePath("/transport");
  return { ok: true };
}

export async function updateRoute(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("transport.write");

  const id = readText(formData, "id");
  if (!id) return { ok: false, error: "Missing the route reference." };

  const route = await prisma.transportRoute.findUnique({
    where: { id },
    include: { _count: { select: { assignments: true } } },
  });
  if (!route) return { ok: false, error: "That route could not be found." };
  if (!withinBranch(user, route.branchId)) {
    return { ok: false, error: "This route belongs to another campus." };
  }

  const name = formData.has("name") ? readText(formData, "name") : route.name;
  const driverName = formData.has("driverName")
    ? readText(formData, "driverName")
    : route.driverName;
  const driverPhone = formData.has("driverPhone")
    ? readText(formData, "driverPhone")
    : route.driverPhone;
  const vehicleNo = formData.has("vehicleNo") ? readText(formData, "vehicleNo") : route.vehicleNo;
  const stops = formData.has("stops")
    ? parseStopsInput(readText(formData, "stops"))
    : ([] as string[]);
  const capacity = formData.has("capacity")
    ? readPositiveInt(formData, "capacity")
    : route.capacity;

  if (!name) return { ok: false, error: "Enter a route name." };
  if (!driverName) return { ok: false, error: "Enter the driver's name." };
  if (!isUsablePhone(driverPhone)) {
    return { ok: false, error: "Enter a valid driver phone number." };
  }
  if (!vehicleNo) return { ok: false, error: "Enter the vehicle registration number." };
  if (capacity === null) return { ok: false, error: "Capacity must be a whole number of at least 1." };
  if (formData.has("stops") && stops.length === 0) {
    return { ok: false, error: "Add at least one stop, one per line." };
  }
  if (capacity < route._count.assignments) {
    return {
      ok: false,
      error: `This route already has ${route._count.assignments} student(s) assigned; capacity cannot be lower.`,
    };
  }

  if (name !== route.name) {
    const duplicate = await prisma.transportRoute.findFirst({
      where: { branchId: route.branchId, name, NOT: { id: route.id } },
      select: { id: true },
    });
    if (duplicate) {
      return { ok: false, error: "Another route already uses this name on this campus." };
    }
  }

  const updated = await prisma.transportRoute.update({
    where: { id: route.id },
    data: {
      name,
      driverName,
      driverPhone,
      vehicleNo,
      capacity,
      ...(formData.has("stops") ? { stops: JSON.stringify(stops) } : {}),
    },
  });

  await recordAudit({
    action: "transport.route.update",
    entity: "TransportRoute",
    entityId: route.id,
    summary: `Updated ${updated.name} (${updated.vehicleNo})`,
    before: {
      name: route.name,
      driverName: route.driverName,
      driverPhone: route.driverPhone,
      vehicleNo: route.vehicleNo,
      capacity: route.capacity,
      stops: route.stops,
    },
    after: {
      name: updated.name,
      driverName: updated.driverName,
      driverPhone: updated.driverPhone,
      vehicleNo: updated.vehicleNo,
      capacity: updated.capacity,
      stops: updated.stops,
    },
  });

  revalidatePath("/transport");
  return { ok: true };
}

export async function assignStudent(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("transport.write");

  const studentId = readText(formData, "studentId");
  const routeId = readText(formData, "routeId");
  const pickupStop = readText(formData, "pickupStop");
  const dropStop = readText(formData, "dropStop");
  const monthlyFee = readNonNegativeInt(formData, "monthlyFee");

  if (!studentId) return { ok: false, error: "Choose a student to assign." };
  if (!routeId) return { ok: false, error: "Choose a route." };
  if (!pickupStop) return { ok: false, error: "Choose the pickup stop." };
  if (!dropStop) return { ok: false, error: "Choose the drop-off stop." };
  if (monthlyFee === null) {
    return { ok: false, error: "Monthly fee must be a whole number of 0 or more." };
  }

  const route = await prisma.transportRoute.findUnique({
    where: { id: routeId },
    select: { id: true, name: true, capacity: true, branchId: true },
  });
  if (!route) return { ok: false, error: "That route could not be found." };
  if (!withinBranch(user, route.branchId)) {
    return { ok: false, error: "This route belongs to another campus." };
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      branchId: true,
      status: true,
      transport: { select: { id: true, routeId: true } },
    },
  });
  if (!student) return { ok: false, error: "That student could not be found." };
  if (student.status !== "ACTIVE") {
    return { ok: false, error: "Only active students can be assigned to a route." };
  }
  if (student.branchId !== route.branchId) {
    return { ok: false, error: "The student and the route must belong to the same campus." };
  }

  const seated = await prisma.transportAssignment.count({
    where: {
      routeId: route.id,
      active: true,
      ...(student.transport ? { id: { not: student.transport.id } } : {}),
    },
  });
  if (seated >= route.capacity) {
    return {
      ok: false,
      error: `${route.name} is full (${route.capacity} seats). Free a seat before adding another student.`,
    };
  }

  const assignment = await prisma.transportAssignment.upsert({
    where: { studentId: student.id },
    create: {
      studentId: student.id,
      routeId: route.id,
      pickupStop,
      dropStop,
      monthlyFee,
      active: true,
    },
    update: { routeId: route.id, pickupStop, dropStop, monthlyFee, active: true },
  });

  await recordAudit({
    action: "transport.assign",
    entity: "TransportAssignment",
    entityId: assignment.id,
    summary: `Assigned ${student.firstName} ${student.lastName} to ${route.name} (${pickupStop} → ${dropStop})`,
    before: student.transport ?? null,
    after: assignment,
  });

  revalidatePath("/transport");
  return { ok: true };
}

export async function unassignStudent(formData: FormData): Promise<ActionResult> {
  const user = await requirePermission("transport.write");

  const assignmentId = readText(formData, "assignmentId");
  const studentId = readText(formData, "studentId");
  if (!assignmentId && !studentId) {
    return { ok: false, error: "Missing the assignment reference." };
  }

  const assignment = await prisma.transportAssignment.findFirst({
    where: assignmentId ? { id: assignmentId } : { studentId },
    select: {
      id: true,
      studentId: true,
      monthlyFee: true,
      pickupStop: true,
      dropStop: true,
      route: { select: { name: true, branchId: true } },
      student: { select: { firstName: true, lastName: true, branchId: true } },
    },
  });
  if (!assignment) return { ok: false, error: "That student is not assigned to a route." };
  if (!withinBranch(user, assignment.route.branchId)) {
    return { ok: false, error: "This assignment belongs to another campus." };
  }

  await prisma.transportAssignment.delete({ where: { id: assignment.id } });

  await recordAudit({
    action: "transport.unassign",
    entity: "TransportAssignment",
    entityId: assignment.id,
    summary: `Removed ${assignment.student.firstName} ${assignment.student.lastName} from ${assignment.route.name}`,
    before: {
      studentId: assignment.studentId,
      routeName: assignment.route.name,
      pickupStop: assignment.pickupStop,
      dropStop: assignment.dropStop,
      monthlyFee: assignment.monthlyFee,
    },
  });

  revalidatePath("/transport");
  return { ok: true };
}
