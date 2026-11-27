"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { podMemberSchema, podSchema, podUpdateSchema } from "@/lib/validators";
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

function revalidatePod(podId?: string, employeeIds: string[] = []) {
  revalidatePath("/pods");
  revalidatePath("/employees");
  revalidatePath("/dashboard");
  revalidatePath("/rosters");
  if (podId) revalidatePath(`/pods/${podId}`);
  for (const id of new Set(employeeIds)) revalidatePath(`/employees/${id}`);
}

async function deactivateOtherActivePods(tx: Prisma.TransactionClient, employeeId: string, keepPodId: string) {
  const others = await tx.employeePod.findMany({
    where: { employeeId, isActive: true, podId: { not: keepPodId } },
    select: { id: true, podId: true },
  });
  if (others.length > 0) {
    await tx.employeePod.updateMany({
      where: { employeeId, isActive: true, podId: { not: keepPodId } },
      data: { isActive: false },
    });
  }
  return others;
}

export async function createPod(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const parsed = podSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") || null,
    brandId: formData.get("brandId"),
    leadEmployeeId: formData.get("leadEmployeeId") || null,
    isActive: formData.get("isActive") == null ? true : formData.get("isActive"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  try {
    const actor = await requirePermission("pods:manage");
    const brand = await prisma.brand.findUnique({ where: { id: parsed.data.brandId }, select: { id: true } });
    if (!brand) return { ok: false, error: "Brand not found" };

    if (parsed.data.leadEmployeeId) {
      const lead = await prisma.employee.findUnique({ where: { id: parsed.data.leadEmployeeId }, select: { id: true, status: true } });
      if (!lead) return { ok: false, error: "Lead employee not found" };
      if (lead.status !== "ACTIVE") return { ok: false, error: "Lead employee must be active" };
    }

    const pod = await prisma.pod.create({
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
        brandId: parsed.data.brandId,
        leadEmployeeId: parsed.data.leadEmployeeId || null,
        isActive: parsed.data.isActive,
      },
    });
    await logAudit({ actor, action: "POD_CREATED", entity: "Pod", entityId: pod.id, after: { name: pod.name, brandId: pod.brandId, isActive: pod.isActive } });
    revalidatePod(pod.id);
    return { ok: true, data: { id: pod.id } };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Pod name already exists for this brand" };
    return { ok: false, error: "Failed to create pod" };
  }
}

export async function updatePod(formData: FormData): Promise<ActionResult> {
  const parsed = podUpdateSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    description: formData.get("description") || null,
    brandId: formData.get("brandId"),
    leadEmployeeId: formData.get("leadEmployeeId") || null,
    isActive: formData.get("isActive") == null ? true : formData.get("isActive"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  try {
    const actor = await requirePermission("pods:manage");
    const existing = await prisma.pod.findUnique({
      where: { id: parsed.data.id },
      include: { memberships: { where: { isActive: true }, select: { employeeId: true } } },
    });
    if (!existing) return { ok: false, error: "Pod not found" };

    if (existing.brandId && parsed.data.brandId !== existing.brandId) {
      // Brand changes are risky; require explicit confirmation has already happened in UI, but still validate hard.
      if (existing.memberships.length > 0) {
        return { ok: false, error: "Cannot change pod brand while it has active members. Move or remove members first, or create a new pod." };
      }
      // Also block if historical roster assignments exist for this pod? preserve history - changing brand would be inconsistent.
      const rosterCount = await prisma.rosterAssignment.count({ where: { podId: existing.id } });
      if (rosterCount > 0) {
        return { ok: false, error: "Cannot change pod brand because historical roster assignments exist. Create a new pod and transfer members explicitly." };
      }
    }

    const brand = await prisma.brand.findUnique({ where: { id: parsed.data.brandId }, select: { id: true } });
    if (!brand) return { ok: false, error: "Brand not found" };

    if (parsed.data.leadEmployeeId) {
      const member = await prisma.employeePod.findUnique({ where: { employeeId_podId: { employeeId: parsed.data.leadEmployeeId, podId: parsed.data.id } } });
      if (!member || !member.isActive) return { ok: false, error: "Lead must be an active pod member" };
    }

    const updated = await prisma.pod.update({
      where: { id: parsed.data.id },
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
        brandId: parsed.data.brandId,
        leadEmployeeId: parsed.data.leadEmployeeId || null,
        isActive: parsed.data.isActive,
      },
    });
    await logAudit({ actor,
      action: "POD_UPDATED",
      entity: "Pod",
      entityId: updated.id,
      before: { name: existing.name, description: existing.description, brandId: existing.brandId, leadEmployeeId: existing.leadEmployeeId, isActive: existing.isActive },
      after: { name: updated.name, description: updated.description, brandId: updated.brandId, leadEmployeeId: updated.leadEmployeeId, isActive: updated.isActive },
    });
    revalidatePod(updated.id, existing.memberships.map((m) => m.employeeId));
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Pod name already exists for this brand" };
    return { ok: false, error: "Failed to update pod" };
  }
}

export async function bulkSetPodActive(input: { podIds: string[]; isActive: boolean }): Promise<ActionResult<{ updated: number; failures: string[] }>> {
  const ids = Array.from(new Set(input.podIds.filter(Boolean)));
  if (ids.length === 0) return { ok: false, error: "No pods selected" };
  try {
    await requirePermission("pods:manage");
    const pods = await prisma.pod.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, isActive: true } });
    const failures = ids.filter((id) => !pods.some((p) => p.id === id)).map((id) => `Pod not found: ${id}`);
    let updated = 0;
    for (const pod of pods) {
      if (pod.isActive === input.isActive) continue;
      await prisma.pod.update({ where: { id: pod.id }, data: { isActive: input.isActive } });
      await logAudit({
        action: input.isActive ? "POD_ACTIVATED" : "POD_DEACTIVATED",
        entity: "Pod",
        entityId: pod.id,
        before: { isActive: pod.isActive },
        after: { isActive: input.isActive, name: pod.name, bulk: true },
      });
      updated++;
    }
    revalidatePod();
    return { ok: true, data: { updated, failures } };
  } catch {
    return { ok: false, error: "Failed to update pods" };
  }
}

export async function addPodMember(formData: FormData): Promise<ActionResult> {
  const parsed = podMemberSchema.safeParse({
    podId: formData.get("podId"),
    employeeId: formData.get("employeeId"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  try {
    const actor = await requirePermission("pods:manage");
    const result = await prisma.$transaction(async (tx) => {
      const [pod, employee] = await Promise.all([
        tx.pod.findUnique({ where: { id: parsed.data.podId }, include: { memberships: { where: { isActive: true }, select: { employeeId: true } } } }),
        tx.employee.findUnique({ where: { id: parsed.data.employeeId }, select: { id: true, status: true, firstName: true, lastName: true } }),
      ]);
      if (!pod) throw new Error("POD_NOT_FOUND");
      if (!employee) throw new Error("EMPLOYEE_NOT_FOUND");
      if (!pod.isActive) throw new Error("POD_INACTIVE");
      if (employee.status !== "ACTIVE") throw new Error("EMPLOYEE_INACTIVE");

      if (pod.brandId) {
        const brandAssignments = await tx.employeeBrandAssignment.findMany({ where: { employeeId: parsed.data.employeeId, status: "ACTIVE" }, select: { brandId: true } });
        if (brandAssignments.length > 0 && !brandAssignments.some((b) => b.brandId === pod.brandId)) {
          throw new Error("BRAND_INCOMPATIBLE");
        }
      }

      // Single-primary-pod enforcement: deactivate other active memberships.
      const deactivated = await deactivateOtherActivePods(tx, parsed.data.employeeId, parsed.data.podId);

      const existing = await tx.employeePod.findUnique({ where: { employeeId_podId: { employeeId: parsed.data.employeeId, podId: parsed.data.podId } } });
      await tx.employeePod.upsert({
        where: { employeeId_podId: { employeeId: parsed.data.employeeId, podId: parsed.data.podId } },
        update: { isActive: true },
        create: { employeeId: parsed.data.employeeId, podId: parsed.data.podId, isActive: true },
      });

      let leadEmployeeId = pod.leadEmployeeId;
      if (!leadEmployeeId && pod.memberships.length === 0) {
        leadEmployeeId = parsed.data.employeeId;
        await tx.pod.update({ where: { id: pod.id }, data: { leadEmployeeId } });
      }

      return { pod, employee, existing, deactivated, leadEmployeeId };
    });

    await logAudit({ actor,
      action: "POD_MEMBER_ADDED",
      entity: "Pod",
      entityId: parsed.data.podId,
      before: result.existing ? { isActive: result.existing.isActive } : null,
      after: { employeeId: parsed.data.employeeId, podId: parsed.data.podId, deactivatedOtherPodIds: result.deactivated.map((d) => d.podId) },
    });
    for (const d of result.deactivated) {
      await logAudit({ actor, action: "POD_MEMBER_AUTO_DEACTIVATED", entity: "EmployeePod", entityId: `${parsed.data.employeeId}:${d.podId}`, before: { isActive: true }, after: { isActive: false, reason: "single_primary_pod_enforced" } });
    }
    revalidatePod(parsed.data.podId, [parsed.data.employeeId]);
    for (const d of result.deactivated) revalidatePath(`/pods/${d.podId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { message?: string };
    if (err?.message === "POD_NOT_FOUND") return { ok: false, error: "Pod not found" };
    if (err?.message === "EMPLOYEE_NOT_FOUND") return { ok: false, error: "Employee not found" };
    if (err?.message === "POD_INACTIVE") return { ok: false, error: "Cannot add members to an inactive pod" };
    if (err?.message === "EMPLOYEE_INACTIVE") return { ok: false, error: "Inactive employees cannot be assigned as active pod members" };
    if (err?.message === "BRAND_INCOMPATIBLE") return { ok: false, error: "Employee has active brand assignments that do not include this pod's brand. Update brand assignments first." };
    return { ok: false, error: "Failed to add pod member" };
  }
}

export async function transferPodMember(formData: FormData): Promise<ActionResult> {
  const employeeId = String(formData.get("employeeId") || "");
  const fromPodId = String(formData.get("fromPodId") || "");
  const toPodId = String(formData.get("toPodId") || "");
  if (!employeeId || !fromPodId || !toPodId) return { ok: false, error: "Missing transfer fields" };
  if (fromPodId === toPodId) return { ok: false, error: "Source and destination pods must be different" };

  try {
    const actor = await requirePermission("pods:manage");
    await prisma.$transaction(async (tx) => {
      const [employee, fromPod, toPod] = await Promise.all([
        tx.employee.findUnique({ where: { id: employeeId }, select: { id: true, status: true, firstName: true, lastName: true } }),
        tx.pod.findUnique({ where: { id: fromPodId }, select: { id: true, name: true, brandId: true, leadEmployeeId: true, isActive: true } }),
        tx.pod.findUnique({ where: { id: toPodId }, include: { memberships: { where: { isActive: true }, select: { employeeId: true } } } }),
      ]);
      if (!employee) throw new Error("EMPLOYEE_NOT_FOUND");
      if (!fromPod) throw new Error("FROM_POD_NOT_FOUND");
      if (!toPod) throw new Error("TO_POD_NOT_FOUND");
      if (!toPod.isActive) throw new Error("TO_POD_INACTIVE");
      if (employee.status !== "ACTIVE") throw new Error("EMPLOYEE_INACTIVE");
      if (fromPod.leadEmployeeId === employeeId) throw new Error("LEAD_TRANSFER_BLOCKED");

      // Brand compatibility check: if employee has active brand assignments, warn/block? Prompt: "Validate that the employee's Brand relationship is compatible with the destination Pod"
      // We validate: if destination pod has brand, employee should be assignable (we don't force brand assignment, but we ensure it's not incompatible by checking existing brand assignments - if they have assignments, destination brand should be among them or we allow with warning? Better be clear and block only when clearly incompatible: if employee has active brand assignments and none match destination brand, block.)
      if (toPod.brandId) {
        const brandAssignments = await tx.employeeBrandAssignment.findMany({ where: { employeeId, status: "ACTIVE" }, select: { brandId: true } });
        if (brandAssignments.length > 0 && !brandAssignments.some((b) => b.brandId === toPod.brandId)) {
          throw new Error("BRAND_INCOMPATIBLE");
        }
      }

      const fromMembership = await tx.employeePod.findUnique({ where: { employeeId_podId: { employeeId, podId: fromPodId } } });
      if (!fromMembership || !fromMembership.isActive) throw new Error("NOT_ACTIVE_MEMBER");

      await tx.employeePod.update({ where: { employeeId_podId: { employeeId, podId: fromPodId } }, data: { isActive: false } });
      await deactivateOtherActivePods(tx, employeeId, toPodId);
      await tx.employeePod.upsert({
        where: { employeeId_podId: { employeeId, podId: toPodId } },
        update: { isActive: true },
        create: { employeeId, podId: toPodId, isActive: true },
      });

      let toLeadEmployeeId = toPod.leadEmployeeId;
      if (!toLeadEmployeeId && toPod.memberships.length === 0) {
        toLeadEmployeeId = employeeId;
        await tx.pod.update({ where: { id: toPodId }, data: { leadEmployeeId: employeeId } });
      }

      return { fromPod, toPod, toLeadEmployeeId };
    });

    await logAudit({ actor,
      action: "POD_MEMBER_TRANSFERRED",
      entity: "EmployeePod",
      entityId: `${employeeId}:${fromPodId}->${toPodId}`,
      before: { employeeId, podId: fromPodId, isActive: true },
      after: { employeeId, podId: toPodId, isActive: true },
    });
    revalidatePod(fromPodId, [employeeId]);
    revalidatePod(toPodId, [employeeId]);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { message?: string };
    const map: Record<string, string> = {
      EMPLOYEE_NOT_FOUND: "Employee not found",
      FROM_POD_NOT_FOUND: "Source pod not found",
      TO_POD_NOT_FOUND: "Destination pod not found",
      TO_POD_INACTIVE: "Cannot transfer to an inactive pod",
      EMPLOYEE_INACTIVE: "Inactive employees cannot be transferred as active pod members",
      LEAD_TRANSFER_BLOCKED: "Employee is the lead of the source pod. Assign a new lead before transferring.",
      BRAND_INCOMPATIBLE: "Employee has active brand assignments that do not include the destination pod's brand. Update brand assignments first.",
      NOT_ACTIVE_MEMBER: "Employee is not an active member of the source pod",
    };
    return { ok: false, error: map[err?.message ?? ""] ?? "Failed to transfer pod member" };
  }
}

export async function setPodLead(formData: FormData): Promise<ActionResult> {
  const podId = String(formData.get("podId") || "");
  const leadEmployeeId = String(formData.get("leadEmployeeId") || "");
  if (!podId || !leadEmployeeId) return { ok: false, error: "Pod and employee are required" };
  try {
    const actor = await requirePermission("pods:manage");
    const pod = await prisma.pod.findUnique({ where: { id: podId }, select: { id: true, leadEmployeeId: true } });
    if (!pod) return { ok: false, error: "Pod not found" };
    const member = await prisma.employeePod.findUnique({ where: { employeeId_podId: { employeeId: leadEmployeeId, podId } } });
    if (!member || !member.isActive) return { ok: false, error: "Lead must be an active pod member" };
    await prisma.pod.update({ where: { id: podId }, data: { leadEmployeeId } });
    await logAudit({ actor, action: "POD_LEAD_CHANGED", entity: "Pod", entityId: podId, before: { leadEmployeeId: pod.leadEmployeeId }, after: { leadEmployeeId } });
    revalidatePod(podId, [leadEmployeeId, pod.leadEmployeeId].filter(Boolean) as string[]);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to update pod lead" };
  }
}

export async function removePodMember(formData: FormData): Promise<ActionResult> {
  const podId = String(formData.get("podId") || "");
  const employeeId = String(formData.get("employeeId") || "");
  if (!podId || !employeeId) return { ok: false, error: "Missing fields" };
  try {
    const actor = await requirePermission("pods:manage");
    const pod = await prisma.pod.findUnique({ where: { id: podId }, select: { id: true, leadEmployeeId: true } });
    if (!pod) return { ok: false, error: "Pod not found" };
    if (pod.leadEmployeeId === employeeId) {
      return { ok: false, error: "Cannot remove the pod lead. Assign a new lead first." };
    }
    const before = await prisma.employeePod.findUnique({ where: { employeeId_podId: { employeeId, podId } } });
    if (!before) return { ok: false, error: "Membership not found" };
    await prisma.employeePod.update({
      where: { employeeId_podId: { employeeId, podId } },
      data: { isActive: false },
    });
    await logAudit({ actor, action: "POD_MEMBER_REMOVED", entity: "EmployeePod", entityId: `${employeeId}:${podId}`, before: { isActive: before.isActive }, after: { isActive: false } });
    revalidatePod(podId, [employeeId]);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to remove pod member" };
  }
}
