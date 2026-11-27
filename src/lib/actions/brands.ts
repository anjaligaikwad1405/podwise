"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  brandAssignmentSchema,
  brandUpdateSchema,
  coverageRequirementSchema,
  processAssignmentSchema,
  processSchema,
  processUpdateSchema,
  workingRuleSchema,
} from "@/lib/validators";
import { actionErrorFromAuth, requirePermission, type Actor } from "@/lib/access";

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string };

async function logAudit(data: {
  action: string;
  actor?: Actor | string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}) {
  try {
    const actorObj = typeof data.actor === "string"
      ? { id: data.actor, name: data.actor, role: "ADMIN" as const }
      : (data.actor ?? { id: "system", name: "System", role: "ADMIN" as const });
    const isRealUser = actorObj.id !== "system" && actorObj.id !== "local-system";
    await prisma.auditLog.create({
      data: {
        action: data.action,
        actor: actorObj.id,
        userId: isRealUser ? actorObj.id : null,
        userRole: actorObj.role,
        entity: data.entity,
        entityId: data.entityId ?? null,
        before: data.before === undefined ? undefined : ({ ...(typeof data.before === "object" && data.before !== null ? data.before as Record<string, unknown> : { value: data.before }), _actor: { id: actorObj.id, name: actorObj.name, role: actorObj.role } } as Prisma.InputJsonValue),
        after: data.after === undefined ? undefined : ({ ...(typeof data.after === "object" && data.after !== null ? data.after as Record<string, unknown> : { value: data.after }), _actor: { id: actorObj.id, name: actorObj.name, role: actorObj.role } } as Prisma.InputJsonValue),
      },
    });
  } catch {
    // Audit logging should not break core flows.
  }
}

function revalidateBrand(brandId?: string) {
  revalidatePath("/brands");
  revalidatePath("/employees");
  revalidatePath("/rosters");
  revalidatePath("/dashboard");
  if (brandId) revalidatePath(`/brands/${brandId}`);
}

export async function createProcess(formData: FormData): Promise<ActionResult> {
  const parsed = processSchema.safeParse({
    brandId: formData.get("brandId"),
    name: formData.get("name"),
    description: formData.get("description") || null,
    isActive: formData.get("isActive") == null ? true : String(formData.get("isActive")) === "true",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("brands:manage");
    const process = await prisma.process.create({ data: parsed.data });
    await logAudit({ actor, action: "PROCESS_CREATED", entity: "Process", entityId: process.id, after: { brandId: process.brandId, name: process.name, isActive: process.isActive } });
    revalidateBrand(parsed.data.brandId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Process name already exists for this brand" };
    return { ok: false, error: "Failed to create process" };
  }
}

export async function updateProcess(formData: FormData): Promise<ActionResult> {
  const parsed = processUpdateSchema.safeParse({
    id: formData.get("id"),
    brandId: formData.get("brandId"),
    name: formData.get("name"),
    description: formData.get("description") || null,
    isActive: String(formData.get("isActive")) === "true",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("brands:manage");
    const before = await prisma.process.findUnique({ where: { id: parsed.data.id }, select: { id: true, brandId: true, name: true, description: true, isActive: true } });
    if (!before || before.brandId !== parsed.data.brandId) return { ok: false, error: "Process not found" };
    const process = await prisma.process.update({
      where: { id: parsed.data.id },
      data: { name: parsed.data.name, description: parsed.data.description || null, isActive: parsed.data.isActive },
    });
    await logAudit({ actor, action: "PROCESS_UPDATED", entity: "Process", entityId: process.id, before, after: { brandId: process.brandId, name: process.name, description: process.description, isActive: process.isActive } });
    revalidateBrand(process.brandId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Process name already exists for this brand" };
    return { ok: false, error: "Failed to update process" };
  }
}

export async function toggleProcessActive(formData: FormData): Promise<ActionResult> {
  const id = String(formData.get("id") || "");
  const brandId = String(formData.get("brandId") || "");
  const isActive = String(formData.get("isActive")) === "true";
  if (!id || !brandId) return { ok: false, error: "Missing process" };
  try {
    const actor = await requirePermission("brands:manage");
    const before = await prisma.process.findUnique({ where: { id }, select: { id: true, brandId: true, name: true, isActive: true } });
    if (!before || before.brandId !== brandId) return { ok: false, error: "Process not found" };
    await prisma.process.update({ where: { id }, data: { isActive } });
    await logAudit({ actor, action: isActive ? "PROCESS_ACTIVATED" : "PROCESS_DEACTIVATED", entity: "Process", entityId: id, before, after: { ...before, isActive } });
    revalidateBrand(brandId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to update process status" };
  }
}

export async function updateBrand(formData: FormData): Promise<ActionResult> {
  const parsed = brandUpdateSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    slug: formData.get("slug"),
    description: formData.get("description") || null,
    isActive: String(formData.get("isActive")) === "true",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("brands:manage");
    const before = await prisma.brand.findUnique({ where: { id: parsed.data.id }, select: { id: true, name: true, slug: true, description: true, isActive: true } });
    if (!before) return { ok: false, error: "Brand not found" };
    const brand = await prisma.brand.update({
      where: { id: parsed.data.id },
      data: { name: parsed.data.name, slug: parsed.data.slug, description: parsed.data.description || null, isActive: parsed.data.isActive },
    });
    await logAudit({ action: "BRAND_UPDATED", actor, entity: "Brand", entityId: brand.id, before, after: { name: brand.name, slug: brand.slug, description: brand.description, isActive: brand.isActive } });
    revalidateBrand(brand.id);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Brand name or slug already exists" };
    return { ok: false, error: "Failed to update brand" };
  }
}

export async function bulkSetBrandActive(input: { brandIds: string[]; isActive: boolean }): Promise<ActionResult<{ updated: number; failures: string[] }>> {
  const ids = Array.from(new Set(input.brandIds.filter(Boolean)));
  if (ids.length === 0) return { ok: false, error: "No brands selected" };
  try {
    await requirePermission("brands:manage");
    const brands = await prisma.brand.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, isActive: true } });
    const failures = ids.filter((id) => !brands.some((b) => b.id === id)).map((id) => `Brand not found: ${id}`);
    let updated = 0;
    for (const brand of brands) {
      if (brand.isActive === input.isActive) continue;
      await prisma.brand.update({ where: { id: brand.id }, data: { isActive: input.isActive } });
      await logAudit({ action: input.isActive ? "BRAND_ACTIVATED" : "BRAND_DEACTIVATED", entity: "Brand", entityId: brand.id, before: { isActive: brand.isActive }, after: { isActive: input.isActive, name: brand.name, bulk: true } });
      updated++;
    }
    revalidateBrand();
    return { ok: true, data: { updated, failures } };
  } catch {
    return { ok: false, error: "Failed to update brands" };
  }
}

export async function assignEmployeeToBrand(formData: FormData): Promise<ActionResult> {
  const parsed = brandAssignmentSchema.safeParse({
    employeeId: formData.get("employeeId"),
    brandId: formData.get("brandId"),
    status: (formData.get("status") as string) || "ACTIVE",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("brands:manage");
    const before = await prisma.employeeBrandAssignment.findUnique({ where: { employeeId_brandId: { employeeId: parsed.data.employeeId, brandId: parsed.data.brandId } } });
    await prisma.employeeBrandAssignment.upsert({
      where: { employeeId_brandId: { employeeId: parsed.data.employeeId, brandId: parsed.data.brandId } },
      update: { status: parsed.data.status },
      create: parsed.data,
    });
    await logAudit({ actor, action: "BRAND_ASSIGNMENT_UPSERTED", entity: "EmployeeBrandAssignment", entityId: `${parsed.data.employeeId}:${parsed.data.brandId}`, before, after: parsed.data });
    revalidateBrand(parsed.data.brandId);
    revalidatePath(`/employees/${parsed.data.employeeId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to assign employee to brand" };
  }
}

export async function removeEmployeeFromBrand(formData: FormData): Promise<ActionResult> {
  const employeeId = String(formData.get("employeeId") || "");
  const brandId = String(formData.get("brandId") || "");
  if (!employeeId || !brandId) return { ok: false, error: "Missing assignment" };
  try {
    const actor = await requirePermission("brands:manage");
    const before = await prisma.employeeBrandAssignment.findUnique({ where: { employeeId_brandId: { employeeId, brandId } } });
    if (!before) return { ok: false, error: "Assignment not found" };
    await prisma.employeeBrandAssignment.update({
      where: { employeeId_brandId: { employeeId, brandId } },
      data: { status: "INACTIVE", endDate: new Date() },
    });
    await logAudit({ actor, action: "BRAND_ASSIGNMENT_REMOVED", entity: "EmployeeBrandAssignment", entityId: `${employeeId}:${brandId}`, before, after: { ...before, status: "INACTIVE" } });
    revalidateBrand(brandId);
    revalidatePath(`/employees/${employeeId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove brand assignment" };
  }
}

export async function assignEmployeeToProcess(formData: FormData): Promise<ActionResult> {
  const parsed = processAssignmentSchema.safeParse({
    employeeId: formData.get("employeeId"),
    processId: formData.get("processId"),
    status: (formData.get("status") as string) || "ACTIVE",
    preferenceWeight: formData.get("preferenceWeight") ?? 1,
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("brands:manage");
    const process = await prisma.process.findUnique({ where: { id: parsed.data.processId }, select: { id: true, brandId: true, name: true, isActive: true } });
    if (!process) return { ok: false, error: "Process not found" };

    if (parsed.data.status === "ACTIVE") {
      const brandAssignment = await prisma.employeeBrandAssignment.findUnique({
        where: { employeeId_brandId: { employeeId: parsed.data.employeeId, brandId: process.brandId } },
        select: { status: true },
      });
      if (!brandAssignment || brandAssignment.status !== "ACTIVE") {
        return { ok: false, error: "Employee must be actively assigned to the brand before process eligibility can be granted" };
      }
    }

    const before = await prisma.employeeProcessAssignment.findUnique({ where: { employeeId_processId: { employeeId: parsed.data.employeeId, processId: parsed.data.processId } } });
    await prisma.employeeProcessAssignment.upsert({
      where: { employeeId_processId: { employeeId: parsed.data.employeeId, processId: parsed.data.processId } },
      update: { status: parsed.data.status, preferenceWeight: parsed.data.preferenceWeight },
      create: parsed.data,
    });
    await logAudit({ actor, action: "PROCESS_ASSIGNMENT_UPSERTED", entity: "EmployeeProcessAssignment", entityId: `${parsed.data.employeeId}:${parsed.data.processId}`, before, after: { ...parsed.data, brandId: process.brandId } });
    revalidateBrand(process.brandId);
    revalidatePath(`/employees/${parsed.data.employeeId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to assign employee to process" };
  }
}

export async function removeEmployeeFromProcess(formData: FormData): Promise<ActionResult> {
  const employeeId = String(formData.get("employeeId") || "");
  const processId = String(formData.get("processId") || "");
  const brandId = String(formData.get("brandId") || "");
  if (!employeeId || !processId) return { ok: false, error: "Missing assignment" };
  try {
    const actor = await requirePermission("brands:manage");
    const before = await prisma.employeeProcessAssignment.findUnique({ where: { employeeId_processId: { employeeId, processId } }, include: { process: { select: { brandId: true } } } });
    if (!before) return { ok: false, error: "Assignment not found" };
    await prisma.employeeProcessAssignment.update({
      where: { employeeId_processId: { employeeId, processId } },
      data: { status: "INACTIVE", endDate: new Date() },
    });
    await logAudit({ actor, action: "PROCESS_ASSIGNMENT_REMOVED", entity: "EmployeeProcessAssignment", entityId: `${employeeId}:${processId}`, before, after: { ...before, status: "INACTIVE" } });
    revalidateBrand(before.process.brandId ?? brandId);
    revalidatePath(`/employees/${employeeId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove process assignment" };
  }
}

export async function upsertWorkingRule(formData: FormData): Promise<ActionResult> {
  const parsed = workingRuleSchema.safeParse({
    processId: formData.get("processId"),
    dayOfWeek: formData.get("dayOfWeek"),
    isWorkingDay: formData.get("isWorkingDay"),
    startTime: formData.get("startTime"),
    endTime: formData.get("endTime"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("brands:manage");
    const process = await prisma.process.findUnique({ where: { id: parsed.data.processId }, select: { brandId: true } });
    if (!process) return { ok: false, error: "Process not found" };

    const existing = await prisma.workingRule.findFirst({
      where: { processId: parsed.data.processId, dayOfWeek: parsed.data.dayOfWeek, effectiveFrom: null, effectiveTo: null },
    });
    const data = {
      isWorkingDay: parsed.data.isWorkingDay,
      startTime: parsed.data.isWorkingDay ? parsed.data.startTime : null,
      endTime: parsed.data.isWorkingDay ? parsed.data.endTime : null,
    };
    if (existing) {
      await prisma.workingRule.update({ where: { id: existing.id }, data });
      await logAudit({ actor, action: "WORKING_RULE_UPDATED", entity: "WorkingRule", entityId: existing.id, before: existing, after: { ...existing, ...data } });
    } else {
      const created = await prisma.workingRule.create({
        data: { processId: parsed.data.processId, dayOfWeek: parsed.data.dayOfWeek, ...data },
      });
      await logAudit({ actor, action: "WORKING_RULE_CREATED", entity: "WorkingRule", entityId: created.id, after: created });
    }
    revalidateBrand(process.brandId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to save working rule" };
  }
}

export async function upsertCoverageRequirement(formData: FormData): Promise<ActionResult> {
  const parsed = coverageRequirementSchema.safeParse({
    brandId: formData.get("brandId"),
    processId: formData.get("processId"),
    dayOfWeek: formData.get("dayOfWeek"),
    minEmployees: formData.get("minEmployees"),
    maxEmployees: formData.get("maxEmployees"),
    isActive: formData.get("isActive") == null ? true : formData.get("isActive"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const actor = await requirePermission("brands:manage");
    const process = await prisma.process.findUnique({ where: { id: parsed.data.processId }, select: { brandId: true } });
    if (!process || process.brandId !== parsed.data.brandId) return { ok: false, error: "Process not found for brand" };

    const existing = await prisma.coverageRequirement.findFirst({
      where: { processId: parsed.data.processId, dayOfWeek: parsed.data.dayOfWeek ?? null, date: null },
    });
    const data = {
      minEmployees: parsed.data.minEmployees,
      maxEmployees: parsed.data.maxEmployees ?? null,
      isActive: parsed.data.isActive,
    };
    if (existing) {
      await prisma.coverageRequirement.update({ where: { id: existing.id }, data });
      await logAudit({ actor, action: "COVERAGE_REQUIREMENT_UPDATED", entity: "CoverageRequirement", entityId: existing.id, before: existing, after: { ...existing, ...data } });
    } else {
      const created = await prisma.coverageRequirement.create({
        data: { brandId: parsed.data.brandId, processId: parsed.data.processId, dayOfWeek: parsed.data.dayOfWeek ?? null, ...data },
      });
      await logAudit({ actor, action: "COVERAGE_REQUIREMENT_CREATED", entity: "CoverageRequirement", entityId: created.id, after: created });
    }
    revalidateBrand(parsed.data.brandId);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to save coverage requirement" };
  }
}

export async function toggleProcessAssignment(formData: FormData): Promise<ActionResult> {
  const employeeId = String(formData.get("employeeId") || "");
  const processId = String(formData.get("processId") || "");
  const brandId = String(formData.get("brandId") || "");
  if (!employeeId || !processId || !brandId) return { ok: false, error: "Missing input" };
  try {
    const actor = await requirePermission("brands:manage");
    const process = await prisma.process.findUnique({ where: { id: processId }, select: { brandId: true } });
    if (!process || process.brandId !== brandId) return { ok: false, error: "Process not found for brand" };

    const existing = await prisma.employeeProcessAssignment.findUnique({
      where: { employeeId_processId: { employeeId, processId } },
    });
    if (existing && existing.status === "ACTIVE") {
      await prisma.employeeProcessAssignment.update({ where: { id: existing.id }, data: { status: "INACTIVE" } });
      await logAudit({ actor, action: "PROCESS_ASSIGNMENT_DEACTIVATED", entity: "EmployeeProcessAssignment", entityId: existing.id, before: existing, after: { ...existing, status: "INACTIVE" } });
    } else {
      const brandAssignment = await prisma.employeeBrandAssignment.findUnique({
        where: { employeeId_brandId: { employeeId, brandId } },
        select: { status: true },
      });
      if (!brandAssignment || brandAssignment.status !== "ACTIVE") {
        return { ok: false, error: "Employee must be actively assigned to the brand before process eligibility can be granted" };
      }
      const upserted = await prisma.employeeProcessAssignment.upsert({
        where: { employeeId_processId: { employeeId, processId } },
        update: { status: "ACTIVE" },
        create: { employeeId, processId, status: "ACTIVE" },
      });
      await logAudit({ actor, action: "PROCESS_ASSIGNMENT_ACTIVATED", entity: "EmployeeProcessAssignment", entityId: upserted.id, before: existing, after: upserted });
    }
    revalidateBrand(brandId);
    revalidatePath(`/employees/${employeeId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to toggle assignment" };
  }
}
