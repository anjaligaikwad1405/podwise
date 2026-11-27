import { describe, expect, it } from "vitest";
import { createDisposableDb } from "./test-utils/disposable-db";
import {
  seedBrandAssignments,
  seedBrands,
  seedCompOffs,
  seedCoverageRequirements,
  seedEmployees,
  seedLeaveRequests,
  seedPodMemberships,
  seedPods,
  seedProcessAssignments,
  seedProcesses,
  seedPublicHolidays,
  seedWeeklyOffs,
  seedWorkingRules,
} from "../../prisma/seed-data";
import { seedAssessmentDataset, validateProductionSeedCommand } from "../../prisma/seed-production";

describe("production assessment seed safety", () => {
  it("only allows explicit apply to an SSL-required Supabase database", () => {
    const env = {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:password@project.pooler.supabase.com:6543/postgres?sslmode=require",
      PODWISE_ASSESSMENT_SEED_MODE: "dry-run",
    } as const;
    expect(validateProductionSeedCommand(env)).toBe("dry-run");
    expect(validateProductionSeedCommand({
      ...env,
      PODWISE_ASSESSMENT_SEED_MODE: "apply",
      PODWISE_CONFIRM_PRODUCTION_SEED: "yes",
    })).toBe("apply");
    expect(() => validateProductionSeedCommand({
      ...env,
      PODWISE_ASSESSMENT_SEED_MODE: "apply",
    })).toThrow(/PODWISE_CONFIRM_PRODUCTION_SEED/);
    expect(() => validateProductionSeedCommand({
      ...env,
      NODE_ENV: "development",
      PODWISE_ASSESSMENT_SEED_MODE: "apply",
      PODWISE_CONFIRM_PRODUCTION_SEED: "yes",
    })).toThrow(/NODE_ENV=production/);
    expect(() => validateProductionSeedCommand({
      ...env,
      DATABASE_URL: "postgresql://user:password@localhost:5432/postgres?sslmode=require",
    })).toThrow(/Supabase PostgreSQL/);
  });

  it("dry-runs transactionally, seeds the full dataset, preserves the admin, and is repeatable", async () => {
    const database = await createDisposableDb();
    const { prisma } = database;
    try {
      const originalAdmin = await prisma.user.create({
        data: {
          id: "production-seed-test-admin",
          name: "Existing Admin",
          email: "existing-admin@example.test",
          passwordHash: "unchanged-password-hash",
          role: "ADMIN",
          isActive: true,
        },
      });
      const preexistingEmployee = await prisma.employee.create({
        data: {
          ...seedEmployees[0],
          firstName: "User Edited",
          status: "ACTIVE",
        },
      });

      const preview = await seedAssessmentDataset(prisma, { dryRun: true });
      expect(preview.created.employees).toBe(31);
      expect(preview.skipped.employees).toBe(1);
      expect(preview.created.brands).toBe(3);
      expect(preview.created.processes).toBe(7);
      expect(preview.created.pods).toBe(4);
      expect(preview.created.rosters).toBe(1);
      expect(preview.roster.assignments).toBeGreaterThan(0);
      expect(await prisma.employee.count()).toBe(1);
      expect(await prisma.brand.count()).toBe(0);
      expect(await prisma.user.findUnique({ where: { id: originalAdmin.id } })).toMatchObject({
        email: originalAdmin.email,
        passwordHash: originalAdmin.passwordHash,
        role: "ADMIN",
        isActive: true,
      });

      const first = await seedAssessmentDataset(prisma);
      expect(first.created.employees).toBe(seedEmployees.length - 1);
      expect(first.skipped.employees).toBe(1);
      expect(first.created.brands).toBe(seedBrands.length);
      expect(first.created.processes).toBe(seedProcesses.length);
      expect(first.created.pods).toBe(seedPods.length);
      expect(first.created.podMemberships).toBe(seedPodMemberships.length);
      expect(first.created.brandAssignments).toBe(seedBrandAssignments.length);
      expect(first.created.processAssignments).toBe(seedProcessAssignments.length);
      expect(first.created.workingRules).toBe(seedWorkingRules.length);
      expect(first.created.coverageRequirements).toBe(seedCoverageRequirements.length);
      expect(first.created.weeklyOffs).toBe(seedWeeklyOffs.length);
      expect(first.created.publicHolidays).toBe(seedPublicHolidays.length);
      expect(first.created.availability).toBe(2);
      expect(first.created.leaveRequests).toBe(seedLeaveRequests.length);
      expect(first.created.compOffs).toBe(seedCompOffs.length);
      expect(first.roster.generatedNow).toBe(true);
      expect(first.roster.assignments).toBeGreaterThan(0);
      expect(first.activeAdminsPreserved).toBe(1);
      expect(first.updated.records).toBe(0);

      const actualCounts = await Promise.all([
        prisma.employee.count(),
        prisma.brand.count(),
        prisma.process.count(),
        prisma.pod.count(),
        prisma.employeePod.count(),
        prisma.employeeBrandAssignment.count(),
        prisma.employeeProcessAssignment.count(),
        prisma.workingRule.count(),
        prisma.coverageRequirement.count(),
        prisma.weeklyOff.count(),
        prisma.publicHoliday.count(),
        prisma.employeeAvailability.count(),
        prisma.leaveRequest.count(),
        prisma.compOff.count(),
        prisma.roster.count(),
      ]);
      expect(actualCounts).toEqual([
        32,
        3,
        7,
        4,
        seedPodMemberships.length,
        seedBrandAssignments.length,
        seedProcessAssignments.length,
        seedWorkingRules.length,
        seedCoverageRequirements.length,
        seedWeeklyOffs.length,
        seedPublicHolidays.length,
        2,
        seedLeaveRequests.length,
        seedCompOffs.length,
        1,
      ]);

      const dashboardCounts = await Promise.all([
        prisma.employee.count(),
        prisma.brand.count({ where: { isActive: true } }),
        prisma.pod.count({ where: { isActive: true } }),
        prisma.process.count({ where: { isActive: true } }),
        prisma.roster.findFirst({
          orderBy: [{ year: "desc" }, { month: "desc" }, { generatedAt: "desc" }],
          include: { _count: { select: { assignments: true, conflicts: true } } },
        }),
      ]);
      expect(dashboardCounts.slice(0, 4)).toEqual([32, 3, 4, 7]);
      expect(dashboardCounts[4]?._count.assignments).toBeGreaterThan(0);
      expect(await prisma.employee.findUnique({ where: { id: preexistingEmployee.id } })).toMatchObject({
        firstName: "User Edited",
        employeeCode: seedEmployees[0].employeeCode,
      });

      const second = await seedAssessmentDataset(prisma);
      expect(second.created).toEqual({});
      expect(second.updated.records).toBe(0);
      expect(second.skipped.employees).toBe(32);
      expect(second.skipped.brands).toBe(3);
      expect(second.skipped.processes).toBe(7);
      expect(second.skipped.pods).toBe(4);
      expect(second.roster.generatedNow).toBe(false);
      expect(await prisma.roster.count()).toBe(1);
      expect(await prisma.rosterAssignment.count()).toBe(first.roster.assignments);
      expect(await prisma.rosterConflict.count()).toBe(first.roster.conflicts);
      expect(await prisma.user.findUnique({ where: { id: originalAdmin.id } })).toMatchObject({
        email: originalAdmin.email,
        passwordHash: originalAdmin.passwordHash,
        role: "ADMIN",
        isActive: true,
      });
    } finally {
      await database.cleanup();
    }
  }, 180_000);
});
