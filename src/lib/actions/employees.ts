"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  availabilitySchema,
  brandAssignmentSchema,
  compOffSchema,
  employeeSchema,
  employeeUpdateSchema,
  leaveRequestSchema,
  processAssignmentSchema,
  weeklyOffSchema,
} from "@/lib/validators";
import { actionErrorFromAuth, requirePermission, type Actor } from "@/lib/access";

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string };

function d(date: string) {
  return new Date(`${date}T00:00:00.000Z`);
}

function revalidateEmployee(id?: string) {
  revalidatePath("/employees");
  if (id) revalidatePath(`/employees/${id}`);
  revalidatePath("/rosters");
  revalidatePath("/dashboard");
  revalidatePath("/pods");
  revalidatePath("/brands");
}

async function logAudit(data: { action: string; actor?: Actor; entity: string; entityId?: string | null; before?: unknown; after?: unknown }) {
  try {
    const actor = data.actor ?? { id: "system", name: "System", role: "ADMIN" as const };
    const isRealUser = actor.id !== "system" && actor.id !== "local-system";
    await prisma.auditLog.create({
      data: {
        action: data.action,
        actor: actor.id,
        userId: isRealUser ? actor.id : null,
        userRole: actor.role,
        entity: data.entity,
        entityId: data.entityId ?? null,
        before: data.before === undefined ? undefined : ({ ...(typeof data.before === "object" && data.before !== null ? data.before as Record<string, unknown> : { value: data.before }), _actor: { id: actor.id, name: actor.name, role: actor.role } } as Prisma.InputJsonValue),
        after: data.after === undefined ? undefined : ({ ...(typeof data.after === "object" && data.after !== null ? data.after as Record<string, unknown> : { value: data.after }), _actor: { id: actor.id, name: actor.name, role: actor.role } } as Prisma.InputJsonValue),
      },
    });
  } catch {
    // best-effort
  }
}

export async function createEmployee(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const parsed = employeeSchema.safeParse({
    employeeCode: formData.get("employeeCode"),
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    email: formData.get("email"),
    title: formData.get("title") || null,
    status: formData.get("status") || "ACTIVE",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("employees:manage");
    const employee = await prisma.employee.create({ data: parsed.data });
    await logAudit({ action: "EMPLOYEE_CREATED", actor, entity: "Employee", entityId: employee.id, after: { employeeCode: employee.employeeCode, status: employee.status } });
    revalidateEmployee(employee.id);
    return { ok: true, data: { id: employee.id } };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Employee code or email already exists" };
    return { ok: false, error: "Failed to create employee" };
  }
}

export async function updateEmployee(formData: FormData): Promise<ActionResult> {
  const parsed = employeeUpdateSchema.safeParse({
    id: formData.get("id"),
    employeeCode: formData.get("employeeCode"),
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    email: formData.get("email"),
    title: formData.get("title") || null,
    status: formData.get("status") || "ACTIVE",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("employees:manage");
    const { id, ...data } = parsed.data;
    const before = await prisma.employee.findUnique({ where: { id }, select: { status: true, employeeCode: true, email: true } });
    await prisma.employee.update({ where: { id }, data });
    await logAudit({ actor, action: "EMPLOYEE_UPDATED", entity: "Employee", entityId: id, before, after: { status: data.status, employeeCode: data.employeeCode, email: data.email } });
    revalidateEmployee(id);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Employee code or email already exists" };
    return { ok: false, error: "Failed to update employee" };
  }
}

export async function deactivateEmployee(formData: FormData): Promise<ActionResult<{ futureAssignments: number }>> {
  const id = String(formData.get("id") || "");
  if (!id) return { ok: false, error: "Missing employee" };
  try {
    await requirePermission("employees:manage");
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const [employee, futureAssignments] = await Promise.all([
      prisma.employee.findUnique({ where: { id }, select: { id: true, status: true, firstName: true, lastName: true } }),
      prisma.rosterAssignment.count({ where: { employeeId: id, date: { gte: today } } }),
    ]);
    if (!employee) return { ok: false, error: "Employee not found" };
    if (employee.status === "INACTIVE") return { ok: true, data: { futureAssignments } };
    await prisma.employee.update({ where: { id }, data: { status: "INACTIVE" } });
    await logAudit({
      action: "EMPLOYEE_DEACTIVATED",
      entity: "Employee",
      entityId: id,
      before: { status: employee.status },
      after: { status: "INACTIVE", futureAssignments, name: `${employee.firstName} ${employee.lastName}` },
    });
    revalidateEmployee(id);
    return { ok: true, data: { futureAssignments } };
  } catch {
    return { ok: false, error: "Failed to deactivate employee" };
  }
}

export async function bulkDeactivateEmployees(input: { employeeIds: string[] }): Promise<ActionResult<{ deactivated: number; futureAssignments: number; failures: string[] }>> {
  const ids = Array.from(new Set(input.employeeIds.filter(Boolean)));
  if (ids.length === 0) return { ok: false, error: "No employees selected" };
  try {
    await requirePermission("employees:manage");
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const employees = await prisma.employee.findMany({ where: { id: { in: ids } }, select: { id: true, status: true, firstName: true, lastName: true } });
    const failures: string[] = [];
    let deactivated = 0;
    let futureAssignments = 0;
    for (const emp of employees) {
      if (emp.status === "INACTIVE") continue;
      const fa = await prisma.rosterAssignment.count({ where: { employeeId: emp.id, date: { gte: today } } });
      futureAssignments += fa;
      await prisma.employee.update({ where: { id: emp.id }, data: { status: "INACTIVE" } });
      await logAudit({
        action: "EMPLOYEE_DEACTIVATED",
        entity: "Employee",
        entityId: emp.id,
        before: { status: emp.status },
        after: { status: "INACTIVE", futureAssignments: fa, bulk: true, name: `${emp.firstName} ${emp.lastName}` },
      });
      deactivated++;
    }
    const missing = ids.filter((id) => !employees.some((e) => e.id === id));
    for (const id of missing) failures.push(`Employee not found: ${id}`);
    revalidateEmployee();
    return { ok: true, data: { deactivated, futureAssignments, failures } };
  } catch {
    return { ok: false, error: "Failed to deactivate selected employees" };
  }
}

export async function bulkAssignPod(input: { employeeIds: string[]; podId: string; mode: "ADD" | "REPLACE" }): Promise<ActionResult<{ assigned: number; failures: string[] }>> {
  const ids = Array.from(new Set(input.employeeIds.filter(Boolean)));
  if (ids.length === 0) return { ok: false, error: "No employees selected" };
  if (!input.podId) return { ok: false, error: "Pod is required" };
  if (input.mode !== "ADD" && input.mode !== "REPLACE") return { ok: false, error: "Invalid mode" };
  try {
    await requirePermission("employees:manage");
    const [pod, employees] = await Promise.all([
      prisma.pod.findUnique({ where: { id: input.podId }, select: { id: true, name: true, isActive: true } }),
      prisma.employee.findMany({ where: { id: { in: ids } }, select: { id: true } }),
    ]);
    if (!pod) return { ok: false, error: "Pod not found" };
    if (!pod.isActive) return { ok: false, error: "Cannot assign to an inactive pod" };
    const validIds = employees.map((e) => e.id);
    const failures = ids.filter((id) => !validIds.includes(id)).map((id) => `Employee not found: ${id}`);

    // Single-primary-pod enforcement: employees can have only one active pod membership.
    await prisma.employeePod.updateMany({
      where: { employeeId: { in: validIds }, isActive: true, podId: { not: input.podId } },
      data: { isActive: false },
    });

    let assigned = 0;
    for (const employeeId of validIds) {
      await prisma.employeePod.upsert({
        where: { employeeId_podId: { employeeId, podId: input.podId } },
        update: { isActive: true },
        create: { employeeId, podId: input.podId, isActive: true },
      });
      assigned++;
    }
    await logAudit({
      action: "BULK_POD_ASSIGNMENT",
      entity: "Pod",
      entityId: input.podId,
      after: { podName: pod.name, mode: input.mode, employeeCount: assigned, employeeIds: validIds, singlePrimaryEnforced: true },
    });
    revalidateEmployee();
    revalidatePath(`/pods`);
    revalidatePath(`/pods/${input.podId}`);
    return { ok: true, data: { assigned, failures } };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to assign pod" };
  }
}

export async function bulkAssignBrand(input: { employeeIds: string[]; brandId: string; mode: "ADD" | "REPLACE" }): Promise<ActionResult<{ assigned: number; failures: string[] }>> {
  const ids = Array.from(new Set(input.employeeIds.filter(Boolean)));
  if (ids.length === 0) return { ok: false, error: "No employees selected" };
  if (!input.brandId) return { ok: false, error: "Brand is required" };
  if (input.mode !== "ADD" && input.mode !== "REPLACE") return { ok: false, error: "Invalid mode" };
  try {
    await requirePermission("employees:manage");
    const [brand, employees] = await Promise.all([
      prisma.brand.findUnique({ where: { id: input.brandId }, select: { id: true, name: true, isActive: true } }),
      prisma.employee.findMany({ where: { id: { in: ids } }, select: { id: true } }),
    ]);
    if (!brand) return { ok: false, error: "Brand not found" };
    if (!brand.isActive) return { ok: false, error: "Cannot assign to an inactive brand" };
    const validIds = employees.map((e) => e.id);
    const failures = ids.filter((id) => !validIds.includes(id)).map((id) => `Employee not found: ${id}`);

    if (input.mode === "REPLACE") {
      await prisma.employeeBrandAssignment.updateMany({ where: { employeeId: { in: validIds } }, data: { status: "INACTIVE" } });
    }
    let assigned = 0;
    for (const employeeId of validIds) {
      await prisma.employeeBrandAssignment.upsert({
        where: { employeeId_brandId: { employeeId, brandId: input.brandId } },
        update: { status: "ACTIVE" },
        create: { employeeId, brandId: input.brandId, status: "ACTIVE" },
      });
      assigned++;
    }
    await logAudit({
      action: "BULK_BRAND_ASSIGNMENT",
      entity: "Brand",
      entityId: input.brandId,
      after: { brandName: brand.name, mode: input.mode, employeeCount: assigned, employeeIds: validIds },
    });
    revalidateEmployee();
    revalidatePath(`/brands/${input.brandId}`);
    return { ok: true, data: { assigned, failures } };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to assign brand" };
  }
}

export async function bulkAssignProcess(input: { employeeIds: string[]; processId: string; mode: "ADD" | "REPLACE" }): Promise<ActionResult<{ assigned: number; failures: string[] }>> {
  const ids = Array.from(new Set(input.employeeIds.filter(Boolean)));
  if (ids.length === 0) return { ok: false, error: "No employees selected" };
  if (!input.processId) return { ok: false, error: "Process is required" };
  if (input.mode !== "ADD" && input.mode !== "REPLACE") return { ok: false, error: "Invalid mode" };
  try {
    await requirePermission("employees:manage");
    const [process, employees] = await Promise.all([
      prisma.process.findUnique({ where: { id: input.processId }, select: { id: true, name: true, brandId: true, isActive: true, brand: { select: { name: true } } } }),
      prisma.employee.findMany({ where: { id: { in: ids } }, select: { id: true } }),
    ]);
    if (!process) return { ok: false, error: "Process not found" };
    if (!process.isActive) return { ok: false, error: "Cannot assign to an inactive process" };
    const validIds = employees.map((e) => e.id);
    const failures = ids.filter((id) => !validIds.includes(id)).map((id) => `Employee not found: ${id}`);

    if (input.mode === "REPLACE") {
      await prisma.employeeProcessAssignment.updateMany({ where: { employeeId: { in: validIds } }, data: { status: "INACTIVE" } });
    }
    let assigned = 0;
    for (const employeeId of validIds) {
      // ensure brand assignment exists for process' brand
      await prisma.employeeBrandAssignment.upsert({
        where: { employeeId_brandId: { employeeId, brandId: process.brandId } },
        update: { status: "ACTIVE" },
        create: { employeeId, brandId: process.brandId, status: "ACTIVE" },
      });
      await prisma.employeeProcessAssignment.upsert({
        where: { employeeId_processId: { employeeId, processId: input.processId } },
        update: { status: "ACTIVE" },
        create: { employeeId, processId: input.processId, status: "ACTIVE", preferenceWeight: 1 },
      });
      assigned++;
    }
    await logAudit({
      action: "BULK_PROCESS_ASSIGNMENT",
      entity: "Process",
      entityId: input.processId,
      after: { processName: process.name, brandName: process.brand.name, mode: input.mode, employeeCount: assigned, employeeIds: validIds },
    });
    revalidateEmployee();
    revalidatePath(`/brands/${process.brandId}`);
    return { ok: true, data: { assigned, failures } };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to assign process" };
  }
}

export async function upsertBrandAssignment(formData: FormData): Promise<ActionResult> {
  const parsed = brandAssignmentSchema.safeParse({
    employeeId: formData.get("employeeId"),
    brandId: formData.get("brandId"),
    status: formData.get("status") || "ACTIVE",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await requirePermission("employees:manage");
    await prisma.employeeBrandAssignment.upsert({
      where: { employeeId_brandId: { employeeId: parsed.data.employeeId, brandId: parsed.data.brandId } },
      update: { status: parsed.data.status },
      create: parsed.data,
    });
    revalidateEmployee(parsed.data.employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to save brand assignment" };
  }
}

export async function removeBrandAssignment(formData: FormData): Promise<ActionResult> {
  const employeeId = String(formData.get("employeeId") || "");
  const brandId = String(formData.get("brandId") || "");
  if (!employeeId || !brandId) return { ok: false, error: "Missing fields" };
  try {
    await requirePermission("employees:manage");
    await prisma.employeeBrandAssignment.delete({ where: { employeeId_brandId: { employeeId, brandId } } });
    revalidateEmployee(employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove brand assignment" };
  }
}

export async function upsertProcessAssignment(formData: FormData): Promise<ActionResult> {
  const parsed = processAssignmentSchema.safeParse({
    employeeId: formData.get("employeeId"),
    processId: formData.get("processId"),
    status: formData.get("status") || "ACTIVE",
    preferenceWeight: formData.get("preferenceWeight") ?? 1,
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await requirePermission("employees:manage");
    await prisma.employeeProcessAssignment.upsert({
      where: { employeeId_processId: { employeeId: parsed.data.employeeId, processId: parsed.data.processId } },
      update: { status: parsed.data.status, preferenceWeight: parsed.data.preferenceWeight },
      create: parsed.data,
    });
    revalidateEmployee(parsed.data.employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to save process assignment" };
  }
}

export async function removeProcessAssignment(formData: FormData): Promise<ActionResult> {
  const employeeId = String(formData.get("employeeId") || "");
  const processId = String(formData.get("processId") || "");
  if (!employeeId || !processId) return { ok: false, error: "Missing fields" };
  try {
    await requirePermission("employees:manage");
    await prisma.employeeProcessAssignment.delete({ where: { employeeId_processId: { employeeId, processId } } });
    revalidateEmployee(employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove process assignment" };
  }
}

export async function addAvailability(formData: FormData): Promise<ActionResult> {
  const parsed = availabilitySchema.safeParse({
    employeeId: formData.get("employeeId"),
    date: formData.get("date") || null,
    dayOfWeek: formData.get("dayOfWeek") || null,
    isAvailable: formData.get("isAvailable") ?? "false",
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await requirePermission("employees:manage");
    await prisma.employeeAvailability.create({
      data: {
        employeeId: parsed.data.employeeId,
        date: parsed.data.date ? d(parsed.data.date) : null,
        dayOfWeek: parsed.data.dayOfWeek ?? null,
        isAvailable: parsed.data.isAvailable,
        notes: parsed.data.notes ?? null,
      },
    });
    revalidateEmployee(parsed.data.employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to add availability" };
  }
}

export async function removeAvailability(formData: FormData): Promise<ActionResult> {
  const id = String(formData.get("id") || "");
  const employeeId = String(formData.get("employeeId") || "");
  if (!id) return { ok: false, error: "Missing availability" };
  try {
    await requirePermission("employees:manage");
    await prisma.employeeAvailability.delete({ where: { id } });
    revalidateEmployee(employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove availability" };
  }
}

export async function addWeeklyOff(formData: FormData): Promise<ActionResult> {
  const parsed = weeklyOffSchema.safeParse({
    employeeId: formData.get("employeeId"),
    dayOfWeek: formData.get("dayOfWeek"),
    isActive: formData.get("isActive") ?? "true",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await requirePermission("employees:manage");
    await prisma.weeklyOff.create({ data: parsed.data });
    revalidateEmployee(parsed.data.employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to add weekly off" };
  }
}

export async function removeWeeklyOff(formData: FormData): Promise<ActionResult> {
  const id = String(formData.get("id") || "");
  const employeeId = String(formData.get("employeeId") || "");
  if (!id) return { ok: false, error: "Missing weekly off" };
  try {
    await requirePermission("employees:manage");
    await prisma.weeklyOff.delete({ where: { id } });
    revalidateEmployee(employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove weekly off" };
  }
}

async function hasOverlappingLeave(employeeId: string, startDate: string, endDate: string, excludeId?: string) {
  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      employeeId,
      status: { in: ["PENDING", "APPROVED"] },
      ...(excludeId ? { id: { not: excludeId } } : {}),
      startDate: { lte: d(endDate) },
      endDate: { gte: d(startDate) },
    },
    select: { id: true },
  });
  return !!overlap;
}

export async function addLeave(formData: FormData): Promise<ActionResult> {
  const parsed = leaveRequestSchema.safeParse({
    employeeId: formData.get("employeeId"),
    type: formData.get("type") || "PLANNED",
    status: formData.get("status") || "APPROVED",
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate"),
    reason: formData.get("reason") || null,
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await requirePermission("employees:manage");
    if (["PENDING", "APPROVED"].includes(parsed.data.status)) {
      const overlap = await hasOverlappingLeave(parsed.data.employeeId, parsed.data.startDate, parsed.data.endDate);
      if (overlap) return { ok: false, error: "Overlapping leave request exists for this employee" };
    }
    await prisma.leaveRequest.create({
      data: {
        ...parsed.data,
        startDate: d(parsed.data.startDate),
        endDate: d(parsed.data.endDate),
      },
    });
    revalidateEmployee(parsed.data.employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to add leave" };
  }
}

export async function removeLeave(formData: FormData): Promise<ActionResult> {
  const id = String(formData.get("id") || "");
  const employeeId = String(formData.get("employeeId") || "");
  if (!id) return { ok: false, error: "Missing leave" };
  try {
    await requirePermission("employees:manage");
    await prisma.leaveRequest.delete({ where: { id } });
    revalidateEmployee(employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove leave" };
  }
}

export async function updateLeaveStatus(formData: FormData): Promise<ActionResult> {
  const id = String(formData.get("id") || "");
  const employeeId = String(formData.get("employeeId") || "");
  const status = String(formData.get("status") || "");
  const allowed = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;
  if (!id || !employeeId) return { ok: false, error: "Missing leave" };
  if (!allowed.includes(status as (typeof allowed)[number])) return { ok: false, error: "Invalid leave status" };
  try {
    const actor = await requirePermission("employees:manage");
    const existing = await prisma.leaveRequest.findUnique({ where: { id } });
    if (!existing || existing.employeeId !== employeeId) return { ok: false, error: "Leave not found" };
    if (["PENDING", "APPROVED"].includes(status)) {
      const overlap = await hasOverlappingLeave(employeeId, existing.startDate.toISOString().slice(0,10), existing.endDate.toISOString().slice(0,10), id);
      if (overlap) return { ok: false, error: "Overlapping leave request exists for this employee" };
    }
    await prisma.leaveRequest.update({ where: { id }, data: { status: status as "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" } });
    await logAudit({ actor, action: "LEAVE_STATUS_UPDATED", entity: "LeaveRequest", entityId: id, before: { status: existing.status }, after: { status } });
    revalidateEmployee(employeeId);
    revalidatePath("/rosters");
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to update leave status" };
  }
}

export async function addCompOff(formData: FormData): Promise<ActionResult> {
  const parsed = compOffSchema.safeParse({
    employeeId: formData.get("employeeId"),
    date: formData.get("date"),
    status: formData.get("status") || "AVAILABLE",
    reason: formData.get("reason") || null,
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await requirePermission("employees:manage");
    await prisma.compOff.create({
      data: { ...parsed.data, date: d(parsed.data.date) },
    });
    revalidateEmployee(parsed.data.employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Comp-off already exists for this date" };
    return { ok: false, error: "Failed to add comp-off" };
  }
}

export async function removeCompOff(formData: FormData): Promise<ActionResult> {
  const id = String(formData.get("id") || "");
  const employeeId = String(formData.get("employeeId") || "");
  if (!id) return { ok: false, error: "Missing comp-off" };
  try {
    await requirePermission("employees:manage");
    await prisma.compOff.delete({ where: { id } });
    revalidateEmployee(employeeId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove comp-off" };
  }
}
