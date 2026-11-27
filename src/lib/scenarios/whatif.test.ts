import { describe, expect, it } from "vitest";
import { buildDecember2026Input } from "./demo";
import { applyMutations, runWhatIf } from "./whatif";

describe("what-if scenarios", () => {
  it("NovaCare critical preset: Avery unavailable on 2026-12-10 creates understaffing delta", () => {
    const input = buildDecember2026Input();
    const { baseline, scenario, delta } = runWhatIf(input, {
      extraUnavailability: [{ employeeId: "emp_nc_1", date: "2026-12-10" }],
    });

    expect(baseline.status).toBe("GENERATED");
    expect(baseline.summary.unresolvedConflicts).toBe(0);
    expect(scenario.summary.unresolvedConflicts).toBeGreaterThan(0);
    expect(["INVALID", "NEEDS_REVIEW"]).toContain(scenario.status);

    const focusConflicts = scenario.conflicts.filter((c) => c.date === "2026-12-10" && (c.processId === "proc_nc_billing" || c.processId === "proc_nc_intake"));
    expect(focusConflicts.length).toBeGreaterThan(0);
    expect(delta.addedConflicts.some((c) => c.date === "2026-12-10" && c.brandName === "NovaCare")).toBe(true);
  });

  it("OrbitMart covered preset: Jordan unavailable on 2026-12-10 remains covered", () => {
    const input = buildDecember2026Input();
    const { scenario, delta } = runWhatIf(input, {
      extraUnavailability: [{ employeeId: "emp_om_1", date: "2026-12-10" }],
    });

    const chatConflicts = scenario.conflicts.filter((c) => c.date === "2026-12-10" && c.processId === "proc_om_chat" && c.status === "UNRESOLVED");
    expect(chatConflicts).toHaveLength(0);
    expect(delta.baseline.unresolvedConflicts).toBe(0);
    // OrbitMart should stay covered overall for that focus
    const orbitUnresolved = scenario.conflicts.filter((c) => c.brandId === "brand_orbitmart" && c.status === "UNRESOLVED");
    expect(orbitUnresolved).toHaveLength(0);
  });

  it("custom mutation marks employee inactive and produces delta without mutating input", () => {
    const input = buildDecember2026Input();
    const originalStatus = input.employees.find((e) => e.id === "emp_om_2")?.status;
    const mutated = applyMutations(input, { inactiveEmployeeIds: ["emp_om_2"] });

    expect(mutated.employees.find((e) => e.id === "emp_om_2")?.status).toBe("INACTIVE");
    expect(input.employees.find((e) => e.id === "emp_om_2")?.status).toBe(originalStatus);

    const { delta } = runWhatIf(input, { inactiveEmployeeIds: ["emp_om_2"] });
    expect(delta.baseline.assignments).toBeGreaterThan(0);
    expect(delta.scenario.assignments).toBeGreaterThanOrEqual(0);
  });
});
