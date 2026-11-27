"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { buildSchedulerInput } from "./rosters";
import { applyMutations, runWhatIf, type ScenarioMutation, type ScenarioRunResult } from "@/lib/scenarios/whatif";
import { generateRoster } from "@/lib/scheduling/generator";
import { actionErrorFromAuth, requirePermission } from "@/lib/access";
import { consumeRateLimit } from "@/lib/rate-limit";

export type { ScenarioMutation, ScenarioRunResult, ScenarioDelta } from "@/lib/scenarios/whatif";

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string };

export async function getScenarioContext(month: number, year: number): Promise<ActionResult<{
  employees: { id: string; name: string; status: string }[];
  processes: { id: string; name: string; brandName: string }[];
  brands: { id: string; name: string }[];
}>> {
  try {
    await requirePermission("scenarios:view");
    const input = await buildSchedulerInput(month, year);
    const brandName = new Map(input.brands.map((b) => [b.id, b.name]));
    return {
      ok: true,
      data: {
        employees: input.employees.map((e) => ({ id: e.id, name: e.name, status: e.status })),
        processes: input.processes.filter((p) => p.isActive).map((p) => ({ id: p.id, name: p.name, brandName: brandName.get(p.brandId) ?? p.brandId })),
        brands: input.brands.map((b) => ({ id: b.id, name: b.name })),
      },
    };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to load scenario context" };
  }
}

export async function runWhatIfScenario(month: number, year: number, mutation: ScenarioMutation): Promise<ActionResult<ScenarioRunResult>> {
  try {
    await requirePermission("scenarios:manage");
    if (!Number.isInteger(month) || month < 1 || month > 12) return { ok: false, error: "Invalid month" };
    if (!Number.isInteger(year) || year < 2020 || year > 2100) return { ok: false, error: "Invalid year" };
    const input = await buildSchedulerInput(month, year);
    return { ok: true, data: runWhatIf(input, mutation) };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    return { ok: false, error: "Failed to run scenario" };
  }
}

export async function persistScenarioAsDraftRoster(
  month: number, year: number, name: string, mutation: ScenarioMutation,
): Promise<ActionResult<{ rosterId: string }>> {
  try {
    const actor = await requirePermission("scenarios:apply");
    const limit = await consumeRateLimit("scenario-apply", actor.id, 20, 15 * 60 * 1000);
    if (!limit.allowed) return { ok: false, error: `Too many scenario applications. Try again in ${limit.retryAfterSeconds} seconds.` };
    const trimmed = name.trim();
    if (!trimmed) return { ok: false, error: "Roster name is required" };
    const input = await buildSchedulerInput(month, year);
    const result = generateRoster(applyMutations(input, mutation));
    const roster = await prisma.roster.create({ data: { name: trimmed, month, year, status: "DRAFT" } });
    await prisma.$transaction(async (tx) => {
      if (result.assignments.length > 0) {
        await tx.rosterAssignment.createMany({
          data: result.assignments.map((a) => ({
            rosterId: roster.id, employeeId: a.employeeId, brandId: a.brandId, processId: a.processId, podId: a.podId ?? null,
            date: new Date(`${a.date}T00:00:00.000Z`), source: a.source,
          })),
        });
      }
      if (result.conflicts.length > 0) {
        await tx.rosterConflict.createMany({
          data: result.conflicts.map((c) => ({
            rosterId: roster.id, brandId: c.brandId, processId: c.processId, employeeId: c.employeeId ?? null,
            date: new Date(`${c.date}T00:00:00.000Z`), severity: c.severity, status: c.status, reason: c.reason,
            requiredCount: c.requiredCount ?? null, availableCount: c.availableCount ?? null, suggestions: c.suggestions,
          })),
        });
      }
      await tx.roster.update({ where: { id: roster.id }, data: { status: "DRAFT", generatedAt: new Date() } });
      await tx.auditLog.create({
        data: {
          rosterId: roster.id,
          action: "SCENARIO_PERSIST",
          actor: actor.id,
          userId: actor.id === "local-system" || actor.id === "system" ? null : actor.id,
          userRole: actor.role,
          entity: "Roster",
          entityId: roster.id,
          after: { month, year, mutation, persistedStatus: "DRAFT", computedStatus: result.status, assignments: result.summary.totalAssignments, conflicts: result.summary.unresolvedConflicts, _actor: { id: actor.id, name: actor.name, role: actor.role } } as Prisma.InputJsonValue,
        },
      });
    });
    revalidatePath("/rosters");
    revalidatePath("/scenarios");
    return { ok: true, data: { rosterId: roster.id } };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "A roster with this name/month/year already exists" };
    return { ok: false, error: "Failed to persist scenario roster" };
  }
}
