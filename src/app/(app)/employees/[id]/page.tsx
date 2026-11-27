import { notFound } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";
import { EmployeeDetail } from "./employee-detail";

export const instant = false;

const TABS = ["overview", "assignments", "availability", "roster-history", "activity"] as const;
type Tab = (typeof TABS)[number];

function normalizeTab(value?: string): Tab {
  const v = (value || "").toLowerCase();
  if (TABS.includes(v as Tab)) return v as Tab;
  // legacy tab names
  if (v === "weekly offs" || v === "weeklyoffs" || v === "leaves" || v === "comp-offs" || v === "compoffs") return "availability";
  if (v === "schedule") return "roster-history";
  return "overview";
}

export default async function EmployeeDetailPage({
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
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const [employee, brands, processes, pods, rosters] = await Promise.all([
    prisma.employee.findUnique({
      where: { id },
      include: {
        brandAssignments: { include: { brand: true }, orderBy: { brand: { name: "asc" } } },
        processAssignments: { include: { process: { include: { brand: true } } }, orderBy: { process: { name: "asc" } } },
        availability: { orderBy: [{ date: "desc" }, { dayOfWeek: "asc" }] },
        weeklyOffs: { orderBy: { dayOfWeek: "asc" } },
        leaveRequests: { orderBy: { startDate: "desc" } },
        compOffs: { orderBy: { date: "desc" } },
        podMemberships: { include: { pod: { include: { brand: true } } }, orderBy: { pod: { name: "asc" } } },
      },
    }),
    prisma.brand.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.process.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, brandId: true, brand: { select: { name: true } } } }),
    prisma.pod.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, brandId: true, brand: { select: { name: true } } } }),
    prisma.roster.findMany({ orderBy: [{ year: "desc" }, { month: "desc" }], select: { id: true, name: true, month: true, year: true, status: true } }),
  ]);
  if (!employee) notFound();

  const assignedProcessIds = employee.processAssignments.filter((a) => a.status === "ACTIVE").map((a) => a.processId);

  const [scheduleAssignments, futureAssignments, auditLogs, processStaffing, futureConflicts] = await Promise.all([
    prisma.rosterAssignment.findMany({
      where: { employeeId: id },
      include: { brand: true, process: true, pod: true, roster: true },
      orderBy: [{ date: "desc" }, { roster: { year: "desc" } }],
    }),
    prisma.rosterAssignment.count({ where: { employeeId: id, date: { gte: today } } }),
    prisma.auditLog.findMany({
      where: { entity: "Employee", entityId: id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    assignedProcessIds.length > 0
      ? prisma.employeeProcessAssignment.groupBy({
          by: ["processId"],
          where: { processId: { in: assignedProcessIds }, status: "ACTIVE", employee: { status: "ACTIVE" } },
          _count: { employeeId: true },
        })
      : Promise.resolve([]),
    prisma.rosterConflict.findMany({
      where: {
        status: "UNRESOLVED",
        date: { gte: today },
        OR: [
          { employeeId: id },
          { processId: { in: assignedProcessIds.length ? assignedProcessIds : ["__none__"] } },
        ],
      },
      select: { id: true, date: true, severity: true, reason: true, brand: { select: { name: true } }, process: { select: { name: true } }, rosterId: true },
      orderBy: { date: "asc" },
      take: 10,
    }),
  ]);

  const staffingByProcess = new Map(processStaffing.map((p) => [p.processId, p._count.employeeId]));

  return (
    <EmployeeDetail
      key={tab}
      initialTab={tab}
      employee={{
        id: employee.id,
        employeeCode: employee.employeeCode,
        firstName: employee.firstName,
        lastName: employee.lastName,
        email: employee.email,
        title: employee.title,
        status: employee.status,
        brandAssignments: employee.brandAssignments.map((a) => ({ brandId: a.brandId, brandName: a.brand.name, status: a.status })),
        processAssignments: employee.processAssignments.map((a) => ({
          processId: a.processId,
          processName: a.process.name,
          brandName: a.process.brand.name,
          brandId: a.process.brandId,
          status: a.status,
          preferenceWeight: a.preferenceWeight,
          activeStaffCount: staffingByProcess.get(a.processId) ?? 0,
        })),
        availability: employee.availability.map((a) => ({ id: a.id, date: a.date ? toDateKeyUTC(a.date) : null, dayOfWeek: a.dayOfWeek, isAvailable: a.isAvailable, notes: a.notes })),
        weeklyOffs: employee.weeklyOffs.map((w) => ({ id: w.id, dayOfWeek: w.dayOfWeek, isActive: w.isActive })),
        leaves: employee.leaveRequests.map((l) => ({ id: l.id, type: l.type, status: l.status, startDate: toDateKeyUTC(l.startDate), endDate: toDateKeyUTC(l.endDate), reason: l.reason })),
        compOffs: employee.compOffs.map((c) => ({ id: c.id, date: toDateKeyUTC(c.date), status: c.status, reason: c.reason })),
        podMemberships: employee.podMemberships.map((m) => ({ podId: m.podId, podName: m.pod.name, isActive: m.isActive, brandName: m.pod.brand?.name ?? null, isLead: m.pod.leadEmployeeId === employee.id })),
      }}
      brands={brands}
      processes={processes.map((p) => ({ id: p.id, name: p.name, brandId: p.brandId, brandName: p.brand.name }))}
      pods={pods.map((p) => ({ id: p.id, name: p.name, brandId: p.brandId, brandName: p.brand?.name ?? null }))}
      rosters={rosters}
      scheduleAssignments={scheduleAssignments.map((a) => ({
        id: a.id,
        date: toDateKeyUTC(a.date),
        rosterId: a.rosterId,
        rosterName: a.roster.name,
        rosterStatus: a.roster.status,
        month: a.roster.month,
        year: a.roster.year,
        brandName: a.brand.name,
        processName: a.process.name,
        podName: a.pod?.name ?? null,
        source: a.source,
      }))}
      futureAssignments={futureAssignments}
      auditLogs={auditLogs.map((l) => ({ id: l.id, action: l.action, actor: l.actor, entity: l.entity, entityId: l.entityId, before: l.before, after: l.after, createdAt: l.createdAt.toISOString() }))}
      futureConflicts={futureConflicts.map((c) => ({ id: c.id, date: toDateKeyUTC(c.date), severity: c.severity, reason: c.reason, brandName: c.brand?.name ?? null, processName: c.process?.name ?? null, rosterId: c.rosterId }))}
    />
  );
}