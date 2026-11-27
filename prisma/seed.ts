import {
  AssignmentStatus,
  CompOffStatus,
  DayOfWeek,
  EmployeeStatus,
  LeaveStatus,
  LeaveType,
  PrismaClient,
} from "@prisma/client";
import { generateRoster } from "../src/lib/scheduling/generator";
import type { SchedulerInput } from "../src/lib/scheduling/types";
import {
  seedBrandAssignments,
  seedBrands,
  seedCoverageRequirements,
  seedEmployees,
  seedPodMemberships,
  seedPods,
  seedProcessAssignments,
  seedProcesses,
  weekdays,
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
  const novaCare = seedBrands.find((b) => b.id === "brand_novacare")!;
  const orbitMart = seedBrands.find((b) => b.id === "brand_orbitmart")!;
  const pulseFit = seedBrands.find((b) => b.id === "brand_pulsefit")!;

  // Processes - NovaCare has multiple processes managed by same single employee (required scenario)
  for (const process of seedProcesses) {
    await prisma.process.create({ data: process });
  }
  const ncIntake = seedProcesses.find((p) => p.id === "proc_nc_intake")!;
  const ncBilling = seedProcesses.find((p) => p.id === "proc_nc_billing")!;
  const omChat = seedProcesses.find((p) => p.id === "proc_om_chat")!;
  const omReturns = seedProcesses.find((p) => p.id === "proc_om_returns")!;
  const omEscalations = seedProcesses.find((p) => p.id === "proc_om_escalations")!;
  const pfModeration = seedProcesses.find((p) => p.id === "proc_pf_moderation")!;
  const pfCoaching = seedProcesses.find((p) => p.id === "proc_pf_coaching")!;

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

  // Working rules / operating calendars (different per process)
  const weekdayRule = (processId: string) =>
    weekdays.map((dayOfWeek) => ({ processId, dayOfWeek, isWorkingDay: true, startTime: "09:00", endTime: "17:00" }));
  const weekendRule = (processId: string) =>
    [DayOfWeek.SATURDAY, DayOfWeek.SUNDAY].map((dayOfWeek) => ({ processId, dayOfWeek, isWorkingDay: false }));

  // NovaCare: single-resource brand, two processes on non-overlapping weekdays so baseline is feasible with day-level no-double-booking
  for (const dayOfWeek of [DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY, DayOfWeek.FRIDAY]) {
    await prisma.workingRule.create({ data: { processId: ncIntake.id, dayOfWeek, isWorkingDay: true, startTime: "09:00", endTime: "17:00" } });
    await prisma.workingRule.create({ data: { processId: ncBilling.id, dayOfWeek, isWorkingDay: false } });
  }
  for (const dayOfWeek of [DayOfWeek.TUESDAY, DayOfWeek.THURSDAY]) {
    await prisma.workingRule.create({ data: { processId: ncBilling.id, dayOfWeek, isWorkingDay: true, startTime: "09:00", endTime: "17:00" } });
    await prisma.workingRule.create({ data: { processId: ncIntake.id, dayOfWeek, isWorkingDay: false } });
  }
  for (const dayOfWeek of [DayOfWeek.SATURDAY, DayOfWeek.SUNDAY]) {
    await prisma.workingRule.create({ data: { processId: ncIntake.id, dayOfWeek, isWorkingDay: false } });
    await prisma.workingRule.create({ data: { processId: ncBilling.id, dayOfWeek, isWorkingDay: false } });
  }

  // OrbitMart: Chat Mon-Sat, Returns/Escalations Mon-Fri
  for (const dayOfWeek of [...weekdays, DayOfWeek.SATURDAY]) {
    await prisma.workingRule.create({ data: { processId: omChat.id, dayOfWeek, isWorkingDay: true, startTime: "08:00", endTime: "20:00" } });
  }
  await prisma.workingRule.create({ data: { processId: omChat.id, dayOfWeek: DayOfWeek.SUNDAY, isWorkingDay: false } });
  for (const rule of [...weekdayRule(omReturns.id), ...weekendRule(omReturns.id)]) await prisma.workingRule.create({ data: rule });
  for (const rule of [...weekdayRule(omEscalations.id), ...weekendRule(omEscalations.id)]) await prisma.workingRule.create({ data: rule });

  // PulseFit: different calendar - Tue-Sat working, Sun/Mon off
  for (const dayOfWeek of [DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY, DayOfWeek.FRIDAY, DayOfWeek.SATURDAY]) {
    await prisma.workingRule.create({ data: { processId: pfModeration.id, dayOfWeek, isWorkingDay: true, startTime: "10:00", endTime: "18:00" } });
    await prisma.workingRule.create({ data: { processId: pfCoaching.id, dayOfWeek, isWorkingDay: true, startTime: "10:00", endTime: "18:00" } });
  }
  for (const dayOfWeek of [DayOfWeek.SUNDAY, DayOfWeek.MONDAY]) {
    await prisma.workingRule.create({ data: { processId: pfModeration.id, dayOfWeek, isWorkingDay: false } });
    await prisma.workingRule.create({ data: { processId: pfCoaching.id, dayOfWeek, isWorkingDay: false } });
  }

  // Coverage requirements
  for (const c of seedCoverageRequirements) {
    await prisma.coverageRequirement.create({ data: { ...c, isActive: true } });
  }

  // Weekly offs
  const weeklyOffs: Array<[string, DayOfWeek]> = [
    ["emp_nc_1", DayOfWeek.SATURDAY], ["emp_nc_1", DayOfWeek.SUNDAY],
    ["emp_om_1", DayOfWeek.SUNDAY], ["emp_om_2", DayOfWeek.SATURDAY], ["emp_om_3", DayOfWeek.SUNDAY],
    ["emp_008", DayOfWeek.SUNDAY], ["emp_009", DayOfWeek.SATURDAY], ["emp_010", DayOfWeek.SUNDAY],
    ["emp_011", DayOfWeek.SATURDAY], ["emp_012", DayOfWeek.SUNDAY], ["emp_013", DayOfWeek.SATURDAY],
    ["emp_014", DayOfWeek.SUNDAY], ["emp_015", DayOfWeek.SATURDAY], ["emp_016", DayOfWeek.SUNDAY],
    ["emp_017", DayOfWeek.SATURDAY], ["emp_018", DayOfWeek.SUNDAY], ["emp_019", DayOfWeek.SATURDAY],
    ["emp_020", DayOfWeek.SUNDAY], ["emp_021", DayOfWeek.MONDAY], ["emp_022", DayOfWeek.SATURDAY],
    ["emp_023", DayOfWeek.SUNDAY], ["emp_024", DayOfWeek.SATURDAY], ["emp_025", DayOfWeek.SUNDAY],
    ["emp_026", DayOfWeek.SATURDAY], ["emp_027", DayOfWeek.SUNDAY], ["emp_028", DayOfWeek.SATURDAY],
    ["emp_029", DayOfWeek.SUNDAY], ["emp_030", DayOfWeek.MONDAY], ["emp_031", DayOfWeek.SATURDAY],
    ["emp_032", DayOfWeek.SUNDAY], ["emp_pf_1", DayOfWeek.SUNDAY], ["emp_pf_2", DayOfWeek.MONDAY], ["emp_pf_3", DayOfWeek.SUNDAY],
  ];
  for (const [employeeId, dayOfWeek] of weeklyOffs) {
    await prisma.weeklyOff.create({ data: { employeeId, dayOfWeek, isActive: true } });
  }

  // Public holidays
  await prisma.publicHoliday.create({ data: { brandId: orbitMart.id, date: d("2026-12-25"), name: "Christmas Day", isActive: true } });
  await prisma.publicHoliday.create({ data: { brandId: novaCare.id, date: d("2026-12-25"), name: "Christmas Day", isActive: true } });
  await prisma.publicHoliday.create({ data: { brandId: pulseFit.id, date: d("2026-12-31"), name: "Year End Break", isActive: true } });

  // Availability examples
  await prisma.employeeAvailability.create({ data: { employeeId: "emp_015", dayOfWeek: DayOfWeek.MONDAY, isAvailable: false, notes: "Cross-brand training day" } });
  await prisma.employeeAvailability.create({ data: { employeeId: "emp_024", date: d("2026-12-16"), isAvailable: false, notes: "Personal appointment" } });

  // Leave requests
  await prisma.leaveRequest.create({ data: { employeeId: "emp_om_2", type: LeaveType.PLANNED, status: LeaveStatus.APPROVED, startDate: d("2026-12-14"), endDate: d("2026-12-15"), reason: "Family event", approvedBy: "manager@podwise.demo", approvedAt: new Date("2026-11-20T10:00:00.000Z") } });
  await prisma.leaveRequest.create({ data: { employeeId: "emp_019", type: LeaveType.PLANNED, status: LeaveStatus.PENDING, startDate: d("2026-12-22"), endDate: d("2026-12-22"), reason: "Personal day" } });

  // Comp offs
  await prisma.compOff.create({ data: { employeeId: "emp_011", date: d("2026-12-18"), status: CompOffStatus.AVAILABLE, reason: "Worked weekend support", earnedDate: d("2026-11-28"), approvedBy: "manager@podwise.demo", approvedAt: new Date("2026-11-29T09:00:00.000Z") } });
  await prisma.compOff.create({ data: { employeeId: "emp_pf_2", date: d("2026-12-24"), status: CompOffStatus.AVAILABLE, reason: "Extra shift coverage", earnedDate: d("2026-12-05"), approvedBy: "manager@podwise.demo", approvedAt: new Date("2026-12-06T09:00:00.000Z") } });

  // Generate December 2026 roster with the deterministic engine (clean baseline)
  const schedulerInput: SchedulerInput = {
    month: 12,
    year: 2026,
    employees: seedEmployees.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, status: "ACTIVE" as const })),
    brands: seedBrands.map((b) => ({ id: b.id, name: b.name })),
    processes: seedProcesses.map((p) => ({ id: p.id, brandId: p.brandId, name: p.name, isActive: p.isActive })),
    workingRules: [
      ...[DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY, DayOfWeek.FRIDAY].flatMap((dayOfWeek) => [
        { processId: ncIntake.id, dayOfWeek, isWorkingDay: true },
        { processId: ncBilling.id, dayOfWeek, isWorkingDay: false },
      ]),
      ...[DayOfWeek.TUESDAY, DayOfWeek.THURSDAY].flatMap((dayOfWeek) => [
        { processId: ncBilling.id, dayOfWeek, isWorkingDay: true },
        { processId: ncIntake.id, dayOfWeek, isWorkingDay: false },
      ]),
      ...[DayOfWeek.SATURDAY, DayOfWeek.SUNDAY].flatMap((dayOfWeek) => [
        { processId: ncIntake.id, dayOfWeek, isWorkingDay: false },
        { processId: ncBilling.id, dayOfWeek, isWorkingDay: false },
      ]),
      ...[...weekdays, DayOfWeek.SATURDAY].map((dayOfWeek) => ({ processId: omChat.id, dayOfWeek, isWorkingDay: true })),
      { processId: omChat.id, dayOfWeek: DayOfWeek.SUNDAY, isWorkingDay: false },
      ...weekdays.map((dayOfWeek) => ({ processId: omReturns.id, dayOfWeek, isWorkingDay: true })),
      ...[DayOfWeek.SATURDAY, DayOfWeek.SUNDAY].map((dayOfWeek) => ({ processId: omReturns.id, dayOfWeek, isWorkingDay: false })),
      ...weekdays.map((dayOfWeek) => ({ processId: omEscalations.id, dayOfWeek, isWorkingDay: true })),
      ...[DayOfWeek.SATURDAY, DayOfWeek.SUNDAY].map((dayOfWeek) => ({ processId: omEscalations.id, dayOfWeek, isWorkingDay: false })),
      ...[DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY, DayOfWeek.FRIDAY, DayOfWeek.SATURDAY].flatMap((dayOfWeek) => [
        { processId: pfModeration.id, dayOfWeek, isWorkingDay: true },
        { processId: pfCoaching.id, dayOfWeek, isWorkingDay: true },
      ]),
      ...[DayOfWeek.SUNDAY, DayOfWeek.MONDAY].flatMap((dayOfWeek) => [
        { processId: pfModeration.id, dayOfWeek, isWorkingDay: false },
        { processId: pfCoaching.id, dayOfWeek, isWorkingDay: false },
      ]),
    ],
    coverageRequirements: seedCoverageRequirements.map((c) => ({ ...c, isActive: true, dayOfWeek: null, date: null, maxEmployees: null })),
    brandAssignments: seedBrandAssignments.map(([employeeId, brandId]) => ({ employeeId, brandId, status: "ACTIVE" as const })),
    processAssignments: seedProcessAssignments.map(([employeeId, processId]) => ({ employeeId, processId, status: "ACTIVE" as const })),
    weeklyOffs: weeklyOffs.map(([employeeId, dayOfWeek]) => ({ employeeId, dayOfWeek, isActive: true })),
    availability: [
      { employeeId: "emp_015", dayOfWeek: DayOfWeek.MONDAY, isAvailable: false },
      { employeeId: "emp_024", date: "2026-12-16", isAvailable: false },
    ],
    publicHolidays: [
      { brandId: orbitMart.id, date: "2026-12-25", isActive: true },
      { brandId: novaCare.id, date: "2026-12-25", isActive: true },
      { brandId: pulseFit.id, date: "2026-12-31", isActive: true },
    ],
    leaves: [
      { employeeId: "emp_om_2", status: LeaveStatus.APPROVED, startDate: "2026-12-14", endDate: "2026-12-15" },
    ],
    compOffs: [
      { employeeId: "emp_011", date: "2026-12-18", status: CompOffStatus.AVAILABLE },
      { employeeId: "emp_pf_2", date: "2026-12-24", status: CompOffStatus.AVAILABLE },
    ],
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
