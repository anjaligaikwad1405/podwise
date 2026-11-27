import {
  AssignmentStatus,
  EmployeeStatus,
  PrismaClient,
} from "@prisma/client";
import { generateRoster } from "../src/lib/scheduling/generator";
import type { SchedulerInput } from "../src/lib/scheduling/types";
import {
  seedBrandAssignments,
  seedBrands,
  seedAvailability,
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
} from "./seed-data";
import { pathToFileURL } from "node:url";

const d = (isoDate: string) => new Date(`${isoDate}T00:00:00.000Z`);

export function assertDevelopmentSeedAllowed(nodeEnv = process.env.NODE_ENV) {
  if (nodeEnv === "production") {
    throw new Error(
      "Refusing to run the destructive development seed in production. Use an explicitly approved migration/bootstrap process instead.",
    );
  }
}

async function main() {
  assertDevelopmentSeedAllowed();
  const prisma = new PrismaClient();
  // Clean in dependency order
  await prisma.rosterConflict.deleteMany();
  await prisma.rosterAssignment.deleteMany();
  await prisma.roster.deleteMany();
  await prisma.coverageRequirement.deleteMany();
  await prisma.compOff.deleteMany();
  await prisma.leaveRequest.deleteMany();
  await prisma.publicHoliday.deleteMany();
  await prisma.weeklyOff.deleteMany();
  await prisma.employeeAvailability.deleteMany();
  await prisma.workingRule.deleteMany();
  await prisma.employeeProcessAssignment.deleteMany();
  await prisma.employeeBrandAssignment.deleteMany();
  await prisma.employeePod.deleteMany();
  await prisma.pod.deleteMany();
  await prisma.process.deleteMany();
  await prisma.brand.deleteMany();
  await prisma.employee.deleteMany();

  for (const employee of seedEmployees) {
    await prisma.employee.create({ data: { ...employee, status: EmployeeStatus.ACTIVE } });
  }

  for (const brand of seedBrands) {
    await prisma.brand.create({ data: brand });
  }

  // Processes - NovaCare has multiple processes managed by same single employee (required scenario)
  for (const process of seedProcesses) {
    await prisma.process.create({ data: process });
  }

  // Pods - first employee added becomes default lead (represented in seed)
  for (const pod of seedPods) {
    await prisma.pod.create({ data: pod });
  }
  // pods created above; memberships/lead assignments are in seed data

  // EmployeePod memberships (single active primary pod per employee enforced by app)
  for (const [employeeId, podId] of seedPodMemberships) {
    await prisma.employeePod.create({ data: { employeeId, podId, isActive: true } });
  }

  // Brand assignments
  for (const [employeeId, brandId] of seedBrandAssignments) {
    await prisma.employeeBrandAssignment.create({ data: { employeeId, brandId, status: AssignmentStatus.ACTIVE } });
  }

  // Process assignments
  for (const [employeeId, processId] of seedProcessAssignments) {
    await prisma.employeeProcessAssignment.create({ data: { employeeId, processId, status: AssignmentStatus.ACTIVE } });
  }

  // Operating calendars are shared by development and production seed flows.
  for (const rule of seedWorkingRules) {
    await prisma.workingRule.create({ data: { ...rule } });
  }

  // Coverage requirements
  for (const c of seedCoverageRequirements) {
    await prisma.coverageRequirement.create({ data: { ...c, isActive: true } });
  }

  // Weekly offs
  for (const [employeeId, dayOfWeek] of seedWeeklyOffs) {
    await prisma.weeklyOff.create({ data: { employeeId, dayOfWeek, isActive: true } });
  }

  // Public holidays
  for (const holiday of seedPublicHolidays) {
    await prisma.publicHoliday.create({ data: { ...holiday, date: d(holiday.date) } });
  }

  // Availability examples
  for (const availability of seedAvailability) {
    await prisma.employeeAvailability.create({
      data: { ...availability, date: "date" in availability ? d(availability.date) : undefined },
    });
  }

  // Leave requests
  for (const leave of seedLeaveRequests) {
    await prisma.leaveRequest.create({
      data: {
        ...leave,
        startDate: d(leave.startDate),
        endDate: d(leave.endDate),
        approvedAt: "approvedAt" in leave && leave.approvedAt ? new Date(leave.approvedAt) : undefined,
      },
    });
  }

  // Comp offs
  for (const compOff of seedCompOffs) {
    await prisma.compOff.create({
      data: {
        ...compOff,
        date: d(compOff.date),
        earnedDate: d(compOff.earnedDate),
        approvedAt: new Date(compOff.approvedAt),
      },
    });
  }

  // Generate December 2026 roster with the deterministic engine (clean baseline)
  const schedulerInput: SchedulerInput = {
    month: 12,
    year: 2026,
    employees: seedEmployees.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, status: "ACTIVE" as const })),
    brands: seedBrands.map((b) => ({ id: b.id, name: b.name })),
    processes: seedProcesses.map((p) => ({ id: p.id, brandId: p.brandId, name: p.name, isActive: p.isActive })),
    workingRules: seedWorkingRules.map(({ processId, dayOfWeek, isWorkingDay }) => ({
      processId,
      dayOfWeek,
      isWorkingDay,
    })),
    coverageRequirements: seedCoverageRequirements.map((c) => ({ ...c, isActive: true, dayOfWeek: null, date: null, maxEmployees: null })),
    brandAssignments: seedBrandAssignments.map(([employeeId, brandId]) => ({ employeeId, brandId, status: "ACTIVE" as const })),
    processAssignments: seedProcessAssignments.map(([employeeId, processId]) => ({ employeeId, processId, status: "ACTIVE" as const })),
    weeklyOffs: seedWeeklyOffs.map(([employeeId, dayOfWeek]) => ({ employeeId, dayOfWeek, isActive: true })),
    availability: seedAvailability.map((availability) => ({
      employeeId: availability.employeeId,
      dayOfWeek: "dayOfWeek" in availability ? availability.dayOfWeek : null,
      date: "date" in availability ? availability.date : null,
      isAvailable: availability.isAvailable,
    })),
    publicHolidays: seedPublicHolidays.map((holiday) => ({ ...holiday })),
    leaves: seedLeaveRequests.map(({ employeeId, status, startDate, endDate }) => ({
      employeeId,
      status,
      startDate,
      endDate,
    })),
    compOffs: seedCompOffs.map(({ employeeId, date, status }) => ({ employeeId, date, status })),
  };

  const generated = generateRoster(schedulerInput);
  const roster = await prisma.roster.create({
    data: {
      id: "roster_2026_12",
      name: "December 2026 Master Roster",
      month: 12,
      year: 2026,
      status: generated.status,
      generatedAt: new Date(),
      notes: "Seeded roster generated deterministically by scheduling engine.",
    },
  });

  if (generated.assignments.length > 0) {
    await prisma.rosterAssignment.createMany({
      data: generated.assignments.map((a) => ({
        rosterId: roster.id,
        employeeId: a.employeeId,
        brandId: a.brandId,
        processId: a.processId,
        podId: a.podId ?? null,
        date: d(a.date),
        source: a.source,
      })),
    });
  }
  if (generated.conflicts.length > 0) {
    await prisma.rosterConflict.createMany({
      data: generated.conflicts.map((c) => ({
        rosterId: roster.id,
        brandId: c.brandId,
        processId: c.processId,
        employeeId: c.employeeId ?? null,
        date: d(c.date),
        severity: c.severity,
        status: c.status,
        reason: c.reason,
        requiredCount: c.requiredCount ?? null,
        availableCount: c.availableCount ?? null,
        suggestions: c.suggestions,
      })),
    });
  }

  console.log(`Seed complete: ${seedEmployees.length} employees created.`);
  await prisma.$disconnect();
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
