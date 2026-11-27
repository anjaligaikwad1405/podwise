import { describe, expect, it } from "vitest";
import { runScenarioDemos } from "./scenarios/demo";
import {
  seedBrandAssignments,
  seedBrands,
  seedCoverageRequirements,
  seedEmployees,
  seedPodMemberships,
  seedPods,
  seedProcessAssignments,
  seedProcesses,
} from "../../prisma/seed-data";

describe("seed data", () => {
  it("has at least 30 employees", () => {
    expect(seedEmployees.length).toBeGreaterThanOrEqual(30);
  });

  it("has multiple brands, processes, and pods", () => {
    expect(seedBrands.length).toBeGreaterThanOrEqual(3);
    expect(seedProcesses.length).toBeGreaterThanOrEqual(5);
    expect(seedPods.length).toBeGreaterThanOrEqual(3);
  });

  it("supports multiple processes per brand and different process calendars by design", () => {
    const novaCareProcesses = seedProcesses.filter((p) => p.brandId === "brand_novacare");
    expect(novaCareProcesses.length).toBeGreaterThanOrEqual(2);
  });

  it("includes cross-brand and cross-process employee assignments", () => {
    const brandAssignmentsByEmployee = new Map<string, Set<string>>();
    for (const [employeeId, brandId] of seedBrandAssignments) {
      const set = brandAssignmentsByEmployee.get(employeeId) ?? new Set<string>();
      set.add(brandId);
      brandAssignmentsByEmployee.set(employeeId, set);
    }
    const crossBrand = [...brandAssignmentsByEmployee.values()].filter((s) => s.size > 1);
    expect(crossBrand.length).toBeGreaterThan(0);

    const processAssignmentsByEmployee = new Map<string, Set<string>>();
    for (const [employeeId, processId] of seedProcessAssignments) {
      const set = processAssignmentsByEmployee.get(employeeId) ?? new Set<string>();
      set.add(processId);
      processAssignmentsByEmployee.set(employeeId, set);
    }
    const crossProcess = [...processAssignmentsByEmployee.values()].filter((s) => s.size > 1);
    expect(crossProcess.length).toBeGreaterThan(0);
  });

  it("includes the single-resource NovaCare scenario", () => {
    const novaCareProcessIds: string[] = seedProcesses
      .filter((p) => p.brandId === "brand_novacare")
      .map((p) => p.id);
    const novaCareAssignees = seedProcessAssignments.filter(([, processId]) => novaCareProcessIds.includes(processId));
    const uniqueEmployees = new Set(novaCareAssignees.map(([employeeId]) => employeeId));
    expect(uniqueEmployees.size).toBe(1);
    expect([...uniqueEmployees][0]).toBe("emp_nc_1");
  });

  it("includes a multi-employee OrbitMart process scenario", () => {
    const omChatAssignees = seedProcessAssignments.filter(([, processId]) => processId === "proc_om_chat");
    expect(new Set(omChatAssignees.map(([e]) => e)).size).toBeGreaterThanOrEqual(3);
  });

  it("gives every pod a lead and enforces single-primary-pod memberships", () => {
    expect(seedPods.every((p) => !!p.leadEmployeeId)).toBe(true);
    const membershipsByEmployee = new Map<string, number>();
    for (const [employeeId] of seedPodMemberships) {
      membershipsByEmployee.set(employeeId, (membershipsByEmployee.get(employeeId) ?? 0) + 1);
    }
    expect([...membershipsByEmployee.values()].every((count) => count === 1)).toBe(true);
  });

  it("includes coverage requirements for key processes", () => {
    expect(seedCoverageRequirements.length).toBeGreaterThanOrEqual(5);
    expect(seedCoverageRequirements.every((c) => c.minEmployees >= 1)).toBe(true);
  });

  it("produces a clean December 2026 baseline with no unresolved conflicts", () => {
    const { baseline } = runScenarioDemos();
    expect(baseline.status).toBe("GENERATED");
    expect(baseline.summary.unresolvedConflicts).toBe(0);
    expect(baseline.summary.totalConflicts).toBe(0);
  });
});
