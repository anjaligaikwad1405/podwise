import { loadEnvConfig } from "@next/env";
import {
  AssignmentStatus,
  EmployeeStatus,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { generateRoster } from "../src/lib/scheduling/generator";
import type { SchedulerInput } from "../src/lib/scheduling/types";
import {
  seedAvailability,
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
} from "./seed-data";
import { pathToFileURL } from "node:url";

const ASSESSMENT_ROSTER_ID = "roster_2026_12";
const ASSESSMENT_ROSTER_NAME = "December 2026 Master Roster";
const ROSTER_MARKER = "[podwise-assessment-seed:v1]";
const ADVISORY_LOCK_KEY = 1_706_124_026;

export type ProductionSeedReport = {
  created: Record<string, number>;
  skipped: Record<string, number>;
  updated: Record<string, number>;
  roster: {
    id: string;
    status: string;
    assignments: number;
    conflicts: number;
    generatedNow: boolean;
  };
  activeAdminsPreserved: number;
};

type SeedTx = Prisma.TransactionClient;
type Entity = { id: string };

function day(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function dateKey(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function increment(target: Record<string, number>, key: string, amount = 1) {
  target[key] = (target[key] ?? 0) + amount;
}

function requireMapped(map: Map<string, string>, key: string, kind: string): string {
  const mapped = map.get(key);
  if (!mapped) throw new Error(`Missing ${kind} mapping for assessment record ${key}`);
  return mapped;
}

function assertUnique(values: string[], label: string) {
  if (new Set(values).size !== values.length) {
    throw new Error(`Assessment seed source contains duplicate ${label} identities`);
  }
}

export function validateAssessmentSeedSource() {
  if (seedEmployees.length !== 32 || seedBrands.length !== 3 || seedProcesses.length !== 7 || seedPods.length !== 4) {
    throw new Error("Assessment seed source must contain 32 employees, 3 brands, 7 processes, and 4 pods.");
  }
  assertUnique(seedEmployees.map((row) => row.id), "employee");
  assertUnique(seedEmployees.map((row) => row.employeeCode), "employee-code");
  assertUnique(seedEmployees.map((row) => row.email), "employee-email");
  assertUnique(seedBrands.map((row) => row.id), "brand");
  assertUnique(seedProcesses.map((row) => row.id), "process");
  assertUnique(seedPods.map((row) => row.id), "pod");

  const employees = new Set<string>(seedEmployees.map((row) => row.id));
  const brands = new Set<string>(seedBrands.map((row) => row.id));
  const processes = new Set<string>(seedProcesses.map((row) => row.id));
  const pods = new Set<string>(seedPods.map((row) => row.id));

  for (const process of seedProcesses) {
    if (!brands.has(process.brandId)) throw new Error(`Process ${process.id} references an unknown seed brand.`);
  }
  for (const pod of seedPods) {
    if (!brands.has(pod.brandId) || !employees.has(pod.leadEmployeeId)) {
      throw new Error(`Pod ${pod.id} references an unknown seed brand or lead employee.`);
    }
  }
  for (const [employeeId, podId] of seedPodMemberships) {
    if (!employees.has(employeeId) || !pods.has(podId)) throw new Error("Seed pod membership has a missing relationship.");
  }
  for (const [employeeId, brandId] of seedBrandAssignments) {
    if (!employees.has(employeeId) || !brands.has(brandId)) throw new Error("Seed brand assignment has a missing relationship.");
  }
  for (const [employeeId, processId] of seedProcessAssignments) {
    if (!employees.has(employeeId) || !processes.has(processId)) throw new Error("Seed process assignment has a missing relationship.");
  }
  for (const requirement of seedCoverageRequirements) {
    if (!brands.has(requirement.brandId) || !processes.has(requirement.processId)) {
      throw new Error("Seed coverage requirement has a missing relationship.");
    }
  }
  for (const rule of seedWorkingRules) {
    if (!processes.has(rule.processId)) throw new Error("Seed working rule references a missing process.");
  }
  for (const [employeeId] of seedWeeklyOffs) {
    if (!employees.has(employeeId)) throw new Error("Seed weekly off references a missing employee.");
  }
  for (const row of [...seedAvailability, ...seedLeaveRequests, ...seedCompOffs]) {
    if (!employees.has(row.employeeId)) throw new Error("Seed availability or leave record references a missing employee.");
  }
  for (const holiday of seedPublicHolidays) {
    if (!brands.has(holiday.brandId)) throw new Error("Seed public holiday references a missing brand.");
  }
}

function resolveExisting<T extends Entity>(label: string, matches: T[]): T | null {
  const distinct = new Map(matches.map((row) => [row.id, row]));
  if (distinct.size > 1) {
    throw new Error(`Existing records have conflicting unique identities for assessment ${label}; no data was changed.`);
  }
  return distinct.values().next().value ?? null;
}

function missingRecords<S, T>(
  label: string,
  source: S[],
  existing: T[],
  sourceKey: (row: S) => string,
  existingKey: (row: T) => string,
): S[] {
  const keys = new Set<string>();
  for (const row of existing) {
    const key = existingKey(row);
    if (keys.has(key)) throw new Error(`Duplicate existing ${label} identities; no data was changed.`);
    keys.add(key);
  }
  const sourceKeys = new Set<string>();
  const missing: S[] = [];
  for (const row of source) {
    const key = sourceKey(row);
    if (sourceKeys.has(key)) throw new Error(`Duplicate assessment ${label} identities in seed source.`);
    sourceKeys.add(key);
    if (!keys.has(key)) missing.push(row);
  }
  return missing;
}

async function insertBatch<T>(
  report: ProductionSeedReport,
  bucket: string,
  total: number,
  missing: T[],
  createMany: (rows: T[]) => Promise<{ count: number }>,
) {
  const created = missing.length ? await createMany(missing) : { count: 0 };
  if (created.count !== missing.length) {
    throw new Error(`Concurrent changes prevented a complete ${bucket} insert; transaction rolled back.`);
  }
  if (created.count > 0) increment(report.created, bucket, created.count);
  if (total > created.count) increment(report.skipped, bucket, total - created.count);
}

const tupleKey = (...parts: Array<string | null>) => JSON.stringify(parts);

function newReport(): ProductionSeedReport {
  return {
    created: {},
    skipped: {},
    updated: { records: 0 },
    roster: {
      id: ASSESSMENT_ROSTER_ID,
      status: "NOT_GENERATED",
      assignments: 0,
      conflicts: 0,
      generatedNow: false,
    },
    activeAdminsPreserved: 0,
  };
}

function assertDistinctMappings(map: Map<string, string>, label: string) {
  if (new Set(map.values()).size !== map.size) {
    throw new Error(`Multiple assessment ${label} records resolve to the same existing record; no data was changed.`);
  }
}

async function createOrReuseBaseRecords(tx: SeedTx, report: ProductionSeedReport) {
  const existingEmployees = await tx.employee.findMany({
    where: {
      OR: [
        { id: { in: seedEmployees.map((row) => row.id) } },
        { employeeCode: { in: seedEmployees.map((row) => row.employeeCode) } },
        { email: { in: seedEmployees.map((row) => row.email) } },
      ],
    },
  });
  const employeeIds = new Map<string, string>();
  const missingEmployees = [];
  for (const employee of seedEmployees) {
    const row = resolveExisting(
      `employee ${employee.id}`,
      existingEmployees.filter(
        (candidate) =>
          candidate.id === employee.id ||
          candidate.employeeCode === employee.employeeCode ||
          candidate.email === employee.email,
      ),
    );
    employeeIds.set(employee.id, row?.id ?? employee.id);
    if (!row) missingEmployees.push({ ...employee, status: EmployeeStatus.ACTIVE });
  }
  assertDistinctMappings(employeeIds, "employees");
  await insertBatch(report, "employees", seedEmployees.length, missingEmployees, (data) =>
    tx.employee.createMany({ data }),
  );

  const existingBrands = await tx.brand.findMany({
    where: {
      OR: [
        { id: { in: seedBrands.map((row) => row.id) } },
        { name: { in: seedBrands.map((row) => row.name) } },
        { slug: { in: seedBrands.map((row) => row.slug) } },
      ],
    },
  });
  const brandIds = new Map<string, string>();
  const missingBrands = [];
  for (const brand of seedBrands) {
    const row = resolveExisting(
      `brand ${brand.id}`,
      existingBrands.filter(
        (candidate) =>
          candidate.id === brand.id ||
          candidate.name === brand.name ||
          candidate.slug === brand.slug,
      ),
    );
    brandIds.set(brand.id, row?.id ?? brand.id);
    if (!row) missingBrands.push(brand);
  }
  assertDistinctMappings(brandIds, "brands");
  await insertBatch(report, "brands", seedBrands.length, missingBrands, (data) =>
    tx.brand.createMany({ data }),
  );

  const mappedBrandIds = [...brandIds.values()];
  const existingProcesses = await tx.process.findMany({
    where: {
      OR: [
        { id: { in: seedProcesses.map((row) => row.id) } },
        {
          brandId: { in: mappedBrandIds },
          name: { in: seedProcesses.map((row) => row.name) },
        },
      ],
    },
  });
  const processIds = new Map<string, string>();
  const missingProcesses = [];
  for (const process of seedProcesses) {
    const brandId = requireMapped(brandIds, process.brandId, "brand");
    const row = resolveExisting(
      `process ${process.id}`,
      existingProcesses.filter(
        (candidate) =>
          candidate.id === process.id ||
          (candidate.brandId === brandId && candidate.name === process.name),
      ),
    );
    if (row && row.brandId !== brandId) {
      throw new Error(`Existing process ${process.id} belongs to a different brand; no data was changed.`);
    }
    processIds.set(process.id, row?.id ?? process.id);
    if (!row) missingProcesses.push({ ...process, brandId });
  }
  assertDistinctMappings(processIds, "processes");
  await insertBatch(report, "processes", seedProcesses.length, missingProcesses, (data) =>
    tx.process.createMany({ data }),
  );

  const existingPods = await tx.pod.findMany({
    where: {
      OR: [
        { id: { in: seedPods.map((row) => row.id) } },
        ...seedPods.map((pod) => ({
          name: pod.name,
          brandId: requireMapped(brandIds, pod.brandId, "brand"),
        })),
      ],
    },
  });
  const podIds = new Map<string, string>();
  const missingPods = [];
  for (const pod of seedPods) {
    const brandId = requireMapped(brandIds, pod.brandId, "brand");
    const leadEmployeeId = requireMapped(employeeIds, pod.leadEmployeeId, "employee");
    const row = resolveExisting(
      `pod ${pod.id}`,
      existingPods.filter(
        (candidate) =>
          candidate.id === pod.id ||
          (candidate.name === pod.name && candidate.brandId === brandId),
      ),
    );
    if (row && row.brandId !== brandId) {
      throw new Error(`Existing pod ${pod.id} belongs to a different brand; no data was changed.`);
    }
    podIds.set(pod.id, row?.id ?? pod.id);
    if (!row) missingPods.push({ ...pod, brandId, leadEmployeeId });
  }
  assertDistinctMappings(podIds, "pods");
  await insertBatch(report, "pods", seedPods.length, missingPods, (data) =>
    tx.pod.createMany({ data }),
  );

  return { employeeIds, brandIds, processIds, podIds };
}

async function createOrReuseAssociations(
  tx: SeedTx,
  report: ProductionSeedReport,
  maps: Awaited<ReturnType<typeof createOrReuseBaseRecords>>,
) {
  const { employeeIds, brandIds, processIds, podIds } = maps;
  const employeeIdList = [...employeeIds.values()];
  const brandIdList = [...brandIds.values()];
  const processIdList = [...processIds.values()];
  const podIdList = [...podIds.values()];

  const memberships = seedPodMemberships.map(([employeeKey, podKey]) => ({
    employeeId: requireMapped(employeeIds, employeeKey, "employee"),
    podId: requireMapped(podIds, podKey, "pod"),
    isActive: true,
  }));
  const existingMemberships = await tx.employeePod.findMany({
    where: { employeeId: { in: employeeIdList }, podId: { in: podIdList } },
  });
  const missingMemberships = missingRecords(
    "employee-pod membership",
    memberships,
    existingMemberships,
    (row) => tupleKey(row.employeeId, row.podId),
    (row) => tupleKey(row.employeeId, row.podId),
  );
  await insertBatch(report, "podMemberships", memberships.length, missingMemberships, (data) =>
    tx.employeePod.createMany({ data }),
  );

  const brandAssignments = seedBrandAssignments.map(([employeeKey, brandKey]) => ({
    employeeId: requireMapped(employeeIds, employeeKey, "employee"),
    brandId: requireMapped(brandIds, brandKey, "brand"),
    status: AssignmentStatus.ACTIVE,
  }));
  const existingBrandAssignments = await tx.employeeBrandAssignment.findMany({
    where: { employeeId: { in: employeeIdList }, brandId: { in: brandIdList } },
  });
  const missingBrandAssignments = missingRecords(
    "employee-brand assignment",
    brandAssignments,
    existingBrandAssignments,
    (row) => tupleKey(row.employeeId, row.brandId),
    (row) => tupleKey(row.employeeId, row.brandId),
  );
  await insertBatch(report, "brandAssignments", brandAssignments.length, missingBrandAssignments, (data) =>
    tx.employeeBrandAssignment.createMany({ data }),
  );

  const processAssignments = seedProcessAssignments.map(([employeeKey, processKey]) => ({
    employeeId: requireMapped(employeeIds, employeeKey, "employee"),
    processId: requireMapped(processIds, processKey, "process"),
    status: AssignmentStatus.ACTIVE,
  }));
  const existingProcessAssignments = await tx.employeeProcessAssignment.findMany({
    where: { employeeId: { in: employeeIdList }, processId: { in: processIdList } },
  });
  const missingProcessAssignments = missingRecords(
    "employee-process assignment",
    processAssignments,
    existingProcessAssignments,
    (row) => tupleKey(row.employeeId, row.processId),
    (row) => tupleKey(row.employeeId, row.processId),
  );
  await insertBatch(report, "processAssignments", processAssignments.length, missingProcessAssignments, (data) =>
    tx.employeeProcessAssignment.createMany({ data }),
  );

  const workingRules = seedWorkingRules.map((rule) => ({
    ...rule,
    processId: requireMapped(processIds, rule.processId, "process"),
  }));
  const existingWorkingRules = await tx.workingRule.findMany({
    where: { processId: { in: processIdList }, effectiveFrom: null, effectiveTo: null },
  });
  const missingWorkingRules = missingRecords(
    "working rule",
    workingRules,
    existingWorkingRules,
    (row) => tupleKey(row.processId, row.dayOfWeek),
    (row) => tupleKey(row.processId, row.dayOfWeek),
  );
  await insertBatch(report, "workingRules", workingRules.length, missingWorkingRules, (data) =>
    tx.workingRule.createMany({ data }),
  );

  const coverageRequirements = seedCoverageRequirements.map((row) => ({
    ...row,
    brandId: requireMapped(brandIds, row.brandId, "brand"),
    processId: requireMapped(processIds, row.processId, "process"),
    dayOfWeek: null,
    date: null,
    maxEmployees: null,
    isActive: true,
  }));
  const existingCoverageRequirements = await tx.coverageRequirement.findMany({
    where: { brandId: { in: brandIdList }, processId: { in: processIdList }, dayOfWeek: null, date: null },
  });
  const missingCoverageRequirements = missingRecords(
    "coverage requirement",
    coverageRequirements,
    existingCoverageRequirements,
    (row) => tupleKey(row.brandId, row.processId),
    (row) => tupleKey(row.brandId, row.processId),
  );
  await insertBatch(
    report,
    "coverageRequirements",
    coverageRequirements.length,
    missingCoverageRequirements,
    (data) => tx.coverageRequirement.createMany({ data }),
  );

  const weeklyOffs = seedWeeklyOffs.map(([employeeKey, dayOfWeek]) => ({
    employeeId: requireMapped(employeeIds, employeeKey, "employee"),
    dayOfWeek,
    isActive: true,
  }));
  const existingWeeklyOffs = await tx.weeklyOff.findMany({
    where: { employeeId: { in: employeeIdList }, effectiveFrom: null, effectiveTo: null },
  });
  const missingWeeklyOffs = missingRecords(
    "weekly off",
    weeklyOffs,
    existingWeeklyOffs,
    (row) => tupleKey(row.employeeId, row.dayOfWeek),
    (row) => tupleKey(row.employeeId, row.dayOfWeek),
  );
  await insertBatch(report, "weeklyOffs", weeklyOffs.length, missingWeeklyOffs, (data) =>
    tx.weeklyOff.createMany({ data }),
  );

  const publicHolidays = seedPublicHolidays.map((row) => ({
    ...row,
    brandId: requireMapped(brandIds, row.brandId, "brand"),
    processId: null,
    date: day(row.date),
  }));
  const existingPublicHolidays = await tx.publicHoliday.findMany({
    where: { OR: [{ brandId: { in: brandIdList } }, { processId: { in: processIdList } }] },
  });
  const missingPublicHolidays = missingRecords(
    "public holiday",
    publicHolidays,
    existingPublicHolidays,
    (row) => tupleKey(row.brandId, row.processId, dateKey(row.date), row.name),
    (row) => tupleKey(row.brandId, row.processId, dateKey(row.date), row.name),
  );
  await insertBatch(report, "publicHolidays", publicHolidays.length, missingPublicHolidays, (data) =>
    tx.publicHoliday.createMany({ data }),
  );

  const availability = seedAvailability.map((row) => ({
    ...row,
    employeeId: requireMapped(employeeIds, row.employeeId, "employee"),
    dayOfWeek: "dayOfWeek" in row ? row.dayOfWeek : null,
    date: "date" in row ? day(row.date) : null,
  }));
  const existingAvailability = await tx.employeeAvailability.findMany({
    where: { employeeId: { in: employeeIdList } },
  });
  const missingAvailability = missingRecords(
    "employee availability",
    availability,
    existingAvailability,
    (row) => tupleKey(row.employeeId, row.dayOfWeek ?? null, dateKey(row.date ?? null)),
    (row) => tupleKey(row.employeeId, row.dayOfWeek, dateKey(row.date)),
  );
  await insertBatch(report, "availability", availability.length, missingAvailability, (data) =>
    tx.employeeAvailability.createMany({ data }),
  );

  const leaveRequests = seedLeaveRequests.map((row) => ({
    ...row,
    employeeId: requireMapped(employeeIds, row.employeeId, "employee"),
    startDate: day(row.startDate),
    endDate: day(row.endDate),
    approvedAt: "approvedAt" in row && row.approvedAt ? new Date(row.approvedAt) : undefined,
  }));
  const existingLeaveRequests = await tx.leaveRequest.findMany({
    where: { employeeId: { in: employeeIdList } },
  });
  const missingLeaveRequests = missingRecords(
    "leave request",
    leaveRequests,
    existingLeaveRequests,
    (row) => tupleKey(row.employeeId, row.type, dateKey(row.startDate), dateKey(row.endDate)),
    (row) => tupleKey(row.employeeId, row.type, dateKey(row.startDate), dateKey(row.endDate)),
  );
  await insertBatch(report, "leaveRequests", leaveRequests.length, missingLeaveRequests, (data) =>
    tx.leaveRequest.createMany({ data }),
  );

  const compOffs = seedCompOffs.map((row) => ({
    ...row,
    employeeId: requireMapped(employeeIds, row.employeeId, "employee"),
    date: day(row.date),
    earnedDate: day(row.earnedDate),
    approvedAt: new Date(row.approvedAt),
  }));
  const existingCompOffs = await tx.compOff.findMany({ where: { employeeId: { in: employeeIdList } } });
  const missingCompOffs = missingRecords(
    "comp-off",
    compOffs,
    existingCompOffs,
    (row) => tupleKey(row.employeeId, dateKey(row.date)),
    (row) => tupleKey(row.employeeId, dateKey(row.date)),
  );
  await insertBatch(report, "compOffs", compOffs.length, missingCompOffs, (data) =>
    tx.compOff.createMany({ data }),
  );
}

async function buildSchedulerInput(
  tx: SeedTx,
  maps: Awaited<ReturnType<typeof createOrReuseBaseRecords>>,
): Promise<{ input: SchedulerInput; podByEmployee: Map<string, string> }> {
  const employeeIds = [...maps.employeeIds.values()];
  const brandIds = [...maps.brandIds.values()];
  const processIds = [...maps.processIds.values()];
  const [
    employees,
    brands,
    processes,
    workingRules,
    coverageRequirements,
    brandAssignments,
    processAssignments,
    weeklyOffs,
    availability,
    publicHolidays,
    leaves,
    compOffs,
    memberships,
  ] = await Promise.all([
    tx.employee.findMany({ where: { id: { in: employeeIds } } }),
    tx.brand.findMany({ where: { id: { in: brandIds } } }),
    tx.process.findMany({ where: { id: { in: processIds } } }),
    tx.workingRule.findMany({ where: { processId: { in: processIds } } }),
    tx.coverageRequirement.findMany({ where: { brandId: { in: brandIds }, processId: { in: processIds } } }),
    tx.employeeBrandAssignment.findMany({ where: { employeeId: { in: employeeIds }, brandId: { in: brandIds } } }),
    tx.employeeProcessAssignment.findMany({ where: { employeeId: { in: employeeIds }, processId: { in: processIds } } }),
    tx.weeklyOff.findMany({ where: { employeeId: { in: employeeIds } } }),
    tx.employeeAvailability.findMany({ where: { employeeId: { in: employeeIds } } }),
    tx.publicHoliday.findMany({ where: { OR: [{ brandId: { in: brandIds } }, { processId: { in: processIds } }] } }),
    tx.leaveRequest.findMany({ where: { employeeId: { in: employeeIds } } }),
    tx.compOff.findMany({ where: { employeeId: { in: employeeIds } } }),
    tx.employeePod.findMany({ where: { employeeId: { in: employeeIds }, isActive: true } }),
  ]);

  const podByEmployee = new Map<string, string>();
  for (const membership of memberships) {
    if (podByEmployee.has(membership.employeeId)) {
      throw new Error(`Assessment employee ${membership.employeeId} has multiple active pods; resolve this before roster generation.`);
    }
    podByEmployee.set(membership.employeeId, membership.podId);
  }

  return {
    podByEmployee,
    input: {
      month: 12,
      year: 2026,
      employees: employees.map((row) => ({
        id: row.id,
        name: `${row.firstName} ${row.lastName}`,
        status: row.status,
      })),
      brands: brands.map(({ id, name }) => ({ id, name })),
      processes: processes.map(({ id, brandId, name, isActive }) => ({ id, brandId, name, isActive })),
      workingRules: workingRules.map((row) => ({
        processId: row.processId,
        dayOfWeek: row.dayOfWeek,
        isWorkingDay: row.isWorkingDay,
        effectiveFrom: dateKey(row.effectiveFrom),
        effectiveTo: dateKey(row.effectiveTo),
      })),
      coverageRequirements: coverageRequirements.map((row) => ({
        brandId: row.brandId,
        processId: row.processId,
        dayOfWeek: row.dayOfWeek,
        date: dateKey(row.date),
        minEmployees: row.minEmployees,
        maxEmployees: row.maxEmployees,
        isActive: row.isActive,
      })),
      brandAssignments: brandAssignments.map((row) => ({
        employeeId: row.employeeId,
        brandId: row.brandId,
        status: row.status,
        startDate: dateKey(row.startDate),
        endDate: dateKey(row.endDate),
      })),
      processAssignments: processAssignments.map((row) => ({
        employeeId: row.employeeId,
        processId: row.processId,
        status: row.status,
        startDate: dateKey(row.startDate),
        endDate: dateKey(row.endDate),
      })),
      weeklyOffs: weeklyOffs.map((row) => ({
        employeeId: row.employeeId,
        dayOfWeek: row.dayOfWeek,
        effectiveFrom: dateKey(row.effectiveFrom),
        effectiveTo: dateKey(row.effectiveTo),
        isActive: row.isActive,
      })),
      availability: availability.map((row) => ({
        employeeId: row.employeeId,
        dayOfWeek: row.dayOfWeek,
        date: dateKey(row.date),
        isAvailable: row.isAvailable,
      })),
      publicHolidays: publicHolidays.map((row) => ({
        brandId: row.brandId,
        processId: row.processId,
        date: dateKey(row.date)!,
        isActive: row.isActive,
      })),
      leaves: leaves.map((row) => ({
        employeeId: row.employeeId,
        status: row.status,
        startDate: dateKey(row.startDate)!,
        endDate: dateKey(row.endDate)!,
      })),
      compOffs: compOffs.map((row) => ({
        employeeId: row.employeeId,
        date: dateKey(row.date)!,
        status: row.status,
      })),
      preferences: processAssignments.map((row) => ({
        employeeId: row.employeeId,
        processId: row.processId,
        weight: row.preferenceWeight,
      })),
    },
  };
}

async function existingAssessmentRoster(tx: SeedTx) {
  const matches = await tx.roster.findMany({
    where: {
      OR: [
        { id: ASSESSMENT_ROSTER_ID },
        { name: ASSESSMENT_ROSTER_NAME, month: 12, year: 2026 },
      ],
    },
  });
  if (matches.length > 1) {
    throw new Error("Conflicting December 2026 assessment roster identities exist; no data was changed.");
  }
  const existing = matches[0];
  if (!existing) return null;
  if (
    existing.id !== ASSESSMENT_ROSTER_ID ||
    existing.name !== ASSESSMENT_ROSTER_NAME ||
    existing.month !== 12 ||
    existing.year !== 2026 ||
    !existing.notes?.startsWith(ROSTER_MARKER)
  ) {
    throw new Error("A non-assessment roster conflicts with the December 2026 assessment roster name or ID; no data was changed.");
  }
  return existing;
}

async function populateAssessmentData(tx: SeedTx): Promise<ProductionSeedReport> {
  const report = newReport();
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY}) IS NULL AS locked`;
  const adminCountBefore = await tx.user.count({ where: { role: "ADMIN", isActive: true } });
  if (adminCountBefore < 1) {
    throw new Error("No active ADMIN account exists. Create and verify an admin before running the assessment seed.");
  }

  const maps = await createOrReuseBaseRecords(tx, report);
  await createOrReuseAssociations(tx, report, maps);

  const employeeIds = [...maps.employeeIds.values()];
  const brandIds = [...maps.brandIds.values()];
  const processIds = [...maps.processIds.values()];
  const podIds = [...maps.podIds.values()];
  const [employeeCount, brandCount, processCount, podCount] = await Promise.all([
    tx.employee.count({ where: { id: { in: employeeIds } } }),
    tx.brand.count({ where: { id: { in: brandIds } } }),
    tx.process.count({ where: { id: { in: processIds } } }),
    tx.pod.count({ where: { id: { in: podIds } } }),
  ]);
  if (employeeCount !== 32 || brandCount !== 3 || processCount !== 7 || podCount !== 4) {
    throw new Error("Assessment entity verification failed; no data was committed.");
  }

  const existingRoster = await existingAssessmentRoster(tx);
  if (existingRoster) {
    increment(report.skipped, "rosters");
    const [assignments, conflicts] = await Promise.all([
      tx.rosterAssignment.count({ where: { rosterId: existingRoster.id } }),
      tx.rosterConflict.count({ where: { rosterId: existingRoster.id } }),
    ]);
    increment(report.skipped, "rosterAssignments", assignments);
    increment(report.skipped, "rosterConflicts", conflicts);
    report.roster = {
      id: existingRoster.id,
      status: existingRoster.status,
      assignments,
      conflicts,
      generatedNow: false,
    };
  } else {
    const { input, podByEmployee } = await buildSchedulerInput(tx, maps);
    const generated = generateRoster(input);
    if (generated.assignments.length === 0) {
      throw new Error("The scheduling engine produced no December 2026 assignments; no data was committed.");
    }

    const roster = await tx.roster.create({
      data: {
        id: ASSESSMENT_ROSTER_ID,
        name: ASSESSMENT_ROSTER_NAME,
        month: 12,
        year: 2026,
        status: generated.status,
        generatedAt: new Date(),
        notes: `${ROSTER_MARKER} Generated with the scheduling engine from persisted assessment data.`,
      },
    });
    increment(report.created, "rosters");

    const assignmentResult = await tx.rosterAssignment.createMany({
      data: generated.assignments.map((assignment) => ({
        rosterId: roster.id,
        employeeId: assignment.employeeId,
        brandId: assignment.brandId,
        processId: assignment.processId,
        podId: podByEmployee.get(assignment.employeeId) ?? null,
        date: day(assignment.date),
        source: assignment.source,
      })),
      skipDuplicates: true,
    });
    increment(report.created, "rosterAssignments", assignmentResult.count);
    increment(report.skipped, "rosterAssignments", generated.assignments.length - assignmentResult.count);

    if (generated.conflicts.length > 0) {
      const conflictResult = await tx.rosterConflict.createMany({
        data: generated.conflicts.map((conflict) => ({
          rosterId: roster.id,
          brandId: conflict.brandId,
          processId: conflict.processId,
          employeeId: conflict.employeeId ?? null,
          date: day(conflict.date),
          severity: conflict.severity,
          status: conflict.status,
          reason: conflict.reason,
          requiredCount: conflict.requiredCount ?? null,
          availableCount: conflict.availableCount ?? null,
          suggestions: conflict.suggestions,
        })),
        skipDuplicates: true,
      });
      increment(report.created, "rosterConflicts", conflictResult.count);
    }

    report.roster = {
      id: roster.id,
      status: roster.status,
      assignments: assignmentResult.count,
      conflicts: generated.conflicts.length,
      generatedNow: true,
    };
  }

  const adminCountAfter = await tx.user.count({ where: { role: "ADMIN", isActive: true } });
  if (adminCountAfter !== adminCountBefore) {
    throw new Error("Active admin verification failed; transaction rolled back.");
  }
  report.activeAdminsPreserved = adminCountAfter;
  return report;
}

class DryRunRollback extends Error {
  constructor(readonly report: ProductionSeedReport) {
    super("Dry run complete; transaction rolled back.");
  }
}

export async function seedAssessmentDataset(
  prisma: PrismaClient,
  options: { dryRun?: boolean } = {},
): Promise<ProductionSeedReport> {
  validateAssessmentSeedSource();
  try {
    return await prisma.$transaction(
      async (tx) => {
        const report = await populateAssessmentData(tx);
        if (options.dryRun) throw new DryRunRollback(report);
        return report;
      },
      { maxWait: 15_000, timeout: 180_000 },
    );
  } catch (error) {
    if (error instanceof DryRunRollback) return error.report;
    throw error;
  }
}

export function validateProductionSeedCommand(env: NodeJS.ProcessEnv) {
  const mode = env.PODWISE_ASSESSMENT_SEED_MODE;
  const isDryRun = mode === "dry-run";
  const isApply = mode === "apply";
  if (!isDryRun && !isApply) {
    throw new Error("Set PODWISE_ASSESSMENT_SEED_MODE to dry-run or apply.");
  }
  if (isApply && env.NODE_ENV !== "production") {
    throw new Error("Applying assessment data requires NODE_ENV=production.");
  }
  if (isApply && env.PODWISE_CONFIRM_PRODUCTION_SEED !== "yes") {
    throw new Error("Applying assessment data requires PODWISE_CONFIRM_PRODUCTION_SEED=yes.");
  }

  const rawUrl = env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required.");
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("DATABASE_URL is not a valid PostgreSQL URL.");
  }
  const host = url.hostname.toLowerCase();
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    (!host.endsWith(".supabase.co") && !host.endsWith(".pooler.supabase.com")) ||
    url.searchParams.get("sslmode") !== "require" ||
    /^\/?podwise_e2e_/i.test(url.pathname)
  ) {
    throw new Error("Production seeding only accepts an SSL-required Supabase PostgreSQL database URL.");
  }
  return mode;
}

async function main() {
  loadEnvConfig(process.cwd(), false);
  const mode = validateProductionSeedCommand(process.env);
  const prisma = new PrismaClient();
  try {
    const report = await seedAssessmentDataset(prisma, { dryRun: mode === "dry-run" });
    console.log(mode === "dry-run" ? "Dry run complete; all database changes were rolled back." : "Assessment data committed.");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main().catch((error: unknown) => {
    const rawMessage = error instanceof Error ? error.message : "Unknown failure";
    const message = rawMessage.replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "[redacted PostgreSQL URL]");
    console.error(`Production assessment seed failed: ${message}`);
    process.exitCode = 1;
  });
}
