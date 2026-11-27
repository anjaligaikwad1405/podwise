import { describe, expect, it } from "vitest";
import { generateRoster, getEligibleCandidates, revalidateRoster } from "./generator";
import type { SchedulerInput } from "./types";

function baseInput(overrides: Partial<SchedulerInput> = {}): SchedulerInput {
  return {
    month: 12,
    year: 2026,
    employees: [
      { id: "e1", name: "Alex One", status: "ACTIVE" },
      { id: "e2", name: "Blair Two", status: "ACTIVE" },
    ],
    brands: [{ id: "b1", name: "Brand One" }],
    processes: [{ id: "p1", brandId: "b1", name: "Process One", isActive: true }],
    workingRules: [{ processId: "p1", dayOfWeek: "TUESDAY", isWorkingDay: true }],
    coverageRequirements: [{ brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 1, isActive: true }],
    brandAssignments: [
      { employeeId: "e1", brandId: "b1", status: "ACTIVE" },
      { employeeId: "e2", brandId: "b1", status: "ACTIVE" },
    ],
    processAssignments: [
      { employeeId: "e1", processId: "p1", status: "ACTIVE" },
      { employeeId: "e2", processId: "p1", status: "ACTIVE" },
    ],
    weeklyOffs: [],
    availability: [],
    publicHolidays: [],
    leaves: [],
    compOffs: [],
    ...overrides,
  };
}

describe("scheduling compliance (DataStraw Phase 2)", () => {
  it("1. single-resource brand with available employee produces valid coverage", () => {
    const input = baseInput({
      employees: [{ id: "solo", name: "Solo Employee", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "solo", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "solo", processId: "p1", status: "ACTIVE" }],
    });
    const result = generateRoster(input);
    const tuesdays = result.assignments.filter((a) => a.date.startsWith("2026-12-") && ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22", "2026-12-29"].includes(a.date));
    expect(tuesdays).toHaveLength(5);
    expect(result.summary.unresolvedConflicts).toBe(0);
    expect(result.status).toBe("GENERATED");
  });

  it("2. single-resource brand unavailable on required day reports understaffing honestly", () => {
    const input = baseInput({
      employees: [{ id: "solo", name: "Solo Employee", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "solo", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "solo", processId: "p1", status: "ACTIVE" }],
      leaves: [{ employeeId: "solo", status: "APPROVED", startDate: "2026-12-08", endDate: "2026-12-08" }],
    });
    const result = generateRoster(input);
    expect(result.assignments.find((a) => a.date === "2026-12-08")).toBeUndefined();
    const conflict = result.conflicts.find((c) => c.date === "2026-12-08" && c.processId === "p1");
    expect(conflict).toBeDefined();
    expect(conflict?.requiredCount).toBe(1);
    expect(conflict?.availableCount).toBe(0);
    expect(conflict?.severity).toBe("CRITICAL");
    expect(conflict?.status).toBe("UNRESOLVED");
    expect(result.status).toBe("INVALID");
  });

  it("3. multi-resource brand with adequate staffing fills required coverage", () => {
    const input = baseInput({
      coverageRequirements: [{ brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 2, isActive: true }],
    });
    const result = generateRoster(input);
    for (const d of ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22", "2026-12-29"]) {
      const day = result.assignments.filter((a) => a.date === d && a.processId === "p1");
      expect(day).toHaveLength(2);
    }
    expect(result.summary.unresolvedConflicts).toBe(0);
  });

  it("4. different operating schedules across brands do not interfere", () => {
    const input = baseInput({
      brands: [
        { id: "b1", name: "Brand Weekday" },
        { id: "b2", name: "Brand Weekend" },
      ],
      processes: [
        { id: "p1", brandId: "b1", name: "Weekday Process", isActive: true },
        { id: "p2", brandId: "b2", name: "Weekend Process", isActive: true },
      ],
      workingRules: [
        { processId: "p1", dayOfWeek: "TUESDAY", isWorkingDay: true },
        { processId: "p2", dayOfWeek: "SATURDAY", isWorkingDay: true },
      ],
      coverageRequirements: [
        { brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 1, isActive: true },
        { brandId: "b2", processId: "p2", dayOfWeek: "SATURDAY", minEmployees: 1, isActive: true },
      ],
      brandAssignments: [
        { employeeId: "e1", brandId: "b1", status: "ACTIVE" },
        { employeeId: "e2", brandId: "b2", status: "ACTIVE" },
      ],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e2", processId: "p2", status: "ACTIVE" },
      ],
    });
    const result = generateRoster(input);
    expect(result.assignments.every((a) => (a.processId === "p1" ? a.date.endsWith("-01") || a.date.endsWith("-08") || a.date.endsWith("-15") || a.date.endsWith("-22") || a.date.endsWith("-29") : true))).toBe(true);
    expect(result.assignments.some((a) => a.processId === "p2" && a.date === "2026-12-05")).toBe(true); // Saturday
    expect(result.assignments.some((a) => a.processId === "p1" && a.date === "2026-12-05")).toBe(false);
    expect(result.summary.unresolvedConflicts).toBe(0);
  });

  it("5. different operating schedules across processes in same brand are respected", () => {
    const input = baseInput({
      processes: [
        { id: "p1", brandId: "b1", name: "Tue Process", isActive: true },
        { id: "p2", brandId: "b1", name: "Wed Process", isActive: true },
      ],
      workingRules: [
        { processId: "p1", dayOfWeek: "TUESDAY", isWorkingDay: true },
        { processId: "p2", dayOfWeek: "WEDNESDAY", isWorkingDay: true },
      ],
      coverageRequirements: [
        { brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 1, isActive: true },
        { brandId: "b1", processId: "p2", dayOfWeek: "WEDNESDAY", minEmployees: 1, isActive: true },
      ],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e2", processId: "p2", status: "ACTIVE" },
      ],
    });
    const result = generateRoster(input);
    expect(result.assignments.some((a) => a.processId === "p1" && a.date === "2026-12-01")).toBe(true);
    expect(result.assignments.some((a) => a.processId === "p2" && a.date === "2026-12-02")).toBe(true);
    expect(result.assignments.some((a) => a.processId === "p1" && a.date === "2026-12-02")).toBe(false);
    expect(result.assignments.some((a) => a.processId === "p2" && a.date === "2026-12-01")).toBe(false);
  });

  it("6. employee eligible for multiple processes is not double-booked on same day", () => {
    const input = baseInput({
      processes: [
        { id: "p1", brandId: "b1", name: "P1", isActive: true },
        { id: "p2", brandId: "b1", name: "P2", isActive: true },
      ],
      workingRules: [
        { processId: "p1", dayOfWeek: "TUESDAY", isWorkingDay: true },
        { processId: "p2", dayOfWeek: "TUESDAY", isWorkingDay: true },
      ],
      coverageRequirements: [
        { brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 1, isActive: true },
        { brandId: "b1", processId: "p2", dayOfWeek: "TUESDAY", minEmployees: 1, isActive: true },
      ],
      employees: [{ id: "e1", name: "Multi", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e1", processId: "p2", status: "ACTIVE" },
      ],
    });
    const result = generateRoster(input);
    const day = result.assignments.filter((a) => a.date === "2026-12-01");
    expect(day).toHaveLength(1);
    expect(result.conflicts.some((c) => c.date === "2026-12-01" && c.reason.includes("Insufficient staffing"))).toBe(true);
  });

  it("7. employee unavailable on required operating day causes gap/conflict", () => {
    const input = baseInput({
      employees: [{ id: "e1", name: "Solo", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "e1", processId: "p1", status: "ACTIVE" }],
      availability: [{ employeeId: "e1", date: "2026-12-01", isAvailable: false }],
    });
    const result = generateRoster(input);
    expect(result.assignments.find((a) => a.date === "2026-12-01")).toBeUndefined();
    expect(result.conflicts.some((c) => c.date === "2026-12-01" && c.availableCount === 0)).toBe(true);
  });

  it("8. approved leave excludes employee and may create understaffing", () => {
    const input = baseInput({
      employees: [{ id: "e1", name: "Solo", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "e1", processId: "p1", status: "ACTIVE" }],
      leaves: [{ employeeId: "e1", status: "APPROVED", startDate: "2026-12-01", endDate: "2026-12-01" }],
    });
    const result = generateRoster(input);
    expect(result.assignments.find((a) => a.date === "2026-12-01")).toBeUndefined();
    expect(result.summary.unresolvedConflicts).toBeGreaterThan(0);
  });

  it("9. pending leave does NOT exclude employee", () => {
    const input = baseInput({
      employees: [{ id: "e1", name: "Solo", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "e1", processId: "p1", status: "ACTIVE" }],
      leaves: [{ employeeId: "e1", status: "PENDING", startDate: "2026-12-01", endDate: "2026-12-01" }],
    });
    const result = generateRoster(input);
    expect(result.assignments.find((a) => a.date === "2026-12-01" && a.employeeId === "e1")).toBeDefined();
    expect(result.conflicts.find((c) => c.date === "2026-12-01")).toBeUndefined();
  });

  it("10. inactive employee is excluded from normal scheduling", () => {
    const input = baseInput({
      employees: [
        { id: "e1", name: "Inactive", status: "INACTIVE" },
        { id: "e2", name: "Active", status: "ACTIVE" },
      ],
      brandAssignments: [
        { employeeId: "e1", brandId: "b1", status: "ACTIVE" },
        { employeeId: "e2", brandId: "b1", status: "ACTIVE" },
      ],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e2", processId: "p1", status: "ACTIVE" },
      ],
    });
    const result = generateRoster(input);
    expect(result.assignments.every((a) => a.employeeId === "e2")).toBe(true);
  });

  it("11. weekly-off restrictions are respected", () => {
    const input = baseInput({
      employees: [{ id: "e1", name: "Solo", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "e1", processId: "p1", status: "ACTIVE" }],
      weeklyOffs: [{ employeeId: "e1", dayOfWeek: "TUESDAY", isActive: true }],
    });
    const result = generateRoster(input);
    expect(result.assignments.filter((a) => a.processId === "p1")).toHaveLength(0);
    expect(result.summary.unresolvedConflicts).toBeGreaterThan(0);
  });

  it("12. same-day double-booking is prevented", () => {
    const input = baseInput({
      processes: [
        { id: "p1", brandId: "b1", name: "P1", isActive: true },
        { id: "p2", brandId: "b1", name: "P2", isActive: true },
      ],
      workingRules: [
        { processId: "p1", dayOfWeek: "TUESDAY", isWorkingDay: true },
        { processId: "p2", dayOfWeek: "TUESDAY", isWorkingDay: true },
      ],
      coverageRequirements: [
        { brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 1, isActive: true },
        { brandId: "b1", processId: "p2", dayOfWeek: "TUESDAY", minEmployees: 1, isActive: true },
      ],
      employees: [
        { id: "e1", name: "A", status: "ACTIVE" },
        { id: "e2", name: "B", status: "ACTIVE" },
      ],
      brandAssignments: [
        { employeeId: "e1", brandId: "b1", status: "ACTIVE" },
        { employeeId: "e2", brandId: "b1", status: "ACTIVE" },
      ],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e1", processId: "p2", status: "ACTIVE" },
        { employeeId: "e2", processId: "p1", status: "ACTIVE" },
        { employeeId: "e2", processId: "p2", status: "ACTIVE" },
      ],
    });
    const result = generateRoster(input);
    for (const d of ["2026-12-01", "2026-12-08"]) {
      const byEmp = new Map<string, number>();
      for (const a of result.assignments.filter((x) => x.date === d)) byEmp.set(a.employeeId, (byEmp.get(a.employeeId) ?? 0) + 1);
      for (const count of byEmp.values()) expect(count).toBe(1);
    }
  });

  it("13. revalidation flags conflicting manual assignments", () => {
    const input = baseInput();
    const result = revalidateRoster(input, [
      { employeeId: "e1", brandId: "b1", processId: "p1", date: "2026-12-01", source: "MANUAL" },
      { employeeId: "e1", brandId: "b1", processId: "p1", date: "2026-12-01", source: "MANUAL" },
    ]);
    expect(result.summary.unresolvedConflicts).toBeGreaterThan(0);
    expect(result.conflicts.some((c) => c.reason.toLowerCase().includes("double"))).toBe(true);
  });

  it("14. insufficient eligible workforce produces unfilled staffing conflict", () => {
    const input = baseInput({
      coverageRequirements: [{ brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 3, isActive: true }],
    });
    const result = generateRoster(input);
    const c = result.conflicts.find((x) => x.date === "2026-12-01");
    expect(c?.requiredCount).toBe(3);
    expect(c?.availableCount).toBe(2);
    expect(result.status).toBe("INVALID");
  });

  it("15. unfilled staffing requirements remain visible and honest", () => {
    const input = baseInput({
      employees: [{ id: "e1", name: "Solo", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "e1", processId: "p1", status: "ACTIVE" }],
      coverageRequirements: [{ brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 2, isActive: true }],
    });
    const result = generateRoster(input);
    expect(result.status).toBe("INVALID");
    expect(result.summary.unresolvedConflicts).toBeGreaterThan(0);
    expect(result.conflicts.every((c) => c.requiredCount === 2 && c.availableCount === 1)).toBe(true);
  });

  it("backup recommendations include exclusion explanations and do not fabricate coverage", () => {
    const input = baseInput({
      employees: [{ id: "solo", name: "Solo Employee", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "solo", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "solo", processId: "p1", status: "ACTIVE" }],
      leaves: [{ employeeId: "solo", status: "APPROVED", startDate: "2026-12-01", endDate: "2026-12-01" }],
    });
    const result = generateRoster(input);
    const conflict = result.conflicts.find((c) => c.date === "2026-12-01");
    expect(conflict?.suggestions.join(" ")).toContain("Solo Employee");
    expect(conflict?.suggestions.join(" ").toLowerCase()).toContain("no fully eligible replacement");
    expect(result.assignments.some((a) => a.date === "2026-12-01")).toBe(false);
  });

  it("18/19. scenario comparison baseline vs scenario yields deterministic delta (isolation smoke)", async () => {
    const { runWhatIf } = await import("../scenarios/whatif");
    const input = baseInput({
      employees: [{ id: "e1", name: "Solo", status: "ACTIVE" }],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [{ employeeId: "e1", processId: "p1", status: "ACTIVE" }],
    });
    const result = runWhatIf(input, {
      extraUnavailability: [{ employeeId: "e1", date: "2026-12-01" }],
    });
    expect(result.scenario.summary.totalAssignments).toBeLessThan(result.baseline.summary.totalAssignments);
    expect(result.scenario.summary.unresolvedConflicts).toBeGreaterThan(result.baseline.summary.unresolvedConflicts);
    expect(input.availability).toHaveLength(0); // isolation
  });

  it("eligible candidates exposes exclusion reasons for backup decisions", () => {
    const input = baseInput({
      leaves: [{ employeeId: "e1", status: "APPROVED", startDate: "2026-12-01", endDate: "2026-12-01" }],
    });
    const candidates = getEligibleCandidates(input, "2026-12-01", "p1");
    expect(candidates.eligible.some((c) => c.employeeId === "e2")).toBe(true);
    const excluded = candidates.excluded.find((c) => c.employeeId === "e1");
    expect(excluded?.reasons.join(" ").toLowerCase()).toContain("approved leave");
  });
});
