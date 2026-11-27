import Link from "next/link";
import { connection } from "next/server";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarPlus,
  CalendarRange,
  CheckCircle2,
  Clock3,
  Network,
  ShieldAlert,
  UserPlus,
  Users,
  Workflow,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const instant = false;

function daysFromNow(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
}

function rosterTone(status: string) {
  if (status === "PUBLISHED") return "green" as const;
  if (status === "GENERATED") return "blue" as const;
  if (status === "NEEDS_REVIEW") return "amber" as const;
  if (status === "INVALID") return "red" as const;
  return "default" as const;
}

function severityStyles(severity: "critical" | "warning" | "healthy") {
  if (severity === "critical") return { icon: ShieldAlert, badge: "red" as const, label: "Critical", text: "text-red-700 dark:text-red-300", bg: "bg-red-50 dark:bg-red-950/20 border-red-200/80 dark:border-red-900/50" };
  if (severity === "warning") return { icon: AlertTriangle, badge: "amber" as const, label: "Warning", text: "text-amber-700 dark:text-amber-300", bg: "bg-amber-50 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-900/50" };
  return { icon: CheckCircle2, badge: "green" as const, label: "Healthy", text: "text-emerald-700 dark:text-emerald-300", bg: "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-900/50" };
}

function actionLabel(action: string) {
  return action.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export default async function DashboardPage() {
  await connection();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  const in14 = daysFromNow(14);

  const [
    employeeCount,
    activeBrandCount,
    activePodCount,
    activeProcessCount,
    latestRosters,
    criticalConflicts,
    upcomingLeaves,
    upcomingCompOffs,
    brands,
    monthConflicts,
    recentAudit,
  ] = await Promise.all([
    prisma.employee.count(),
    prisma.brand.count({ where: { isActive: true } }),
    prisma.pod.count({ where: { isActive: true } }),
    prisma.process.count({ where: { isActive: true } }),
    prisma.roster.findMany({
      orderBy: [{ year: "desc" }, { month: "desc" }, { generatedAt: "desc" }],
      take: 5,
      include: { _count: { select: { assignments: true, conflicts: { where: { status: "UNRESOLVED" } } } } },
    }),
    prisma.rosterConflict.findMany({
      where: { status: "UNRESOLVED", severity: "CRITICAL" },
      orderBy: [{ date: "asc" }, { createdAt: "desc" }],
      take: 6,
      include: { brand: true, process: true, roster: true },
    }),
    prisma.leaveRequest.findMany({
      where: { status: "APPROVED", endDate: { gte: now }, startDate: { lte: in14 } },
      include: { employee: true },
      orderBy: { startDate: "asc" },
      take: 8,
    }),
    prisma.compOff.findMany({
      where: { status: { in: ["AVAILABLE", "USED"] }, date: { gte: now, lte: in14 } },
      include: { employee: true },
      orderBy: { date: "asc" },
      take: 8,
    }),
    prisma.brand.findMany({
      where: { isActive: true },
      include: {
        processes: {
          where: { isActive: true },
          include: {
            processAssignments: { where: { status: "ACTIVE" }, select: { employeeId: true } },
            coverageRequirements: { where: { isActive: true }, select: { id: true } },
          },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.rosterConflict.findMany({
      where: { status: "UNRESOLVED", date: { gte: monthStart, lte: monthEnd } },
      select: { date: true, processId: true, brandId: true, severity: true },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { roster: { select: { name: true } } },
    }),
  ]);

  const understaffedDays = new Set(monthConflicts.map((c) => `${toDateKeyUTC(c.date)}|${c.processId}`)).size;
  const latestRoster = latestRosters[0] ?? null;

  const brandHealth = brands.map((b) => {
    const bConflicts = monthConflicts.filter((c) => c.brandId === b.id);
    const atRisk = new Set(bConflicts.map((c) => `${toDateKeyUTC(c.date)}|${c.processId}`)).size;
    const singleResource = b.processes.filter((p) => p.processAssignments.length === 1).map((p) => p.name);
    const hasConflictRisk = atRisk > 0;
    const hasDependencyRisk = singleResource.length > 0;
    return { brand: b, atRisk, singleResource, hasConflictRisk, hasDependencyRisk };
  });

  type AttentionItem = { id: string; severity: "critical" | "warning"; title: string; detail: string; href: string; cta: string };
  const attention: AttentionItem[] = [];
  for (const c of criticalConflicts.slice(0, 4)) {
    attention.push({
      id: `conf-${c.id}`,
      severity: "critical",
      title: `Critical conflict: ${c.brand?.name ?? "Brand"} / ${c.process?.name ?? "Process"}`,
      detail: `${toDateKeyUTC(c.date)} — ${c.reason}`,
      href: `/rosters/${c.rosterId}`,
      cta: "View roster",
    });
  }
  if (understaffedDays > 0) {
    attention.push({
      id: "understaffed",
      severity: "critical",
      title: `${understaffedDays} understaffed process-day${understaffedDays === 1 ? "" : "s"} this month`,
      detail: "Unresolved conflicts are affecting scheduled coverage in the current month window.",
      href: latestRoster ? `/rosters/${latestRoster.id}` : "/rosters",
      cta: latestRoster ? "Open latest roster" : "View rosters",
    });
  }
  for (const b of brandHealth.filter((x) => x.hasDependencyRisk).slice(0, 3)) {
    attention.push({
      id: `dep-${b.brand.id}`,
      severity: "warning",
      title: `Single-resource dependency: ${b.brand.name}`,
      detail: `Only one active employee assigned to ${b.singleResource.join(", ")}. ${b.hasConflictRisk ? "Active coverage conflicts also exist." : "No unresolved conflicts, but coverage risk remains."}`,
      href: `/brands/${b.brand.id}`,
      cta: "View brand",
    });
  }
  const upcomingAvailabilityIssues = upcomingLeaves.length + upcomingCompOffs.length;
  if (upcomingAvailabilityIssues > 0) {
    attention.push({
      id: "availability",
      severity: "warning",
      title: `${upcomingAvailabilityIssues} upcoming availability event${upcomingAvailabilityIssues === 1 ? "" : "s"} (next 14 days)`,
      detail: "Approved leaves and comp-offs may affect coverage. Review assignments before affected dates.",
      href: "/employees",
      cta: "Review employees",
    });
  }

  const quickActions = [
    { href: "/rosters", label: "Generate Roster", description: "Create or regenerate monthly coverage", icon: CalendarPlus },
    { href: "/employees", label: "Add Employee", description: "Add staff and manage availability", icon: UserPlus },
    { href: "/brands/new", label: "Onboard Brand", description: "Set up brand, processes, and rules", icon: Building2 },
    { href: "/pods", label: "Manage Pods", description: "Organize teams and pod leads", icon: Network },
  ];

  const kpis = [
    { label: "Total Employees", value: employeeCount, icon: Users, detail: "All employee records" },
    { label: "Active Brands", value: activeBrandCount, icon: Building2, detail: "Currently active brands" },
    { label: "Active Pods", value: activePodCount, icon: Network, detail: "Operational pods" },
    { label: "Active Processes", value: activeProcessCount, icon: Workflow, detail: "Schedulable processes" },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">Workforce operations</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-3xl">Dashboard</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Monitor workforce coverage, roster readiness, and operational risks.</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
          <CalendarClock className="h-4 w-4" />
          <span>{format(now, "EEEE, MMM d, yyyy")}</span>
        </div>
      </div>

      {/* 2. Quick Actions */}
      <section aria-labelledby="quick-actions">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="quick-actions" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Quick Actions</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {quickActions.map((a) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.href}
                href={a.href}
                className="group rounded-xl border border-zinc-200/80 bg-white p-4 shadow-sm shadow-zinc-950/5 transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:border-zinc-800/80 dark:bg-[#111827] dark:hover:border-zinc-700 dark:focus-visible:ring-zinc-600"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-zinc-100 p-2 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-zinc-950 dark:text-zinc-50">{a.label}</div>
                      <ArrowRight className="h-4 w-4 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:text-zinc-600 dark:group-hover:text-zinc-300" />
                    </div>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{a.description}</p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Workforce KPI overview */}
      <section aria-labelledby="workforce-overview">
        <h2 id="workforce-overview" className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">Workforce Overview</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((k) => {
            const Icon = k.icon;
            return (
              <Card key={k.label}>
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">{k.label}</p>
                      <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">{k.value}</p>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{k.detail}</p>
                    </div>
                    <div className="rounded-lg bg-zinc-100 p-2 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      <Icon className="h-5 w-5" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* 4. Latest Roster and Needs Attention */}
      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Roster Overview</CardTitle>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Latest roster readiness and recent roster status.</p>
            </div>
            {latestRoster && <Link href={`/rosters/${latestRoster.id}`} className="text-sm font-medium text-zinc-700 underline-offset-4 hover:underline dark:text-zinc-300">View latest</Link>}
          </CardHeader>
          <CardContent className="space-y-4">
            {latestRoster ? (
              <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-zinc-800/80 dark:bg-zinc-900/30">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-sm text-zinc-500 dark:text-zinc-400">Latest roster</div>
                    <Link href={`/rosters/${latestRoster.id}`} className="mt-1 block text-lg font-semibold text-zinc-950 hover:underline dark:text-zinc-50">{latestRoster.name}</Link>
                    <div className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      {format(new Date(Date.UTC(latestRoster.year, latestRoster.month - 1, 1)), "MMMM yyyy")}
                      {latestRoster.updatedAt ? ` · Updated ${format(latestRoster.updatedAt, "MMM d, yyyy HH:mm")}` : ""}
                    </div>
                  </div>
                  <Badge tone={rosterTone(latestRoster.status)}>{latestRoster.status}</Badge>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md bg-white p-3 dark:bg-zinc-950/40"><div className="text-xs text-zinc-500">Assignments</div><div className="mt-1 text-xl font-semibold">{latestRoster._count.assignments}</div></div>
                  <div className="rounded-md bg-white p-3 dark:bg-zinc-950/40"><div className="text-xs text-zinc-500">Unresolved conflicts</div><div className="mt-1 text-xl font-semibold">{latestRoster._count.conflicts}</div></div>
                  <div className="rounded-md bg-white p-3 dark:bg-zinc-950/40"><div className="text-xs text-zinc-500">Status</div><div className="mt-1 text-sm font-medium">{latestRoster.status === "PUBLISHED" ? "Published to team" : latestRoster.status === "GENERATED" ? "Generated, not published" : latestRoster.status}</div></div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">No rosters generated yet. Create the first roster to see coverage status here.</div>
            )}

            <div className="space-y-2">
              {latestRosters.map((r) => (
                <div key={r.id} className="flex flex-col gap-2 border-b border-zinc-100 py-3 last:border-0 last:pb-0 dark:border-zinc-800/80 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/rosters/${r.id}`} className="font-medium text-zinc-900 hover:underline dark:text-zinc-100">{r.name}</Link>
                      <Badge tone={rosterTone(r.status)}>{r.status}</Badge>
                    </div>
                    <div className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                      {format(new Date(Date.UTC(r.year, r.month - 1, 1)), "MMM yyyy")} · {r._count.assignments} assignments · {r._count.conflicts} unresolved conflicts
                    </div>
                  </div>
                  <Link href={`/rosters/${r.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50">
                    View <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Needs Attention</CardTitle>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Actionable risks across coverage, conflicts, and dependencies.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            {attention.length === 0 ? (
              <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/70 p-4 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-200">
                <div className="flex items-center gap-2 font-medium"><CheckCircle2 className="h-4 w-4" />No urgent operational risks detected</div>
                <p className="mt-1 text-emerald-700/90 dark:text-emerald-300/90">Coverage conflicts and dependency warnings will appear here when action is needed.</p>
              </div>
            ) : (
              attention.map((item) => {
                const s = severityStyles(item.severity);
                const Icon = s.icon;
                return (
                  <div key={item.id} className={`rounded-lg border p-3 ${s.bg}`}>
                    <div className="flex items-start gap-3">
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${s.text}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{item.title}</p>
                          <Badge tone={s.badge}>{s.label}</Badge>
                        </div>
                        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{item.detail}</p>
                        <Link href={item.href} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-zinc-800 hover:underline dark:text-zinc-200">
                          {item.cta} <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* 5. Upcoming Leaves and Brand Health */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Upcoming Leaves & Comp-offs</CardTitle>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Approved availability changes in the next 14 days.</p>
          </CardHeader>
          <CardContent>
            {upcomingLeaves.length === 0 && upcomingCompOffs.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg border border-dashed border-zinc-300 px-4 py-5 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                <CalendarRange className="h-4 w-4 shrink-0" />
                <span>No upcoming leaves or comp-offs in the next 14 days.</span>
              </div>
            ) : (
              <div className="space-y-2">
                {upcomingLeaves.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200/70 px-3 py-2.5 dark:border-zinc-800/80">
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{l.employee.firstName} {l.employee.lastName}</div>
                      <div className="text-sm text-zinc-500 dark:text-zinc-400">Leave · {l.type.toLowerCase()}</div>
                    </div>
                    <div className="shrink-0 text-right text-sm text-zinc-600 dark:text-zinc-300">
                      {toDateKeyUTC(l.startDate)}
                      {toDateKeyUTC(l.startDate) !== toDateKeyUTC(l.endDate) ? ` – ${toDateKeyUTC(l.endDate)}` : ""}
                    </div>
                  </div>
                ))}
                {upcomingCompOffs.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200/70 px-3 py-2.5 dark:border-zinc-800/80">
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{c.employee.firstName} {c.employee.lastName}</div>
                      <div className="text-sm text-zinc-500 dark:text-zinc-400">Comp-off · {c.status.toLowerCase()}</div>
                    </div>
                    <div className="shrink-0 text-sm text-zinc-600 dark:text-zinc-300">{toDateKeyUTC(c.date)}</div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Brand Health</CardTitle>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Operational conflicts and staffing dependency risks by brand.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            {brandHealth.map(({ brand, atRisk, singleResource, hasConflictRisk, hasDependencyRisk }) => {
              const status = hasConflictRisk ? { label: `${atRisk} at-risk process-day${atRisk === 1 ? "" : "s"}`, tone: "red" as const } : hasDependencyRisk ? { label: "Dependency risk", tone: "amber" as const } : { label: "Healthy", tone: "green" as const };
              return (
                <div key={brand.id} className="rounded-lg border border-zinc-200/80 p-4 dark:border-zinc-800/80">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link href={`/brands/${brand.id}`} className="font-medium text-zinc-950 hover:underline dark:text-zinc-50">{brand.name}</Link>
                      <div className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{brand.processes.length} active process{brand.processes.length === 1 ? "" : "es"}</div>
                    </div>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <span className={`rounded-full px-2 py-1 ${hasConflictRisk ? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"}`}>
                      {hasConflictRisk ? "Coverage conflicts" : "No unresolved conflicts"}
                    </span>
                    <span className={`rounded-full px-2 py-1 ${hasDependencyRisk ? "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"}`}>
                      {hasDependencyRisk ? "Single-resource dependency" : "No dependency warning"}
                    </span>
                  </div>
                  {singleResource.length > 0 && (
                    <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">Single-resource: {singleResource.join(", ")}</p>
                  )}
                </div>
              );
            })}
            {brandHealth.length === 0 && <p className="text-sm text-zinc-500 dark:text-zinc-400">No active brands found.</p>}
          </CardContent>
        </Card>
      </div>

      {/* 6. Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Latest audit events from roster and scheduling operations.</p>
        </CardHeader>
        <CardContent>
          {recentAudit.length === 0 ? (
            <div className="flex items-center gap-3 rounded-lg border border-dashed border-zinc-300 px-4 py-5 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              <Clock3 className="h-4 w-4 shrink-0" />
              <span>No recent activity yet. Actions like generation, edits, and publishing will appear here.</span>
            </div>
          ) : (
            <div className="space-y-3">
              {recentAudit.map((a) => (
                <div key={a.id} className="flex flex-col gap-1 border-b border-zinc-100 py-3 last:border-0 last:pb-0 dark:border-zinc-800/80 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">{actionLabel(a.action)}</span>
                      <span className="text-sm text-zinc-500 dark:text-zinc-400">{a.entity}{a.roster?.name ? ` · ${a.roster.name}` : ""}</span>
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">Actor: {a.actor}</div>
                  </div>
                  <div className="text-sm text-zinc-500 dark:text-zinc-400">{format(a.createdAt, "MMM d, yyyy HH:mm")}</div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}