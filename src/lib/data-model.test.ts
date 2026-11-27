import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const schema = readFileSync(resolve(process.cwd(), "prisma/schema.prisma"), "utf8");

const requiredModels = [
  "Employee",
  "Brand",
  "Process",
  "Pod",
  "EmployeePod",
  "EmployeeBrandAssignment",
  "EmployeeProcessAssignment",
  "WorkingRule",
  "EmployeeAvailability",
  "WeeklyOff",
  "PublicHoliday",
  "LeaveRequest",
  "CompOff",
  "Roster",
  "RosterAssignment",
  "CoverageRequirement",
];

describe("Prisma data model", () => {
  it("contains all required entities", () => {
    for (const model of requiredModels) {
      expect(schema).toContain(`model ${model} {`);
    }
  });

  it("uses relational assignment tables (no unstructured multi-ID arrays for core assignments)", () => {
    expect(schema).toContain("model EmployeePod");
    expect(schema).toContain("model EmployeeBrandAssignment");
    expect(schema).toContain("model EmployeeProcessAssignment");
    expect(schema).not.toMatch(/brandIds\s+String\[\]/);
    expect(schema).not.toMatch(/processIds\s+String\[\]/);
    expect(schema).not.toMatch(/podIds\s+String\[\]/);
  });

  it("models pod lead and roster conflict tracking", () => {
    expect(schema).toContain("leadEmployeeId");
    expect(schema).toContain("model RosterConflict");
    expect(schema).toContain("requiredCount");
    expect(schema).toContain("availableCount");
  });
});
