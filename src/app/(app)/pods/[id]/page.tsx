import { notFound } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";
import { PodProfile } from "./pod-profile";

export const instant = false;

const TABS = ["overview", "employees", "processes", "coverage", "roster-history", "activity"] as const;
type Tab = (typeof TABS)[number];
function normalizeTab(v?: string): Tab { const t = (v || "").toLowerCase(); return TABS.includes(t as Tab) ? (t as Tab) : "overview"; }

export default async function PodDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const tab = normalizeTab(sp.tab);

  const pod = await prisma.pod.findUnique({
    where: { id },
    include: {
      brand: { select: { id: true, name: true, isActive: true } },
      leadEmployee: { select: { id: true, firstName: true, lastName: true } },
      memberships: {
        include: {
          employee: {
            select: {
              id: true, firstName: true, lastName: true, email: true, status: true, title: true, employeeCode: true,
              brandAssignments: { where: { status: "ACTIVE" }, select: { brandId: true, brand: { select: { name: true } } } },
              processAssignments: { where: { status: "ACTIVE" }, include: { process: { select: { id: true, name: true, brandId: true, isActive: true } } } },
              podMemberships: { where: { isActive: true }, include: { pod: { select: { id: true, name: true } } } },
            },
          },
        },
        orderBy: { employee: { lastName: "asc" } },
      },
    },
  });
  if (!pod) notFound();

  const brandId = pod.brandId;
  const brandProcesses = brandId ? await prisma.process.findMany({
    where: { brandId },
    orderBy: { name: "asc" },
    include: {
      workingRules: { select: { dayOfWeek: true, isWorkingDay: true, startTime: true, endTime: true } },
      coverageRequirements: { where: { isActive: true }, select: { dayOfWeek: true, minEmployees: true, maxEmployees: true, date: true } },
      processAssignments: { where: { status: "ACTIVE", employee: { status: "ACTIVE" } }, select: { employeeId: true, employee: { select: { brandAssignments: { where: { status: "ACTIVE" }, select: { brandId: true } } } } } },
    },
  }) : [];

  const [allEmployees, rosters, conflicts, auditLogs] = await Promise.all([
    prisma.employee.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: {
        id: true, firstName: true, lastName: true, email: true, status: true, employeeCode: true,
        brandAssignments: { where: { status: "ACTIVE" }, select: { brandId: true, brand: { select: { name: true } } } },
        podMemberships: { where: { isActive: true }, include: { pod: { select: { id: true, name: true } } } },
      },
    }),
    prisma.roster.findMany({
      where: { assignments: { some: { podId: id } } },
      include: {
        assignments: { where: { podId: id }, include: { employee: { select: { firstName: true, lastName: true } }, process: { select: { name: true } } }, orderBy: [{ date: "asc" }] },
        conflicts: { where: { processId: { in: brandProcesses.map((p) => p.id) } }, select: { id: true, severity: true, status: true, date: true, reason: true, process: { select: { name: true } } } },
      },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
    prisma.rosterConflict.findMany({
      where: { processId: { in: brandProcesses.map((p) => p.id) } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 100,
      select: { id: true, date: true, severity: true, status: true, reason: true, process: { select: { name: true } }, rosterId: true },
    }),
    prisma.auditLog.findMany({
      where: {
        OR: [
          { entity: "Pod", entityId: id },
          { entity: "EmployeePod", entityId: { contains: id } },
          { action: { in: ["POD_MEMBER_ADDED", "POD_MEMBER_REMOVED", "POD_MEMBER_TRANSFERRED", "POD_MEMBER_AUTO_DEACTIVATED"] }, entityId: { contains: id } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  const activeMembers = pod.memberships.filter((m) => m.isActive);
  const inactiveMembers = pod.memberships.filter((m) => !m.isActive);

  const mappedMembers = pod.memberships.map((m) => {
    const activeBrand = m.employee.brandAssignments.map((ba) => ba.brand.name);
    const currentPod = m.employee.podMemberships.find((pm) => pm.isActive)?.pod ?? null;
    const eligibleBrandProcessIds = m.employee.processAssignments.filter((pa) => pa.status === "ACTIVE" && pa.process.brandId === brandId && pa.process.isActive).map((pa) => pa.process.id);
    return {
      employeeId: m.employeeId,
      joinedAt: m.joinedAt.toISOString(),
      isActive: m.isActive,
      employee: {
        id: m.employee.id, firstName: m.employee.firstName, lastName: m.employee.lastName, email: m.employee.email,
        status: m.employee.status, title: m.employee.title, employeeCode: m.employee.employeeCode,
        activeBrands: activeBrand,
        currentPodId: currentPod?.id ?? null,
        currentPodName: currentPod?.name ?? null,
        eligibleBrandProcessIds,
      },
    };
  });

  const mappedProcesses = brandProcesses.map((p) => {
    const eligibleActiveIds = Array.from(new Set(p.processAssignments.filter((a) => a.employee.brandAssignments.some((ba) => ba.brandId === brandId)).map((a) => a.employeeId)));
    const podEligibleCount = activeMembers.filter((m) => m.isActive && m.employee.status === "ACTIVE" && eligibleActiveIds.includes(m.employeeId)).length;
    return {
      id: p.id,
      name: p.name,
      isActive: p.isActive,
      workingRules: p.workingRules.map((r) => ({ dayOfWeek: r.dayOfWeek, isWorkingDay: r.isWorkingDay, startTime: r.startTime, endTime: r.endTime })),
      coverageRequirements: p.coverageRequirements.map((c) => ({ dayOfWeek: c.dayOfWeek, minEmployees: c.minEmployees, maxEmployees: c.maxEmployees, date: c.date ? toDateKeyUTC(c.date) : null })),
      eligibleActiveEmployeeCount: eligibleActiveIds.length,
      podEligibleCount,
    };
  });

  return (
    <PodProfile
      initialTab={tab}
      pod={{
        id: pod.id, name: pod.name, description: pod.description, isActive: pod.isActive, createdAt: pod.createdAt.toISOString(),
        brandId: pod.brandId, brandName: pod.brand?.name ?? null, brandIsActive: pod.brand?.isActive ?? null,
        leadEmployeeId: pod.leadEmployeeId, leadName: pod.leadEmployee ? `${pod.leadEmployee.firstName} ${pod.leadEmployee.lastName}` : null,
      }}
      memberships={mappedMembers}
      activeMemberCount={activeMembers.filter((m) => m.employee.status === "ACTIVE").length}
      inactiveMemberCount={inactiveMembers.length}
      processes={mappedProcesses}
      allEmployees={allEmployees.map((e) => ({
        id: e.id, firstName: e.firstName, lastName: e.lastName, email: e.email, status: e.status, employeeCode: e.employeeCode,
        brandNames: e.brandAssignments.map((ba) => ba.brand.name),
        brandIds: e.brandAssignments.map((ba) => ba.brandId),
        currentPodId: e.podMemberships[0]?.pod.id ?? null,
        currentPodName: e.podMemberships[0]?.pod.name ?? null,
      }))}
      allPods={(await prisma.pod.findMany({ where: { isActive: true, ...(brandId ? { brandId } : {}) }, orderBy: { name: "asc" }, select: { id: true, name: true } })).map((p) => ({ id: p.id, name: p.name }))}
      rosters={rosters.map((r) => ({
        id: r.id, name: r.name, month: r.month, year: r.year, status: r.status,
        assignments: r.assignments.map((a) => ({ date: toDateKeyUTC(a.date), employeeName: `${a.employee.firstName} ${a.employee.lastName}`, processName: a.process.name, source: a.source })),
        conflictCount: r.conflicts.length,
        unresolvedConflictCount: r.conflicts.filter((c) => c.status === "UNRESOLVED").length,
      }))}
      conflicts={conflicts.map((c) => ({ id: c.id, date: toDateKeyUTC(c.date), severity: c.severity, status: c.status, reason: c.reason, processName: c.process?.name ?? null, rosterId: c.rosterId }))}
      auditLogs={auditLogs.map((l) => ({ id: l.id, action: l.action, actor: l.actor, entity: l.entity, entityId: l.entityId, before: l.before, after: l.after, createdAt: l.createdAt.toISOString() }))}
    />
  );
}