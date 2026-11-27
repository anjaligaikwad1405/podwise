import { notFound } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";
import { computeBrandHealth } from "@/lib/brands/health";
import { BrandProfile } from "./brand-profile";

export const instant = false;

const TABS = ["overview", "processes", "employees", "coverage", "roster-history", "activity"] as const;
type Tab = (typeof TABS)[number];

function normalizeTab(value?: string): Tab {
  const v = (value || "").toLowerCase();
  return TABS.includes(v as Tab) ? (v as Tab) : "overview";
}

export default async function BrandDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const tab = normalizeTab(sp.tab);
  const now = new Date();
  const refMonth = now.getUTCMonth() + 1;
  const refYear = now.getUTCFullYear();

  const brand = await prisma.brand.findUnique({
    where: { id },
    include: {
      processes: {
        orderBy: { name: "asc" },
        include: {
          workingRules: { orderBy: { dayOfWeek: "asc" } },
          coverageRequirements: { where: { isActive: true }, orderBy: [{ dayOfWeek: "asc" }, { date: "asc" }] },
          processAssignments: {
            include: {
              employee: {
                select: {
                  id: true, firstName: true, lastName: true, email: true, status: true, title: true,
                  brandAssignments: { where: { brandId: id }, select: { status: true } },
                },
              },
            },
            orderBy: { employee: { lastName: "asc" } },
          },
        },
      },
      brandAssignments: {
        include: {
          employee: {
            select: {
              id: true, firstName: true, lastName: true, email: true, status: true, title: true,
              processAssignments: { where: { process: { brandId: id } }, include: { process: { select: { id: true, name: true } } } },
            },
          },
        },
        orderBy: { employee: { lastName: "asc" } },
      },
    },
  });
  if (!brand) notFound();

  const processIds = brand.processes.map((p) => p.id);
  const brandAssignmentIds = brand.brandAssignments.map((a) => `${a.employeeId}:${a.brandId}`);
  const processAssignmentIds = brand.processes.flatMap((p) => p.processAssignments.map((a) => `${a.employeeId}:${a.processId}`));
  const workingRuleIds = brand.processes.flatMap((p) => p.workingRules.map((r) => r.id));
  const coverageIds = brand.processes.flatMap((p) => p.coverageRequirements.map((c) => c.id));

  const [conflicts, rosters, auditLogs, employees] = await Promise.all([
    prisma.rosterConflict.findMany({
      where: { brandId: id },
      include: { process: { select: { name: true } }, roster: { select: { id: true, name: true, month: true, year: true, status: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 200,
    }),
    prisma.roster.findMany({
      where: { assignments: { some: { brandId: id } } },
      include: {
        _count: { select: { assignments: { where: { brandId: id } }, conflicts: { where: { brandId: id } } } },
        conflicts: { where: { brandId: id, status: "UNRESOLVED" }, select: { id: true, severity: true } },
      },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
    prisma.auditLog.findMany({
      where: {
        OR: [
          { entity: "Brand", entityId: id },
          { entity: "Process", entityId: { in: processIds.length ? processIds : ["__none__"] } },
          { entity: "WorkingRule", entityId: { in: workingRuleIds.length ? workingRuleIds : ["__none__"] } },
          { entity: "CoverageRequirement", entityId: { in: coverageIds.length ? coverageIds : ["__none__"] } },
          { entity: "EmployeeBrandAssignment", entityId: { in: brandAssignmentIds.length ? brandAssignmentIds : ["__none__"] } },
          { entity: "EmployeeProcessAssignment", entityId: { in: processAssignmentIds.length ? processAssignmentIds : ["__none__"] } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.employee.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, email: true, status: true, title: true },
    }),
  ]);

  const processes = brand.processes.map((p) => {
    const activeEligibleEmployeeIds = Array.from(new Set(
      p.processAssignments
        .filter((a) => a.status === "ACTIVE" && a.employee.status === "ACTIVE" && a.employee.brandAssignments.some((ba) => ba.status === "ACTIVE"))
        .map((a) => a.employeeId),
    ));
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      isActive: p.isActive,
      workingRules: p.workingRules.map((r) => ({ id: r.id, dayOfWeek: r.dayOfWeek, isWorkingDay: r.isWorkingDay, startTime: r.startTime, endTime: r.endTime })),
      coverageRequirements: p.coverageRequirements.map((c) => ({ id: c.id, dayOfWeek: c.dayOfWeek, date: c.date ? toDateKeyUTC(c.date) : null, minEmployees: c.minEmployees, maxEmployees: c.maxEmployees, isActive: c.isActive })),
      processAssignments: p.processAssignments.map((a) => ({
        employeeId: a.employeeId,
        status: a.status,
        preferenceWeight: a.preferenceWeight,
        employee: { id: a.employee.id, firstName: a.employee.firstName, lastName: a.employee.lastName, email: a.employee.email, status: a.employee.status, title: a.employee.title },
        brandAssigned: a.employee.brandAssignments.some((ba) => ba.status === "ACTIVE"),
      })),
      activeEligibleEmployeeIds,
    };
  });

  const health = computeBrandHealth({
    id: brand.id,
    isActive: brand.isActive,
    processes: processes.map((p) => ({
      id: p.id, name: p.name, isActive: p.isActive,
      workingRules: p.workingRules.map((r) => ({ dayOfWeek: r.dayOfWeek, isWorkingDay: r.isWorkingDay })),
      coverageRequirements: p.coverageRequirements.map((c) => ({ dayOfWeek: c.dayOfWeek, date: c.date, minEmployees: c.minEmployees, isActive: c.isActive })),
      activeEligibleEmployeeIds: p.activeEligibleEmployeeIds,
    })),
    unresolvedConflicts: conflicts.filter((c) => c.status === "UNRESOLVED").map((c) => ({ severity: c.severity as "CRITICAL" | "WARNING", reason: c.reason, processId: c.processId, date: toDateKeyUTC(c.date) })),
    referenceMonth: refMonth,
    referenceYear: refYear,
  });

  return (
    <BrandProfile
      initialTab={tab}
      referenceMonth={refMonth}
      referenceYear={refYear}
      brand={{
        id: brand.id,
        name: brand.name,
        slug: brand.slug,
        description: brand.description,
        isActive: brand.isActive,
      }}
      processes={processes}
      brandAssignments={brand.brandAssignments.map((a) => ({
        employeeId: a.employeeId,
        status: a.status,
        employee: {
          id: a.employee.id,
          firstName: a.employee.firstName,
          lastName: a.employee.lastName,
          email: a.employee.email,
          status: a.employee.status,
          title: a.employee.title,
          processAssignments: a.employee.processAssignments.map((pa) => ({ processId: pa.processId, processName: pa.process.name, status: pa.status })),
        },
      }))}
      allEmployees={employees}
      health={health}
      conflicts={conflicts.map((c) => ({
        id: c.id, date: toDateKeyUTC(c.date), severity: c.severity, status: c.status, reason: c.reason,
        processName: c.process?.name ?? null, rosterId: c.rosterId, rosterName: c.roster?.name ?? null,
        rosterStatus: c.roster?.status ?? null, requiredCount: c.requiredCount, availableCount: c.availableCount,
      }))}
      rosters={rosters.map((r) => ({
        id: r.id, name: r.name, month: r.month, year: r.year, status: r.status,
        assignmentCount: r._count.assignments, conflictCount: r._count.conflicts,
        unresolvedCritical: r.conflicts.filter((c) => c.severity === "CRITICAL").length,
        unresolvedWarning: r.conflicts.filter((c) => c.severity === "WARNING").length,
      }))}
      auditLogs={auditLogs.map((l) => ({ id: l.id, action: l.action, actor: l.actor, entity: l.entity, entityId: l.entityId, before: l.before, after: l.after, createdAt: l.createdAt.toISOString() }))}
    />
  );
}