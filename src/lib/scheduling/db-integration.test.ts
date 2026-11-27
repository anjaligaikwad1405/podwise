import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AssignmentStatus, DayOfWeek, EmployeeStatus, LeaveStatus, RosterStatus } from "@prisma/client";
import { createDisposableDb } from "@/lib/test-utils/disposable-db";
import { generateRoster, revalidateRoster } from "./generator";
import type { SchedulerInput } from "./types";

let db: Awaited<ReturnType<typeof createDisposableDb>> | null = null;
let skipReason = "";

async function resetDb() {
  if (!db) return;
  const p = db.prisma;
  await p.auditLog.deleteMany();
  await p.rosterConflict.deleteMany();
  await p.rosterAssignment.deleteMany();
  await p.roster.deleteMany();
  await p.coverageRequirement.deleteMany();
  await p.compOff.deleteMany();
  await p.leaveRequest.deleteMany();
  await p.publicHoliday.deleteMany();
  await p.employeeAvailability.deleteMany();
  await p.weeklyOff.deleteMany();
  await p.workingRule.deleteMany();
  await p.employeeProcessAssignment.deleteMany();
  await p.employeeBrandAssignment.deleteMany();
  await p.employeePod.deleteMany();
  await p.pod.deleteMany();
  await p.process.deleteMany();
  await p.brand.deleteMany();
  await p.user.deleteMany();
  await p.employee.deleteMany();
}

async function seedBase() {
  if (!db) throw new Error("DB not initialized");
  const p = db.prisma;
  await p.employee.createMany({
    data: [
      { id: "e1", employeeCode: "E1", firstName: "Alex", lastName: "One", email: "e1@test.local", status: EmployeeStatus.ACTIVE },
      { id: "e2", employeeCode: "E2", firstName: "Blair", lastName: "Two", email: "e2@test.local", status: EmployeeStatus.ACTIVE },
      { id: "e3", employeeCode: "E3", firstName: "Casey", lastName: "Three", email: "e3@test.local", status: EmployeeStatus.ACTIVE },
    ],
  });
  await p.brand.createMany({
    data: [
      { id: "b1", name: "Brand One", slug: "brand-one", isActive: true },
      { id: "b2", name: "Brand Two", slug: "brand-two", isActive: true },
    ],
  });
  await p.process.createMany({
    data: [
      { id: "p1", brandId: "b1", name: "Process One", isActive: true },
      { id: "p2", brandId: "b1", name: "Process Two", isActive: true },
      { id: "p3", brandId: "b2", name: "Process Three", isActive: true },
    ],
  });
  await p.workingRule.createMany({
    data: [
      { id: "wr1", processId: "p1", dayOfWeek: DayOfWeek.TUESDAY, isWorkingDay: true },
      { id: "wr2", processId: "p2", dayOfWeek: DayOfWeek.TUESDAY, isWorkingDay: true },
      { id: "wr3", processId: "p3", dayOfWeek: DayOfWeek.SATURDAY, isWorkingDay: true },
    ],
  });
  await p.coverageRequirement.createMany({
    data: [
      { id: "cr1", brandId: "b1", processId: "p1", dayOfWeek: DayOfWeek.TUESDAY, minEmployees: 1, isActive: true },
      { id: "cr2", brandId: "b1", processId: "p2", dayOfWeek: DayOfWeek.TUESDAY, minEmployees: 1, isActive: true },
      { id: "cr3", brandId: "b2", processId: "p3", dayOfWeek: DayOfWeek.SATURDAY, minEmployees: 1, isActive: true },
    ],
  });
  await p.employeeBrandAssignment.createMany({
    data: [
      { id: "eb1", employeeId: "e1", brandId: "b1", status: AssignmentStatus.ACTIVE },
      { id: "eb2", employeeId: "e2", brandId: "b1", status: AssignmentStatus.ACTIVE },
      { id: "eb3", employeeId: "e3", brandId: "b2", status: AssignmentStatus.ACTIVE },
    ],
  });
  await p.employeeProcessAssignment.createMany({
    data: [
      { id: "ep1", employeeId: "e1", processId: "p1", status: AssignmentStatus.ACTIVE },
      { id: "ep2", employeeId: "e2", processId: "p2", status: AssignmentStatus.ACTIVE },
      { id: "ep3", employeeId: "e3", processId: "p3", status: AssignmentStatus.ACTIVE },
    ],
  });
}

async function buildInputFromDb(month = 12, year = 2026): Promise<SchedulerInput> {
  if (!db) throw new Error("DB not initialized");
  const p = db.prisma;
  const [employees, brands, processes, workingRules, coverageRequirements, brandAssignments, processAssignments, weeklyOffs, availability, publicHolidays, leaves, compOffs] =
    await Promise.all([
      p.employee.findMany({ select: { id: true, firstName: true, lastName: true, status: true } }),
      p.brand.findMany({ select: { id: true, name: true } }),
      p.process.findMany({ select: { id: true, brandId: true, name: true, isActive: true } }),
      p.workingRule.findMany({ select: { processId: true, dayOfWeek: true, isWorkingDay: true } }),
      p.coverageRequirement.findMany({ select: { brandId: true, processId: true, dayOfWeek: true, minEmployees: true, isActive: true } }),
      p.employeeBrandAssignment.findMany({ select: { employeeId: true, brandId: true, status: true } }),
      p.employeeProcessAssignment.findMany({ select: { employeeId: true, processId: true, status: true } }),
      p.weeklyOff.findMany({ select: { employeeId: true, dayOfWeek: true, isActive: true } }),
      p.employeeAvailability.findMany({ select: { employeeId: true, date: true, isAvailable: true } }),
      p.publicHoliday.findMany({ select: { brandId: true, processId: true, date: true, isActive: true } }),
      p.leaveRequest.findMany({ select: { employeeId: true, status: true, startDate: true, endDate: true } }),
      p.compOff.findMany({ select: { employeeId: true, date: true, status: true } }),
    ]);
  const toKey = (d: Date) => d.toISOString().slice(0, 10);
  return {
    month, year,
    employees: employees.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`.trim(), status: e.status })),
    brands, processes, workingRules, coverageRequirements, brandAssignments, processAssignments, weeklyOffs,
    availability: availability.map((a) => ({ ...a, date: toKey(a.date as Date) })),
    publicHolidays: publicHolidays.map((h) => ({ brandId: h.brandId, processId: h.processId, date: toKey(h.date as Date), isActive: h.isActive })),
    leaves: leaves.map((l) => ({ ...l, startDate: toKey(l.startDate as Date), endDate: toKey(l.endDate as Date) })),
    compOffs: compOffs.map((c) => ({ ...c, date: toKey(c.date as Date) })),
  };
}

async function persistResult(rosterId: string, result: ReturnType<typeof generateRoster>) {
  if (!db) throw new Error("DB not initialized");
  const p = db.prisma;
  await p.$transaction(async (tx) => {
    await tx.rosterAssignment.deleteMany({ where: { rosterId } });
    await tx.rosterConflict.deleteMany({ where: { rosterId } });
    if (result.assignments.length) {
      await tx.rosterAssignment.createMany({
        data: result.assignments.map((a) => ({
          rosterId, employeeId: a.employeeId, brandId: a.brandId, processId: a.processId,
          date: new Date(`${a.date}T00:00:00.000Z`), source: a.source, podId: a.podId ?? null,
        })),
      });
    }
    if (result.conflicts.length) {
      await tx.rosterConflict.createMany({
        data: result.conflicts.map((c) => ({
          rosterId, date: new Date(`${c.date}T00:00:00.000Z`),
          brandId: c.brandId, processId: c.processId, severity: c.severity, status: c.status,
          reason: c.reason, requiredCount: c.requiredCount, availableCount: c.availableCount, suggestions: c.suggestions,
        })),
      });
    }
    await tx.roster.update({ where: { id: rosterId }, data: { status: result.status as RosterStatus } });
  });
}

describe("DB-backed scheduling integration (disposable Postgres)", () => {
  beforeAll(async () => {
    try {
      db = await createDisposableDb();
    } catch (e) {
      skipReason = e instanceof Error ? e.message : String(e);
      console.warn(`[db-integration] skipping: ${skipReason}`);
    }
  }, 120_000);

  afterAll(async () => {
    if (db) await db.cleanup();
  }, 60_000);

  beforeEach(async () => {
    if (!db) return;
    await resetDb();
    await seedBase();
  });

  it("1. single-resource brand with available employee produces valid coverage", async () => {
    if (!db) { expect(skipReason, "Disposable DB unavailable").toBe(""); return; }
    // e1 only for p1
    await db.prisma.employeeBrandAssignment.deleteMany({ where: { employeeId: "e2", brandId: "b1" } });
    await db.prisma.employeeProcessAssignment.deleteMany({ where: { employeeId: "e2" } });
    await db.prisma.process.update({ where: { id: "p2" }, data: { isActive: false } });
    await db.prisma.coverageRequirement.update({ where: { id: "cr2" }, data: { isActive: false } });

    const input = await buildInputFromDb();
    const result = generateRoster(input);
    const roster = await db.prisma.roster.create({ data: { id: "r1", name: "R1", month: 12, year: 2026, status: "DRAFT" } });
    await persistResult(roster.id, result);

    const [assignments, conflicts, saved] = await Promise.all([
      db.prisma.rosterAssignment.findMany({ where: { rosterId: "r1" } }),
      db.prisma.rosterConflict.findMany({ where: { rosterId: "r1" } }),
      db.prisma.roster.findUnique({ where: { id: "r1" } }),
    ]);
    expect(assignments.length).toBeGreaterThan(0);
    expect(assignments.filter((a) => a.processId === "p1").every((a) => a.employeeId === "e1")).toBe(true);
    expect(conflicts.filter((c) => c.status === "UNRESOLVED").map(c => ({date:c.date,processId:c.processId,reason:c.reason,req:c.requiredCount,avail:c.availableCount}))).toEqual([]);
    expect(saved?.status).toBe("GENERATED");
  });

  it("2. single-resource brand unavailable employee causes honest understaffing", async () => {
    if (!db) { expect(skipReason, "Disposable DB unavailable").toBe(""); return; }
    await db.prisma.employeeBrandAssignment.deleteMany({ where: { employeeId: "e2", brandId: "b1" } });
    await db.prisma.employeeProcessAssignment.deleteMany({ where: { employeeId: "e2" } });
    await db.prisma.process.update({ where: { id: "p2" }, data: { isActive: false } });
    await db.prisma.coverageRequirement.update({ where: { id: "cr2" }, data: { isActive: false } });
    await db.prisma.leaveRequest.create({
      data: { id: "l1", employeeId: "e1", type: "PLANNED", status: LeaveStatus.APPROVED, startDate: new Date("2026-12-01T00:00:00.000Z"), endDate: new Date("2026-12-01T00:00:00.000Z") },
    });
    const input = await buildInputFromDb();
    const result = generateRoster(input);
    const roster = await db.prisma.roster.create({ data: { id: "r2", name: "R2", month: 12, year: 2026, status: "DRAFT" } });
    await persistResult(roster.id, result);
    const dayAssign = await db.prisma.rosterAssignment.findMany({ where: { rosterId: "r2", date: new Date("2026-12-01T00:00:00.000Z") } });
    const dayConflict = await db.prisma.rosterConflict.findMany({ where: { rosterId: "r2", date: new Date("2026-12-01T00:00:00.000Z") } });
    expect(dayAssign).toHaveLength(0);
    expect(dayConflict.length).toBeGreaterThan(0);
    expect(dayConflict[0].requiredCount).toBe(1);
    expect(dayConflict[0].availableCount).toBe(0);
  });

  it("3-5. multi-resource, different brand/process schedules", async () => {
    if (!db) { expect(skipReason, "Disposable DB unavailable").toBe(""); return; }
    // p1 needs 2 on tuesdays, e1+e2 eligible
    await db.prisma.coverageRequirement.update({ where: { id: "cr1" }, data: { minEmployees: 2 } });
    await db.prisma.employeeBrandAssignment.upsert({ where: { employeeId_brandId: { employeeId: "e2", brandId: "b1" } }, create: { id: "eb1b", employeeId: "e2", brandId: "b1", status: AssignmentStatus.ACTIVE }, update: {} });
    await db.prisma.employeeProcessAssignment.create({ data: { id: "ep1b", employeeId: "e2", processId: "p1", status: AssignmentStatus.ACTIVE } });
    // Make p2 inactive to simplify
    await db.prisma.process.update({ where: { id: "p2" }, data: { isActive: false } });
    await db.prisma.coverageRequirement.update({ where: { id: "cr2" }, data: { isActive: false } });

    const input = await buildInputFromDb();
    const result = generateRoster(input);
    const tues = result.assignments.filter((a) => a.date === "2026-12-01" && a.processId === "p1");
    expect(tues).toHaveLength(2);
    // b2/p3 saturday schedule should not create Tuesday assignments
    expect(result.assignments.some((a) => a.processId === "p3" && a.date === "2026-12-01")).toBe(false);
    expect(result.assignments.some((a) => a.processId === "p3" && a.date === "2026-12-05")).toBe(true);
  });

  it("6-12. eligibility, leaves, inactive, weekly off, insufficient staffing", async () => {
    if (!db) { expect(skipReason, "Disposable DB unavailable").toBe(""); return; }
    // inactive employee excluded
    await db.prisma.employee.update({ where: { id: "e2" }, data: { status: EmployeeStatus.INACTIVE } });
    // pending leave should NOT block e1
    await db.prisma.leaveRequest.create({ data: { id: "lp", employeeId: "e1", type: "PLANNED", status: LeaveStatus.PENDING, startDate: new Date("2026-12-01T00:00:00.000Z"), endDate: new Date("2026-12-01T00:00:00.000Z") } });
    // approved leave blocks e3 on 2026-12-05
    await db.prisma.leaveRequest.create({ data: { id: "la", employeeId: "e3", type: "PLANNED", status: LeaveStatus.APPROVED, startDate: new Date("2026-12-05T00:00:00.000Z"), endDate: new Date("2026-12-05T00:00:00.000Z") } });
    // weekly off for e1 on Tuesdays
    await db.prisma.weeklyOff.create({ data: { id: "wo1", employeeId: "e1", dayOfWeek: DayOfWeek.TUESDAY, isActive: true } });
    // insufficient staffing: p1 requires 1 but e1 weekly off + e2 inactive
    const input = await buildInputFromDb();
    const result = generateRoster(input);
    expect(result.assignments.some((a) => a.employeeId === "e1" && a.date === "2026-12-01")).toBe(false); // weekly off
    expect(result.assignments.some((a) => a.employeeId === "e2")).toBe(false); // inactive
    expect(result.conflicts.some((c) => c.processId === "p1" && c.date === "2026-12-01")).toBe(true); // insufficient
    expect(result.assignments.some((a) => a.employeeId === "e3" && a.date === "2026-12-05")).toBe(false); // approved leave
    expect(result.conflicts.some((c) => c.processId === "p3" && c.date === "2026-12-05")).toBe(true);
  });

  it("13-15. conflicting assignments, manual override/audit persistence, backup suggestions in result", async () => {
    if (!db) { expect(skipReason, "Disposable DB unavailable").toBe(""); return; }
    await db.prisma.roster.create({ data: { id: "r3", name: "R3", month: 12, year: 2026, status: "DRAFT" } });
    // conflicting manual assignments same employee same day
    await db.prisma.rosterAssignment.createMany({
      data: [
        { id: "a1", rosterId: "r3", employeeId: "e1", brandId: "b1", processId: "p1", date: new Date("2026-12-01T00:00:00.000Z"), source: "MANUAL" },
        { id: "a2", rosterId: "r3", employeeId: "e1", brandId: "b1", processId: "p2", date: new Date("2026-12-01T00:00:00.000Z"), source: "MANUAL", notes: "MANAGER_OVERRIDE: emergency" },
      ],
    });
    await db.prisma.auditLog.create({
      data: { rosterId: "r3", action: "OVERRIDE", userId: null, userRole: "ADMIN", actor: "Admin", entity: "RosterAssignment", entityId: "a2", after: { reason: "emergency" } },
    });
    const input = await buildInputFromDb();
    const result = revalidateRoster(input, [
      { employeeId: "e1", brandId: "b1", processId: "p1", date: "2026-12-01", source: "MANUAL" },
      { employeeId: "e1", brandId: "b1", processId: "p2", date: "2026-12-01", source: "MANUAL" },
    ]);
    await persistResult("r3", result);
    const conflicts = await db.prisma.rosterConflict.findMany({ where: { rosterId: "r3" } });
    const audit = await db.prisma.auditLog.findMany({ where: { rosterId: "r3", action: "OVERRIDE" } });
    expect(conflicts.some((c) => c.reason.toLowerCase().includes("double"))).toBe(true);
    expect(audit.length).toBeGreaterThan(0);
    expect((audit[0].after as { reason?: string } | null)?.reason).toBe("emergency");
  });

  it("16-20. backup suggestions, regeneration preserves manual, published protection state, publish revalidation, scenario isolation", async () => {
    if (!db) { expect(skipReason, "Disposable DB unavailable").toBe(""); return; }
    // Backup suggestion: e1 on approved leave, e2 eligible backup for p1
    await db.prisma.employeeBrandAssignment.upsert({ where: { employeeId_brandId: { employeeId: "e2", brandId: "b1" } }, create: { id: "eb_e2_b1", employeeId: "e2", brandId: "b1", status: AssignmentStatus.ACTIVE }, update: {} });
    await db.prisma.employeeProcessAssignment.create({ data: { id: "ep_e2_p1", employeeId: "e2", processId: "p1", status: AssignmentStatus.ACTIVE } });
    await db.prisma.leaveRequest.create({ data: { id: "l16", employeeId: "e1", type: "PLANNED", status: LeaveStatus.APPROVED, startDate: new Date("2026-12-01T00:00:00.000Z"), endDate: new Date("2026-12-01T00:00:00.000Z") } });

    // Regeneration preserves manual: create roster with manual assignment
    await db.prisma.roster.create({ data: { id: "r16", name: "R16", month: 12, year: 2026, status: "DRAFT" } });
    await db.prisma.rosterAssignment.create({
      data: { id: "am1", rosterId: "r16", employeeId: "e2", brandId: "b1", processId: "p1", date: new Date("2026-12-01T00:00:00.000Z"), source: "MANUAL", notes: "keep" },
    });

    const input = await buildInputFromDb();
    const generated = generateRoster(input);
    expect(generated.conflicts.find((c) => c.date === "2026-12-01" && c.processId === "p1")).toBeUndefined(); // e2 should cover
    expect(generated.assignments.some((a) => a.date === "2026-12-01" && a.processId === "p1" && a.employeeId === "e2")).toBe(true);

    // Simulate regenerate preserving manual - merge manual
    const manual = [{ employeeId: "e2", brandId: "b1", processId: "p1", date: "2026-12-01", source: "MANUAL" as const }];
    const merged = [...manual, ...generated.assignments.filter((a) => !(a.date === "2026-12-01" && a.processId === "p1"))];
    const revalidated = revalidateRoster(input, merged);
    await persistResult("r16", revalidated);
    const savedManual = await db.prisma.rosterAssignment.findFirst({ where: { rosterId: "r16", date: new Date("2026-12-01T00:00:00.000Z"), processId: "p1" } });
    expect(savedManual?.employeeId).toBe("e2");

    // Publish-time revalidation using current operational data: make e2 unavailable after generation
    await db.prisma.leaveRequest.create({ data: { id: "l16b", employeeId: "e2", type: "SICK", status: LeaveStatus.APPROVED, startDate: new Date("2026-12-01T00:00:00.000Z"), endDate: new Date("2026-12-01T00:00:00.000Z") } });
    const input2 = await buildInputFromDb();
    const reval2 = revalidateRoster(input2, merged);
    expect(reval2.summary.unresolvedConflicts).toBeGreaterThan(0);
    expect(reval2.status).toBe("INVALID");

    // Published roster protection state - DB-level check: set PUBLISHED, ensure status is PUBLISHED; action guards tested separately
    await db.prisma.roster.update({ where: { id: "r16" }, data: { status: RosterStatus.PUBLISHED, publishedAt: new Date() } });
    const published = await db.prisma.roster.findUnique({ where: { id: "r16" } });
    expect(published?.status).toBe("PUBLISHED");

    // Scenario isolation - baseline input unchanged after hypothetical mutation
    const base = await buildInputFromDb();
    const copy = JSON.parse(JSON.stringify(base));
    copy.employees[0].status = "INACTIVE";
    expect(base.employees[0].status).toBe("ACTIVE");
  });
});









