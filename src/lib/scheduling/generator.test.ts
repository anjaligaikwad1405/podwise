import { describe, expect, it } from "vitest";
import { generateRoster, getEligibleCandidates, revalidateRoster } from "./generator";
import type { SchedulerInput } from "./types";

function baseInput(overrides: Partial<SchedulerInput> = {}): SchedulerInput {
  return {
    month: 12,
    year: 2026,
    employees: [
      { id: "e1", name: "Avery Reed", status: "ACTIVE" },
      { id: "e2", name: "Jordan Lee", status: "ACTIVE" },
      { id: "e3", name: "Maya Patel", status: "ACTIVE" },
    ],
    brands: [{ id: "b1", name: "NovaCare" }],
    processes: [{ id: "p1", brandId: "b1", name: "Patient Intake", isActive: true }],
    workingRules: [
      { processId: "p1", dayOfWeek: "MONDAY", isWorkingDay: true },
      { processId: "p1", dayOfWeek: "TUESDAY", isWorkingDay: true },
      { processId: "p1", dayOfWeek: "WEDNESDAY", isWorkingDay: true },
      { processId: "p1", dayOfWeek: "THURSDAY", isWorkingDay: true },
      { processId: "p1", dayOfWeek: "FRIDAY", isWorkingDay: true },
      { processId: "p1", dayOfWeek: "SATURDAY", isWorkingDay: false },
      { processId: "p1", dayOfWeek: "SUNDAY", isWorkingDay: false },
    ],
    coverageRequirements: [{ brandId: "b1", processId: "p1", minEmployees: 1, isActive: true }],
    brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
    processAssignments: [{ employeeId: "e1", processId: "p1", status: "ACTIVE" }],
    weeklyOffs: [],
    availability: [],
    publicHolidays: [],
    leaves: [],
    compOffs: [],
    preferences: [],
    ...overrides,
  };
}

describe("generateRoster", () => {
  it("generates assignments only on operating days for eligible employees", () => {
    const result = generateRoster(baseInput());
    expect(result.status).toBe("GENERATED");
    expect(result.conflicts).toHaveLength(0);
    // 2026-12 has 23 weekdays (Mon-Fri) - verify no weekend assignments
    expect(result.assignments.every((a) => !["2026-12-05", "2026-12-06", "2026-12-12", "2026-12-13", "2026-12-19", "2026-12-20", "2026-12-26", "2026-12-27"].includes(a.date))).toBe(true);
    expect(result.assignments.length).toBeGreaterThan(0);
    expect(result.assignments.every((a) => a.employeeId === "e1")).toBe(true);
  });

  it("enforces mandatory constraints: leaves, weekly offs, holidays, availability, comp-offs", () => {
    const input = baseInput({
      employees: [
        { id: "e1", name: "Avery Reed", status: "ACTIVE" },
        { id: "e2", name: "Backup", status: "ACTIVE" },
      ],
      brandAssignments: [
        { employeeId: "e1", brandId: "b1", status: "ACTIVE" },
        { employeeId: "e2", brandId: "b1", status: "ACTIVE" },
      ],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e2", processId: "p1", status: "ACTIVE" },
      ],
      weeklyOffs: [{ employeeId: "e1", dayOfWeek: "MONDAY", isActive: true }],
      leaves: [{ employeeId: "e1", status: "APPROVED", startDate: "2026-12-08", endDate: "2026-12-08" }],
      compOffs: [{ employeeId: "e1", date: "2026-12-09", status: "AVAILABLE" }],
      publicHolidays: [{ brandId: "b1", date: "2026-12-25", isActive: true }],
      availability: [{ employeeId: "e1", date: "2026-12-10", isAvailable: false }],
    });
    const result = generateRoster(input);
    // On constrained days, e1 should not be assigned
    expect(result.assignments.find((a) => a.date === "2026-12-07" && a.employeeId === "e1")).toBeUndefined(); // Monday weekly off
    expect(result.assignments.find((a) => a.date === "2026-12-08" && a.employeeId === "e1")).toBeUndefined(); // leave
    expect(result.assignments.find((a) => a.date === "2026-12-09" && a.employeeId === "e1")).toBeUndefined(); // comp-off
    expect(result.assignments.find((a) => a.date === "2026-12-10" && a.employeeId === "e1")).toBeUndefined(); // unavailable
    expect(result.assignments.find((a) => a.date === "2026-12-25")).toBeUndefined(); // holiday
  });

  it("reports single-resource understaffing when employee becomes unavailable", () => {
    const input = baseInput({
      availability: [{ employeeId: "e1", date: "2026-12-10", isAvailable: false }],
    });
    const result = generateRoster(input);
    expect(result.status).toBe("INVALID");
    const conflict = result.conflicts.find((c) => c.date === "2026-12-10" && c.processId === "p1");
    expect(conflict).toBeTruthy();
    expect(conflict?.requiredCount).toBe(1);
    expect(conflict?.availableCount).toBe(0);
    expect(conflict?.reason).toContain("Insufficient staffing");
    expect(conflict?.suggestions.length).toBeGreaterThan(0);
  });

  it("keeps multi-employee brand covered when one employee is unavailable and others can cover", () => {
    const input = baseInput({
      brandAssignments: [
        { employeeId: "e1", brandId: "b1", status: "ACTIVE" },
        { employeeId: "e2", brandId: "b1", status: "ACTIVE" },
        { employeeId: "e3", brandId: "b1", status: "ACTIVE" },
      ],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e2", processId: "p1", status: "ACTIVE" },
        { employeeId: "e3", processId: "p1", status: "ACTIVE" },
      ],
      coverageRequirements: [{ brandId: "b1", processId: "p1", minEmployees: 2, isActive: true }],
      availability: [{ employeeId: "e1", date: "2026-12-10", isAvailable: false }],
    });
    const result = generateRoster(input);
    const dec10 = result.assignments.filter((a) => a.date === "2026-12-10");
    expect(dec10).toHaveLength(2);
    expect(dec10.some((a) => a.employeeId === "e1")).toBe(false);
    expect(result.conflicts.find((c) => c.date === "2026-12-10")).toBeUndefined();
  });

  it("does not double-book an employee across processes on same day", () => {
    const input = baseInput({
      processes: [
        { id: "p1", brandId: "b1", name: "Intake", isActive: true },
        { id: "p2", brandId: "b1", name: "Billing", isActive: true },
      ],
      workingRules: [
        ...( ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] as const).map((dayOfWeek) => ({ processId: "p1", dayOfWeek, isWorkingDay: true })),
        ...( ["SATURDAY", "SUNDAY"] as const).map((dayOfWeek) => ({ processId: "p1", dayOfWeek, isWorkingDay: false })),
        ...( ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] as const).map((dayOfWeek) => ({ processId: "p2", dayOfWeek, isWorkingDay: true })),
        ...( ["SATURDAY", "SUNDAY"] as const).map((dayOfWeek) => ({ processId: "p2", dayOfWeek, isWorkingDay: false })),
      ],
      coverageRequirements: [
        { brandId: "b1", processId: "p1", minEmployees: 1, isActive: true },
        { brandId: "b1", processId: "p2", minEmployees: 1, isActive: true },
      ],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e1", processId: "p2", status: "ACTIVE" },
      ],
    });
    const result = generateRoster(input);
    const byDate = new Map<string, string[]>();
    for (const a of result.assignments) {
      const arr = byDate.get(a.date) ?? [];
      arr.push(a.employeeId);
      byDate.set(a.date, arr);
    }
    for (const [date, ids] of byDate) {
      const e1Count = ids.filter((id) => id === "e1").length;
      expect(e1Count, `e1 double-booked on ${date}`).toBeLessThanOrEqual(1);
    }
    // With only one employee for two processes requiring 1 each, there should be conflicts
    expect(result.status).toBe("INVALID");
    expect(result.conflicts.length).toBeGreaterThan(0);
  });
});

describe("revalidateRoster", () => {
  it("flags conflicts when a manual edit makes an employee unavailable", () => {
    const input = baseInput();
    const generated = generateRoster(input);
    expect(generated.status).toBe("GENERATED");

    // Make e1 unavailable on 2026-12-10 after roster exists
    const updatedInput = baseInput({
      availability: [{ employeeId: "e1", date: "2026-12-10", isAvailable: false }],
    });
    const revalidated = revalidateRoster(updatedInput, generated.assignments);
    expect(revalidated.status).toBe("INVALID");
    expect(revalidated.conflicts.some((c) => c.date === "2026-12-10" && c.reason.includes("unavailable"))).toBe(true);
  });

  it("flags double-booking in manual edits", () => {
    const input = baseInput({
      processes: [
        { id: "p1", brandId: "b1", name: "Intake", isActive: true },
        { id: "p2", brandId: "b1", name: "Billing", isActive: true },
      ],
      workingRules: [
        { processId: "p1", dayOfWeek: "THURSDAY", isWorkingDay: true },
        { processId: "p2", dayOfWeek: "THURSDAY", isWorkingDay: true },
      ],
      coverageRequirements: [
        { brandId: "b1", processId: "p1", minEmployees: 1, isActive: true },
        { brandId: "b1", processId: "p2", minEmployees: 1, isActive: true },
      ],
      brandAssignments: [{ employeeId: "e1", brandId: "b1", status: "ACTIVE" }],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e1", processId: "p2", status: "ACTIVE" },
      ],
    });
    const result = revalidateRoster(input, [
      { employeeId: "e1", brandId: "b1", processId: "p1", date: "2026-12-10", source: "MANUAL" },
      { employeeId: "e1", brandId: "b1", processId: "p2", date: "2026-12-10", source: "MANUAL" },
    ]);
    expect(result.status).toBe("INVALID");
    expect(result.conflicts.some((c) => c.reason.toLowerCase().includes("double-booked"))).toBe(true);
  });
});


describe("getEligibleCandidates", () => {
  it("returns eligible and excluded candidates with reasons and ranking", () => {
    const input = baseInput({
      employees: [
        { id: "e1", name: "A", status: "ACTIVE" },
        { id: "e2", name: "B", status: "ACTIVE" },
        { id: "e3", name: "C", status: "INACTIVE" },
      ],
      brandAssignments: [
        { employeeId: "e1", brandId: "b1", status: "ACTIVE" },
        { employeeId: "e2", brandId: "b1", status: "ACTIVE" },
      ],
      processAssignments: [
        { employeeId: "e1", processId: "p1", status: "ACTIVE" },
        { employeeId: "e2", processId: "p1", status: "ACTIVE" },
      ],
      leaves: [{ employeeId: "e2", status: "APPROVED", startDate: "2026-12-10", endDate: "2026-12-10" }],
      existingAssignments: [{ employeeId: "e1", brandId: "b1", processId: "p1", date: "2026-12-01", source: "GENERATED" }],
    });
    const res = getEligibleCandidates(input, "2026-12-10", "p1");
    expect(res.eligible.some((c) => c.employeeId === "e1")).toBe(true);
    const e2 = res.excluded.find((c) => c.employeeId === "e2");
    expect(e2?.reasons.join(" ")).toMatch(/leave/i);
    const e3 = res.excluded.find((c) => c.employeeId === "e3");
    expect(e3?.reasons).toContain("Inactive");
  });
});
