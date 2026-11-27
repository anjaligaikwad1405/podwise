import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  roster: { findUnique: vi.fn(), update: vi.fn() },
  process: { findUnique: vi.fn(), findMany: vi.fn() },
  rosterAssignment: { create: vi.fn(), delete: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
  rosterConflict: { deleteMany: vi.fn(), createMany: vi.fn() },
  auditLog: { create: vi.fn() },
  employee: { findMany: vi.fn() },
  brand: { findMany: vi.fn() },
  workingRule: { findMany: vi.fn() },
  coverageRequirement: { findMany: vi.fn() },
  employeeBrandAssignment: { findMany: vi.fn() },
  employeeProcessAssignment: { findMany: vi.fn() },
  weeklyOff: { findMany: vi.fn() },
  employeeAvailability: { findMany: vi.fn() },
  publicHoliday: { findMany: vi.fn() },
  leaveRequest: { findMany: vi.fn() },
  compOff: { findMany: vi.fn() },
  $transaction: vi.fn(async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)),
}));
const requirePermissionMock = vi.hoisted(() => vi.fn());
const consumeRateLimitMock = vi.hoisted(() => vi.fn());
const revalidatePathMock = vi.hoisted(() => vi.fn());
const revalidateRosterMock = vi.hoisted(() => vi.fn());
const generateRosterMock = vi.hoisted(() => vi.fn());
const getEligibleCandidatesMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/access", () => ({
  requirePermission: requirePermissionMock,
  actionErrorFromAuth: (e: unknown) => {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "AUTH_REQUIRED") return { ok: false, error: "Authentication required." };
    if (msg === "FORBIDDEN") return { ok: false, error: "You do not have permission to perform this action." };
    return null;
  },
}));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: consumeRateLimitMock }));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/scheduling/generator", () => ({
  generateRoster: generateRosterMock,
  revalidateRoster: revalidateRosterMock,
  getEligibleCandidates: getEligibleCandidatesMock,
}));

import { addManualAssignment, deleteAssignment, regenerateRoster, revalidateRosterAction, setRosterStatus } from "./rosters";

const actor = { id: "u1", name: "Admin", email: "a@b.com", role: "ADMIN" as const };

function mockBuildSchedulerInputEmpty() {
  prismaMock.employee.findMany.mockResolvedValue([]);
  prismaMock.brand.findMany.mockResolvedValue([]);
  prismaMock.process.findMany.mockResolvedValue([]);
  prismaMock.workingRule.findMany.mockResolvedValue([]);
  prismaMock.coverageRequirement.findMany.mockResolvedValue([]);
  prismaMock.employeeBrandAssignment.findMany.mockResolvedValue([]);
  prismaMock.employeeProcessAssignment.findMany.mockResolvedValue([]);
  prismaMock.weeklyOff.findMany.mockResolvedValue([]);
  prismaMock.employeeAvailability.findMany.mockResolvedValue([]);
  prismaMock.publicHoliday.findMany.mockResolvedValue([]);
  prismaMock.leaveRequest.findMany.mockResolvedValue([]);
  prismaMock.compOff.findMany.mockResolvedValue([]);
}

describe("roster safeguards (Phase 2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermissionMock.mockResolvedValue(actor);
    consumeRateLimitMock.mockResolvedValue({ allowed: true });
    prismaMock.auditLog.create.mockResolvedValue({});
    prismaMock.roster.update.mockResolvedValue({});
    prismaMock.rosterAssignment.findMany.mockResolvedValue([]);
    prismaMock.rosterAssignment.deleteMany.mockResolvedValue({});
    prismaMock.rosterAssignment.createMany.mockResolvedValue({});
    prismaMock.rosterConflict.deleteMany.mockResolvedValue({});
    prismaMock.rosterConflict.createMany.mockResolvedValue({});
    prismaMock.$transaction.mockImplementation(async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock));
  });

  it("20. published roster protection: regenerate is blocked", async () => {
    prismaMock.roster.findUnique.mockResolvedValue({ id: "r1", status: "PUBLISHED", month: 12, year: 2026, assignments: [], _count: { conflicts: 0 } });
    const res = await regenerateRoster("r1");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("Published rosters cannot be regenerated");
  });

  it("20. published roster protection: revalidate in place is blocked", async () => {
    prismaMock.roster.findUnique.mockResolvedValue({ id: "r1", status: "PUBLISHED", month: 12, year: 2026, assignments: [], conflicts: [] });
    const res = await revalidateRosterAction("r1");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("Published rosters cannot be revalidated");
  });

  it("20. published roster protection: manual add is blocked", async () => {
    prismaMock.roster.findUnique.mockResolvedValue({ id: "r1", status: "PUBLISHED", assignments: [] });
    prismaMock.process.findUnique.mockResolvedValue({ id: "p1", brandId: "b1" });
    const fd = new FormData();
    fd.set("rosterId", "r1");
    fd.set("employeeId", "e1");
    fd.set("processId", "p1");
    fd.set("date", "2026-12-01");
    const res = await addManualAssignment(fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("Published rosters cannot be modified");
  });

  it("20. published roster protection: delete is blocked", async () => {
    prismaMock.roster.findUnique.mockResolvedValue({ status: "PUBLISHED" });
    const fd = new FormData();
    fd.set("assignmentId", "a1");
    fd.set("rosterId", "r1");
    const res = await deleteAssignment(fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("Published rosters cannot be modified");
  });

  it("16. manual override requires a reason", async () => {
    const fd = new FormData();
    fd.set("rosterId", "r1");
    fd.set("employeeId", "e1");
    fd.set("processId", "p1");
    fd.set("date", "2026-12-01");
    fd.set("override", "true");
    const res = await addManualAssignment(fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("Override reason is required");
  });

  it("publish revalidates and blocks when unresolved conflicts exist", async () => {
    mockBuildSchedulerInputEmpty();
    prismaMock.roster.findUnique.mockResolvedValue({ id: "r1", status: "GENERATED", month: 12, year: 2026, assignments: [], conflicts: [] });
    revalidateRosterMock.mockReturnValue({ status: "INVALID", assignments: [], conflicts: [{ id: "c1" }], summary: { totalAssignments: 0, totalConflicts: 1, unresolvedConflicts: 1 } });
    const fd = new FormData();
    fd.set("rosterId", "r1");
    fd.set("status", "PUBLISHED");
    const res = await setRosterStatus(fd);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("Cannot publish");
  });

  it("17. manual override with reason creates assignment and records OVERRIDE audit", async () => {
    mockBuildSchedulerInputEmpty();
    prismaMock.roster.findUnique
      .mockResolvedValueOnce({ id: "r1", status: "DRAFT", month: 12, year: 2026, assignments: [] }) // addManualAssignment roster lookup
      .mockResolvedValueOnce({ id: "r1", status: "DRAFT", month: 12, year: 2026, assignments: [] }); // revalidation lookup
    prismaMock.process.findUnique.mockResolvedValue({ id: "p1", brandId: "b1" });
    getEligibleCandidatesMock.mockReturnValue({ eligible: [], excluded: [{ employeeId: "e1", reasons: ["Approved leave"] }] });
    prismaMock.rosterAssignment.create.mockResolvedValue({ id: "a1" });
    revalidateRosterMock.mockReturnValue({ status: "INVALID", assignments: [], conflicts: [], summary: { totalAssignments: 1, totalConflicts: 0, unresolvedConflicts: 0 } });

    const fd = new FormData();
    fd.set("rosterId", "r1");
    fd.set("employeeId", "e1");
    fd.set("processId", "p1");
    fd.set("date", "2026-12-01");
    fd.set("override", "true");
    fd.set("overrideReason", "Manager approved emergency coverage");

    const res = await addManualAssignment(fd);
    expect(res.ok).toBe(true);
    expect(prismaMock.rosterAssignment.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        source: "MANUAL",
        notes: expect.stringContaining("MANAGER_OVERRIDE: Manager approved emergency coverage"),
      }),
    }));
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: "OVERRIDE",
        entity: "RosterAssignment",
      }),
    }));
  });
});
