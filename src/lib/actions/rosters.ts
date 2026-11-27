"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";
import { generateRoster, getEligibleCandidates, revalidateRoster } from "@/lib/scheduling/generator";
import type { SchedulerInput, RosterAssignmentInput } from "@/lib/scheduling/types";
import { actionErrorFromAuth, requirePermission, type Actor } from "@/lib/access";
import { consumeRateLimit } from "@/lib/rate-limit";

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string };

function dateKey(d: Date | string | null | undefined): string | null | undefined {
  if (d == null) return d;
  if (typeof d === "string") return d.slice(0, 10);
  return toDateKeyUTC(d);
}

// Published rosters are protected from silent mutation; mutating actions return explicit errors.

function requiredDateKey(d: Date | string): string {
  return typeof d === "string" ? d.slice(0, 10) : toDateKeyUTC(d);
}

async function logAudit(data: { rosterId?: string | null; action: string; actor: Actor; entity: string; entityId?: string | null; before?: unknown; after?: unknown }) {
  try {
    await prisma.auditLog.create({
      data: {
        rosterId: data.rosterId ?? null,
        action: data.action,
        actor: data.actor.id,
        userId: data.actor.id === "local-system" || data.actor.id === "system" ? null : data.actor.id,
        userRole: data.actor.role,
        entity: data.entity,
        entityId: data.entityId ?? null,
        before: data.before === undefined ? undefined : ({ ...(typeof data.before === "object" && data.before !== null ? data.before as Record<string, unknown> : { value: data.before }), _actor: { id: data.actor.id, name: data.actor.name, role: data.actor.role } } as Prisma.InputJsonValue),
        after: data.after === undefined ? undefined : ({ ...(typeof data.after === "object" && data.after !== null ? data.after as Record<string, unknown> : { value: data.after }), _actor: { id: data.actor.id, name: data.actor.name, role: data.actor.role } } as Prisma.InputJsonValue),
      },
    });
  } catch {
    // audit logging should not break core flow
  }
}

export async function buildSchedulerInput(month: number, year: number): Promise<SchedulerInput> {
  await requirePermission("rosters:view");
  const [employees, brands, processes, workingRules, coverageRequirements, brandAssignments, processAssignments, weeklyOffs, availability, publicHolidays, leaves, compOffs] =
    await Promise.all([
      prisma.employee.findMany({ select: { id: true, firstName: true, lastName: true, status: true } }),
      prisma.brand.findMany({ select: { id: true, name: true, isActive: true } }),
      prisma.process.findMany({ select: { id: true, brandId: true, name: true, isActive: true } }),
      prisma.workingRule.findMany({ select: { processId: true, dayOfWeek: true, isWorkingDay: true, effectiveFrom: true, effectiveTo: true } }),
      prisma.coverageRequirement.findMany({ select: { brandId: true, processId: true, dayOfWeek: true, date: true, minEmployees: true, maxEmployees: true, isActive: true } }),
      prisma.employeeBrandAssignment.findMany({ select: { employeeId: true, brandId: true, status: true, startDate: true, endDate: true } }),
      prisma.employeeProcessAssignment.findMany({ select: { employeeId: true, processId: true, status: true, startDate: true, endDate: true, preferenceWeight: true } }),
      prisma.weeklyOff.findMany({ select: { employeeId: true, dayOfWeek: true, effectiveFrom: true, effectiveTo: true, isActive: true } }),
      prisma.employeeAvailability.findMany({ select: { employeeId: true, dayOfWeek: true, date: true, isAvailable: true } }),
      prisma.publicHoliday.findMany({ select: { brandId: true, processId: true, date: true, isActive: true } }),
      prisma.leaveRequest.findMany({ select: { employeeId: true, status: true, startDate: true, endDate: true } }),
      prisma.compOff.findMany({ select: { employeeId: true, date: true, status: true } }),
    ]);

  return {
    month,
    year,
    employees: employees.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, status: e.status })),
    brands: brands.filter((b) => b.isActive).map((b) => ({ id: b.id, name: b.name })),
    processes: processes.map((p) => ({ id: p.id, brandId: p.brandId, name: p.name, isActive: p.isActive })),
    workingRules: workingRules.map((r) => ({
      processId: r.processId,
      dayOfWeek: r.dayOfWeek,
      isWorkingDay: r.isWorkingDay,
      effectiveFrom: dateKey(r.effectiveFrom),
      effectiveTo: dateKey(r.effectiveTo),
    })),
    coverageRequirements: coverageRequirements.map((c) => ({
      brandId: c.brandId,
      processId: c.processId,
      dayOfWeek: c.dayOfWeek,
      date: dateKey(c.date),
      minEmployees: c.minEmployees,
      maxEmployees: c.maxEmployees,
      isActive: c.isActive,
    })),
    brandAssignments: brandAssignments.map((a) => ({
      employeeId: a.employeeId,
      brandId: a.brandId,
      status: a.status,
      startDate: dateKey(a.startDate),
      endDate: dateKey(a.endDate),
    })),
    processAssignments: processAssignments.map((a) => ({
      employeeId: a.employeeId,
      processId: a.processId,
      status: a.status,
      startDate: dateKey(a.startDate),
      endDate: dateKey(a.endDate),
    })),
    preferences: processAssignments
      .filter((a) => a.status === "ACTIVE")
      .map((a) => ({ employeeId: a.employeeId, processId: a.processId, weight: a.preferenceWeight })),
    weeklyOffs: weeklyOffs.map((w) => ({
      employeeId: w.employeeId,
      dayOfWeek: w.dayOfWeek,
      effectiveFrom: dateKey(w.effectiveFrom),
      effectiveTo: dateKey(w.effectiveTo),
      isActive: w.isActive,
    })),
    availability: availability.map((a) => ({
      employeeId: a.employeeId,
      dayOfWeek: a.dayOfWeek,
      date: dateKey(a.date),
      isAvailable: a.isAvailable,
    })),
    publicHolidays: publicHolidays.map((h) => ({
      brandId: h.brandId,
      processId: h.processId,
      date: requiredDateKey(h.date),
      isActive: h.isActive,
    })),
    leaves: leaves.map((l) => ({
      employeeId: l.employeeId,
      status: l.status,
      startDate: requiredDateKey(l.startDate),
      endDate: requiredDateKey(l.endDate),
    })),
    compOffs: compOffs.map((c) => ({
      employeeId: c.employeeId,
      date: requiredDateKey(c.date),
      status: c.status,
    })),
  };
}

async function persistSchedulerResult(rosterId: string, result: ReturnType<typeof generateRoster>) {
  await prisma.$transaction(async (tx) => {
    const existingManual = await tx.rosterAssignment.findMany({
      where: { rosterId, source: "MANUAL", notes: { not: null } },
      select: { employeeId: true, processId: true, date: true, notes: true },
    });
    const noteMap = new Map(existingManual.map((a) => [`${a.employeeId}|${a.processId}|${toDateKeyUTC(a.date)}`, a.notes]));

    await tx.rosterAssignment.deleteMany({ where: { rosterId } });
    await tx.rosterConflict.deleteMany({ where: { rosterId } });

    if (result.assignments.length > 0) {
      await tx.rosterAssignment.createMany({
        data: result.assignments.map((a) => ({
          rosterId,
          employeeId: a.employeeId,
          brandId: a.brandId,
          processId: a.processId,
          podId: a.podId ?? null,
          date: new Date(`${a.date}T00:00:00.000Z`),
          source: a.source,
          notes: noteMap.get(`${a.employeeId}|${a.processId}|${a.date}`) ?? null,
        })),
      });
    }

    if (result.conflicts.length > 0) {
      await tx.rosterConflict.createMany({
        data: result.conflicts.map((c) => ({
          rosterId,
          brandId: c.brandId,
          processId: c.processId,
          employeeId: c.employeeId ?? null,
          date: new Date(`${c.date}T00:00:00.000Z`),
          severity: c.severity,
          status: c.status,
          reason: c.reason,
          requiredCount: c.requiredCount ?? null,
          availableCount: c.availableCount ?? null,
          suggestions: c.suggestions,
        })),
      });
    }

    await tx.roster.update({
      where: { id: rosterId },
      data: {
        status: result.status,
        generatedAt: new Date(),
      },
    });
  });
}

export async function createAndGenerateRoster(formData: FormData): Promise<ActionResult<{ rosterId: string }>> {
  const name = String(formData.get("name") || "").trim();
  const month = Number(formData.get("month"));
  const year = Number(formData.get("year"));
  if (!name) return { ok: false, error: "Roster name is required" };
  if (!Number.isInteger(month) || month < 1 || month > 12) return { ok: false, error: "Month must be 1-12" };
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return { ok: false, error: "Year is invalid" };

  try {
    const actor = await requirePermission("rosters:generate");
    const roster = await prisma.roster.create({
      data: { name, month, year, status: "DRAFT" },
    });
    const input = await buildSchedulerInput(month, year);
    const result = generateRoster(input);
    await persistSchedulerResult(roster.id, result);
    await logAudit({ rosterId: roster.id, action: "GENERATE", actor, entity: "Roster", entityId: roster.id, after: { status: result.status, assignments: result.summary.totalAssignments, conflicts: result.summary.unresolvedConflicts } });
    revalidatePath("/rosters");
    revalidatePath(`/rosters/${roster.id}`);
    return { ok: true, data: { rosterId: roster.id } };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "A roster with this name/month/year already exists" };
    return { ok: false, error: "Failed to generate roster" };
  }
}

export async function regenerateRoster(rosterId: string): Promise<ActionResult> {
  try {
    const actor = await requirePermission("rosters:generate");
    const roster = await prisma.roster.findUnique({
      where: { id: rosterId },
      select: {
        id: true, month: true, year: true, status: true,
        assignments: { select: { employeeId: true, brandId: true, processId: true, date: true, source: true, podId: true, notes: true } },
        _count: { select: { conflicts: { where: { status: "UNRESOLVED" } } } },
      },
    });
    if (!roster) return { ok: false, error: "Roster not found" };
    if (roster.status === "PUBLISHED") return { ok: false, error: "Published rosters cannot be regenerated. Change status to Draft/Needs Review or create a new roster revision." };
    const before = { status: roster.status, assignments: roster.assignments.length, unresolvedConflicts: roster._count.conflicts };

    const input = await buildSchedulerInput(roster.month, roster.year);
    const generated = generateRoster(input);

    // Preserve existing manual assignments; manager intent should not be silently lost on regenerate.
    const manualAssignments = roster.assignments
      .filter((a) => a.source === "MANUAL")
      .map((a) => ({
        employeeId: a.employeeId,
        brandId: a.brandId,
        processId: a.processId,
        date: toDateKeyUTC(a.date),
        source: "MANUAL" as const,
        podId: a.podId,
      }));

    const mergedByKey = new Map<string, RosterAssignmentInput>();
    for (const a of generated.assignments) {
      mergedByKey.set(`${a.employeeId}|${a.processId}|${a.date}`, { ...a });
    }
    for (const a of manualAssignments) {
      mergedByKey.set(`${a.employeeId}|${a.processId}|${a.date}`, a);
    }

    const mergedAssignments = Array.from(mergedByKey.values());
    const result = revalidateRoster(input, mergedAssignments);

    await persistSchedulerResult(roster.id, result);
    await logAudit({
      rosterId: roster.id, action: "REGENERATE", actor, entity: "Roster", entityId: roster.id,
      before,
      after: {
        status: result.status,
        assignments: result.summary.totalAssignments,
        unresolvedConflicts: result.summary.unresolvedConflicts,
        preservedManualAssignments: manualAssignments.length,
      },
    });
    revalidatePath("/rosters");
    revalidatePath(`/rosters/${roster.id}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to regenerate roster" };
  }
}

function getRosterAssignmentsForRevalidation(roster: { assignments: { employeeId: string; brandId: string; processId: string; date: Date; source: "GENERATED" | "MANUAL"; podId: string | null }[] }) {
  return roster.assignments.map((a) => ({
    employeeId: a.employeeId,
    brandId: a.brandId,
    processId: a.processId,
    date: toDateKeyUTC(a.date),
    source: a.source,
    podId: a.podId,
  })) satisfies RosterAssignmentInput[];
}

export async function revalidateRosterAction(rosterId: string): Promise<ActionResult> {
  try {
    const actor = await requirePermission("rosters:validate");
    const roster = await prisma.roster.findUnique({
      where: { id: rosterId },
      include: { assignments: true, conflicts: { where: { status: "UNRESOLVED" }, select: { id: true } } },
    });
    if (!roster) return { ok: false, error: "Roster not found" };
    if (roster.status === "PUBLISHED") return { ok: false, error: "Published rosters cannot be revalidated in place. Change status to Draft/Needs Review or create a new roster revision." };
    const before = { status: roster.status, assignments: roster.assignments.length, unresolvedConflicts: roster.conflicts.length };
    const input = await buildSchedulerInput(roster.month, roster.year);
    const result = revalidateRoster(input, getRosterAssignmentsForRevalidation(roster));
    await persistSchedulerResult(roster.id, result);
    await logAudit({
      rosterId: roster.id, action: "REVALIDATE", actor, entity: "Roster", entityId: roster.id,
      before,
      after: { status: result.status, assignments: result.summary.totalAssignments, unresolvedConflicts: result.summary.unresolvedConflicts },
    });
    revalidatePath("/rosters");
    revalidatePath(`/rosters/${roster.id}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to revalidate roster" };
  }
}

export async function addManualAssignment(formData: FormData): Promise<ActionResult> {
  const rosterId = String(formData.get("rosterId") || "");
  const employeeId = String(formData.get("employeeId") || "");
  const processId = String(formData.get("processId") || "");
  const dateStr = String(formData.get("date") || "");
  const override = String(formData.get("override") || "") === "true";
  const overrideReason = String(formData.get("overrideReason") || "").trim();
  if (!rosterId || !employeeId || !processId || !dateStr) return { ok: false, error: "Missing required fields" };
  if (override && !overrideReason) return { ok: false, error: "Override reason is required when applying a manager override" };

  try {
    const actor = await requirePermission(override ? ["rosters:edit", "rosters:override"] : "rosters:edit");
    if (override) {
      const limit = await consumeRateLimit("roster-override", actor.id, 20, 15 * 60 * 1000);
      if (!limit.allowed) return { ok: false, error: `Too many conflict overrides. Try again in ${limit.retryAfterSeconds} seconds.` };
    }
    const [roster, process] = await Promise.all([
      prisma.roster.findUnique({ where: { id: rosterId }, include: { assignments: true } }),
      prisma.process.findUnique({ where: { id: processId }, select: { id: true, brandId: true } }),
    ]);
    if (!roster) return { ok: false, error: "Roster not found" };
    if (roster.status === "PUBLISHED") return { ok: false, error: "Published rosters cannot be modified. Change status to Draft/Needs Review or create a new roster revision." };
    if (!process) return { ok: false, error: "Process not found" };

    const input = await buildSchedulerInput(roster.month, roster.year);
    input.existingAssignments = getRosterAssignmentsForRevalidation(roster);
    const candidates = getEligibleCandidates(input, dateStr, processId);
    const isEligible = candidates.eligible.some((c) => c.employeeId === employeeId);
    if (!isEligible && !override) {
      return { ok: false, error: "Employee is not eligible for this slot. Use manager override to proceed with warning." };
    }

    const created = await prisma.rosterAssignment.create({
      data: {
        rosterId,
        employeeId,
        brandId: process.brandId,
        processId,
        date: new Date(`${dateStr}T00:00:00.000Z`),
        source: "MANUAL",
        notes: !isEligible && override ? `MANAGER_OVERRIDE${overrideReason ? `: ${overrideReason}` : ""}` : null,
      },
    });

    const full = await prisma.roster.findUnique({ where: { id: rosterId }, include: { assignments: true } });
    if (full) {
      const input2 = await buildSchedulerInput(full.month, full.year);
      const result = revalidateRoster(input2, getRosterAssignmentsForRevalidation(full));
      await persistSchedulerResult(full.id, result);
    }

    await logAudit({
      rosterId,
      action: !isEligible && override ? "OVERRIDE" : "MANUAL_ADD",
      actor,
      entity: "RosterAssignment",
      entityId: created.id,
      after: { employeeId, processId, date: dateStr, override: !isEligible && override, overrideReason: overrideReason || null },
    });

    revalidatePath("/rosters");
    revalidatePath(`/rosters/${rosterId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "This employee is already assigned to that process on this date" };
    return { ok: false, error: "Failed to add assignment" };
  }
}

export async function deleteAssignment(formData: FormData): Promise<ActionResult> {
  const assignmentId = String(formData.get("assignmentId") || "");
  const rosterId = String(formData.get("rosterId") || "");
  if (!assignmentId || !rosterId) return { ok: false, error: "Missing assignment" };
  try {
    const actor = await requirePermission("rosters:edit");
    const rosterBefore = await prisma.roster.findUnique({ where: { id: rosterId }, select: { status: true } });
    if (!rosterBefore) return { ok: false, error: "Roster not found" };
    if (rosterBefore.status === "PUBLISHED") return { ok: false, error: "Published rosters cannot be modified. Change status to Draft/Needs Review or create a new roster revision." };
    const existing = await prisma.rosterAssignment.findUnique({
      where: { id: assignmentId },
      select: { id: true, employeeId: true, processId: true, brandId: true, date: true, source: true, notes: true },
    });
    if (!existing) return { ok: false, error: "Assignment not found" };
    await prisma.rosterAssignment.delete({ where: { id: assignmentId } });
    const full = await prisma.roster.findUnique({ where: { id: rosterId }, include: { assignments: true } });
    if (full) {
      const input = await buildSchedulerInput(full.month, full.year);
      const result = revalidateRoster(input, getRosterAssignmentsForRevalidation(full));
      await persistSchedulerResult(full.id, result);
    }
    await logAudit({
      rosterId,
      action: "MANUAL_REMOVE",
      actor,
      entity: "RosterAssignment",
      entityId: assignmentId,
      before: existing ? { employeeId: existing.employeeId, processId: existing.processId, date: toDateKeyUTC(existing.date), source: existing.source, notes: existing.notes } : null,
    });
    revalidatePath("/rosters");
    revalidatePath(`/rosters/${rosterId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to delete assignment" };
  }
}

export async function getRosterCellCandidates(rosterId: string, date: string, processId: string): Promise<ActionResult<{ eligible: { employeeId: string; name: string; monthlyLoad: number; preferenceScore: number }[]; excluded: { employeeId: string; name: string; reasons: string[] }[] }>> {
  try {
    await requirePermission("rosters:view");
    const roster = await prisma.roster.findUnique({ where: { id: rosterId }, include: { assignments: true } });
    if (!roster) return { ok: false, error: "Roster not found" };
    const input = await buildSchedulerInput(roster.month, roster.year);
    input.existingAssignments = getRosterAssignmentsForRevalidation(roster);
    const result = getEligibleCandidates(input, date, processId);
    const nameById = new Map(input.employees.map((e) => [e.id, e.name]));
    return {
      ok: true,
      data: {
        eligible: result.eligible.map((c) => ({ ...c, name: nameById.get(c.employeeId) ?? c.employeeId })),
        excluded: result.excluded.map((c) => ({ ...c, name: nameById.get(c.employeeId) ?? c.employeeId })),
      },
    };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to load candidates" };
  }
}

export async function setRosterStatus(formData: FormData): Promise<ActionResult> {
  const rosterId = String(formData.get("rosterId") || "");
  const status = String(formData.get("status") || "");
  const allowed = ["DRAFT", "NEEDS_REVIEW", "PUBLISHED"] as const;
  if (!rosterId || !allowed.includes(status as (typeof allowed)[number])) return { ok: false, error: "Invalid status" };
  try {
    const actor = await requirePermission(status === "PUBLISHED" ? "rosters:publish" : "rosters:edit");
    if (status === "PUBLISHED") {
      const limit = await consumeRateLimit("roster-publish", actor.id, 10, 15 * 60 * 1000);
      if (!limit.allowed) return { ok: false, error: `Too many publication attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
    }
    const roster = await prisma.roster.findUnique({
      where: { id: rosterId },
      include: { assignments: true, conflicts: { where: { status: "UNRESOLVED" }, select: { id: true } } },
    });
    if (!roster) return { ok: false, error: "Roster not found" };
    if (status === "PUBLISHED") {
      const input = await buildSchedulerInput(roster.month, roster.year);
      const revalidated = revalidateRoster(input, getRosterAssignmentsForRevalidation(roster));
      await persistSchedulerResult(roster.id, revalidated);
      if (revalidated.status === "INVALID" || revalidated.summary.unresolvedConflicts > 0) {
        return { ok: false, error: "Cannot publish a roster with unresolved conflicts or validation failures. Review conflicts and revalidate." };
      }
    }
    const beforeStatus = roster.status;
    await prisma.roster.update({
      where: { id: rosterId },
      data: { status: status as "DRAFT" | "NEEDS_REVIEW" | "PUBLISHED", publishedAt: status === "PUBLISHED" ? new Date() : null },
    });
    await logAudit({
      rosterId,
      action: status === "PUBLISHED" ? "PUBLISH" : "STATUS_CHANGE",
      actor,
      entity: "Roster",
      entityId: rosterId,
      before: { status: beforeStatus },
      after: { status },
    });
    revalidatePath("/rosters");
    revalidatePath(`/rosters/${rosterId}`);
    return { ok: true };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to update roster status" };
  }
}

export type RosterDiff = {
  added: { date: string; employeeName: string; processName: string; brandName: string }[];
  removed: { date: string; employeeName: string; processName: string; brandName: string }[];
  changedConflicts: { date: string; processName: string; brandName: string; before: string; after: string }[];
};

export async function compareRosters(baseRosterId: string, compareRosterId: string): Promise<ActionResult<RosterDiff>> {
  try {
    await requirePermission("rosters:view");
    const [base, compare] = await Promise.all([
      prisma.roster.findUnique({
        where: { id: baseRosterId },
        include: { assignments: { include: { employee: true, process: true, brand: true } }, conflicts: { include: { process: true, brand: true } } },
      }),
      prisma.roster.findUnique({
        where: { id: compareRosterId },
        include: { assignments: { include: { employee: true, process: true, brand: true } }, conflicts: { include: { process: true, brand: true } } },
      }),
    ]);
    if (!base || !compare) return { ok: false, error: "Roster not found" };
    if (base.month !== compare.month || base.year !== compare.year) return { ok: false, error: "Rosters must be in the same month/year" };

    const aKey = (a: { employeeId: string; processId: string; date: Date }) => `${a.employeeId}|${a.processId}|${toDateKeyUTC(a.date)}`;
    const baseMap = new Map(base.assignments.map((a) => [aKey(a), a]));
    const compMap = new Map(compare.assignments.map((a) => [aKey(a), a]));

    const added = Array.from(compMap.entries())
      .filter(([k]) => !baseMap.has(k))
      .map(([, a]) => ({ date: toDateKeyUTC(a.date), employeeName: `${a.employee.firstName} ${a.employee.lastName}`, processName: a.process.name, brandName: a.brand.name }))
      .sort((x, y) => x.date.localeCompare(y.date) || x.employeeName.localeCompare(y.employeeName));

    const removed = Array.from(baseMap.entries())
      .filter(([k]) => !compMap.has(k))
      .map(([, a]) => ({ date: toDateKeyUTC(a.date), employeeName: `${a.employee.firstName} ${a.employee.lastName}`, processName: a.process.name, brandName: a.brand.name }))
      .sort((x, y) => x.date.localeCompare(y.date) || x.employeeName.localeCompare(y.employeeName));

    const baseConf = new Map(base.conflicts.map((c) => [`${c.processId ?? ""}|${toDateKeyUTC(c.date)}`, c]));
    const compConf = new Map(compare.conflicts.map((c) => [`${c.processId ?? ""}|${toDateKeyUTC(c.date)}`, c]));
    const allKeys = new Set([...baseConf.keys(), ...compConf.keys()]);
    const changedConflicts: RosterDiff["changedConflicts"] = [];
    for (const k of allKeys) {
      const b = baseConf.get(k);
      const c = compConf.get(k);
      const before = b ? `${b.severity}:${b.status}:${b.reason}` : "none";
      const after = c ? `${c.severity}:${c.status}:${c.reason}` : "none";
      if (before !== after) {
        const ref = c ?? b!;
        changedConflicts.push({
          date: toDateKeyUTC(ref.date),
          processName: ref.process?.name ?? ref.processId ?? "—",
          brandName: ref.brand?.name ?? ref.brandId ?? "—",
          before,
          after,
        });
      }
    }
    changedConflicts.sort((x, y) => x.date.localeCompare(y.date));

    return { ok: true, data: { added, removed, changedConflicts } };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to compare rosters" };
  }
}
