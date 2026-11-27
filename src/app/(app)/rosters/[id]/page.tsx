import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { RosterActions } from "./roster-actions";
import { RosterWorkspace } from "./roster-workspace";
import { getCurrentActorSafe } from "@/lib/access";

export const instant = false;

function monthDates(year: number, month: number) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${year}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`);
}

export default async function RosterDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const actor = await getCurrentActorSafe();
  const role = actor?.role;
  const { id } = await params;
  const roster = await prisma.roster.findUnique({
    where: { id },
    include: {
      assignments: { include: { employee: true, brand: true, process: true, pod: true }, orderBy: [{ date: "asc" }] },
      conflicts: { include: { brand: true, process: true, employee: true }, orderBy: [{ severity: "asc" }, { date: "asc" }] },
      auditLogs: { orderBy: { createdAt: "desc" }, take: 100 },
    },
  });
  if (!roster) notFound();

  const [processes, brands, pods, workingRules, coverageReqs, holidays, employees, sameMonthRosters] = await Promise.all([
    prisma.process.findMany({ where: { isActive: true }, include: { brand: true }, orderBy: [{ brand: { name: "asc" } }, { name: "asc" }] }),
    prisma.brand.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.pod.findMany({ where: { isActive: true }, include: { memberships: { where: { isActive: true } } }, orderBy: { name: "asc" } }),
    prisma.workingRule.findMany(),
    prisma.coverageRequirement.findMany({ where: { isActive: true } }),
    prisma.publicHoliday.findMany({ where: { isActive: true } }),
    prisma.employee.findMany({ where: { status: "ACTIVE" }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }], select: { id: true, firstName: true, lastName: true } }),
    prisma.roster.findMany({ where: { month: roster.month, year: roster.year, id: { not: roster.id } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, status: true } }),
  ]);

  const dates = monthDates(roster.year, roster.month);
  const manualEditCount = roster.assignments.filter((a) => a.source === "MANUAL").length;
  const unresolved = roster.conflicts.filter((c) => c.status === "UNRESOLVED").length;
  const tone = roster.status === "GENERATED" || roster.status === "PUBLISHED" ? "green" : roster.status === "INVALID" ? "red" : roster.status === "NEEDS_REVIEW" ? "amber" : "default";

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Rosters", href: "/rosters" }, { label: roster.name }]} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">{roster.name}</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{roster.month}/{roster.year} · Generated {roster.generatedAt ? toDateKeyUTC(roster.generatedAt) : "never"}</p>
          <div className="mt-2 flex gap-2"><Badge tone={tone}>{roster.status}</Badge><Badge>{roster.assignments.length} assignments</Badge><Badge tone={unresolved > 0 ? "red" : "green"}>{unresolved} unresolved conflicts</Badge></div>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <Link href={`/api/rosters/${roster.id}/export?type=assignments`} className="inline-flex h-9 items-center rounded-md border border-zinc-300 px-3 text-sm font-medium dark:border-zinc-700">Export assignments CSV</Link>
          <Link href={`/api/rosters/${roster.id}/export?type=conflicts`} className="inline-flex h-9 items-center rounded-md border border-zinc-300 px-3 text-sm font-medium dark:border-zinc-700">Export conflicts CSV</Link>
          <Link href={`/rosters/${roster.id}/print`} className="inline-flex h-9 items-center rounded-md border border-zinc-300 px-3 text-sm font-medium dark:border-zinc-700">Print view</Link>
          <RosterActions rosterId={roster.id} unresolvedConflicts={unresolved} manualEditCount={manualEditCount} role={role} />
        </div>
      </div>

      <RosterWorkspace
        rosterId={roster.id}
        role={role}
        month={roster.month}
        year={roster.year}
        dates={dates}
        processes={processes.map((p) => ({ id: p.id, name: p.name, brandId: p.brandId, brandName: p.brand.name }))}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
        pods={pods.map((p) => ({ id: p.id, name: p.name, memberIds: p.memberships.map((m) => m.employeeId) }))}
        employees={employees.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}` }))}
        assignments={roster.assignments.map((a) => ({
          id: a.id, date: toDateKeyUTC(a.date), employeeId: a.employeeId, employeeName: `${a.employee.firstName} ${a.employee.lastName}`,
          brandId: a.brandId, brandName: a.brand.name, processId: a.processId, processName: a.process.name,
          podId: a.podId, podName: a.pod?.name ?? null, source: a.source as "GENERATED" | "MANUAL", notes: a.notes,
        }))}
        conflicts={roster.conflicts.map((c) => ({
          id: c.id, date: toDateKeyUTC(c.date), brandId: c.brandId, brandName: c.brand?.name ?? c.brandId ?? "—",
          processId: c.processId, processName: c.process?.name ?? c.processId ?? "—", employeeId: c.employeeId,
          severity: c.severity, status: c.status, reason: c.reason, requiredCount: c.requiredCount, availableCount: c.availableCount,
          suggestions: c.suggestions,
        }))}
        workingRules={workingRules.map((r) => ({ processId: r.processId, dayOfWeek: r.dayOfWeek, isWorkingDay: r.isWorkingDay }))}
        coverageRequirements={coverageReqs.map((c) => ({ processId: c.processId, dayOfWeek: c.dayOfWeek, date: c.date ? toDateKeyUTC(c.date) : null, minEmployees: c.minEmployees }))}
        holidays={holidays.map((h) => ({ brandId: h.brandId, processId: h.processId, date: toDateKeyUTC(h.date) }))}
        auditLogs={roster.auditLogs.map((l) => ({ id: l.id, action: l.action, actor: l.actor, entity: l.entity, entityId: l.entityId, before: l.before, after: l.after, createdAt: l.createdAt.toISOString() }))}
        sameMonthRosters={sameMonthRosters.map((r) => ({ id: r.id, name: r.name, status: r.status }))}
      />
    </div>
  );
}
