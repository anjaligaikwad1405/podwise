"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  assignEmployeeToBrand,
  createProcess,
  removeEmployeeFromBrand,
  toggleProcessActive,
  toggleProcessAssignment,
  updateBrand,
  updateProcess,
  upsertCoverageRequirement,
  upsertWorkingRule,
} from "@/lib/actions/brands";
import { brandHealthLabel, brandHealthTone, type BrandHealthResult } from "@/lib/brands/health";
import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  Activity,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Edit3,
  Layers3,
  Plus,
  ShieldAlert,
  UserPlus,
  Users,
  Workflow,
} from "lucide-react";

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
type Day = (typeof DAYS)[number];
const TABS = [
  { key: "overview", label: "Overview", icon: Building2 },
  { key: "processes", label: "Processes", icon: Workflow },
  { key: "employees", label: "Employees", icon: Users },
  { key: "coverage", label: "Coverage", icon: CalendarDays },
  { key: "roster-history", label: "Roster History", icon: Layers3 },
  { key: "activity", label: "Activity", icon: Activity },
] as const;
type TabKey = (typeof TABS)[number]["key"];

type Process = {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  workingRules: { id: string; dayOfWeek: Day; isWorkingDay: boolean; startTime: string | null; endTime: string | null }[];
  coverageRequirements: { id: string; dayOfWeek: Day | null; date: string | null; minEmployees: number; maxEmployees: number | null; isActive: boolean }[];
  processAssignments: { employeeId: string; status: "ACTIVE" | "INACTIVE"; preferenceWeight: number; employee: { id: string; firstName: string; lastName: string; email: string; status: "ACTIVE" | "INACTIVE"; title: string | null }; brandAssigned: boolean }[];
  activeEligibleEmployeeIds: string[];
};

type BrandAssignment = {
  employeeId: string;
  status: "ACTIVE" | "INACTIVE";
  employee: {
    id: string; firstName: string; lastName: string; email: string; status: "ACTIVE" | "INACTIVE"; title: string | null;
    processAssignments: { processId: string; processName: string; status: "ACTIVE" | "INACTIVE" }[];
  };
};

type ActionRes = { ok: true; data?: unknown } | { ok: false; error: string };

type Props = {
  initialTab: TabKey;
  referenceMonth: number;
  referenceYear: number;
  brand: { id: string; name: string; slug: string; description: string | null; isActive: boolean };
  processes: Process[];
  brandAssignments: BrandAssignment[];
  allEmployees: { id: string; firstName: string; lastName: string; email: string; status: "ACTIVE" | "INACTIVE"; title: string | null }[];
  health: BrandHealthResult;
  conflicts: { id: string; date: string; severity: string; status: string; reason: string; processName: string | null; rosterId: string; rosterName: string | null; rosterStatus: string | null; requiredCount: number | null; availableCount: number | null }[];
  rosters: { id: string; name: string; month: number; year: number; status: string; assignmentCount: number; conflictCount: number; unresolvedCritical: number; unresolvedWarning: number }[];
  auditLogs: { id: string; action: string; actor: string; entity: string; entityId: string | null; before: unknown; after: unknown; createdAt: string }[];
};

function fmtDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
function actionLabel(action: string) {
  return action.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
function rosterStatusTone(status: string) {
  if (status === "PUBLISHED") return "green" as const;
  if (status === "GENERATED") return "blue" as const;
  if (status === "NEEDS_REVIEW" || status === "INVALID") return status === "INVALID" ? "red" as const : "amber" as const;
  return "default" as const;
}

export function BrandProfile(props: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const tab = props.initialTab;
  const [editBrand, setEditBrand] = useState(false);
  const [processDrawer, setProcessDrawer] = useState<{ mode: "create" | "edit"; process?: Process } | null>(null);
  const [assignEmployeeOpen, setAssignEmployeeOpen] = useState(false);

  function setTab(next: TabKey) {
    router.replace(`${pathname}?tab=${next}`, { scroll: false });
  }

  const activeAssignments = props.brandAssignments.filter((a) => a.status === "ACTIVE");
  const activeProcesses = props.processes.filter((p) => p.isActive);

  function run(fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) {
    start(async () => {
      const res = await fn(fd);
      toast({ title: res.ok ? success : res.error, tone: res.ok ? "success" : "error" });
      if (res.ok) onSuccess?.();
    });
  }

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Brands", href: "/brands" }, { label: props.brand.name }]} />

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">{props.brand.name}</h1>
                <Badge tone={props.brand.isActive ? "green" : "default"}>{props.brand.isActive ? "Active" : "Inactive"}</Badge>
                <Badge tone={brandHealthTone(props.health.level)}>{brandHealthLabel(props.health.level)}</Badge>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
                <span>/{props.brand.slug}</span>
                <span>{props.processes.length} process(es)</span>
                <span>{activeAssignments.length} active employee assignment(s)</span>
              </div>
              {props.brand.description && <p className="mt-2 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">{props.brand.description}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditBrand(true)}><Edit3 className="h-4 w-4" />Edit brand</Button>
              <Button variant="secondary" size="sm" onClick={() => setAssignEmployeeOpen(true)}><UserPlus className="h-4 w-4" />Assign employee</Button>
              <Button size="sm" onClick={() => setProcessDrawer({ mode: "create" })}><Plus className="h-4 w-4" />New process</Button>
            </div>
          </div>
          <div className="border-t border-zinc-200/80 px-3 py-2 dark:border-zinc-800/80 sm:px-6">
            <div className="flex flex-wrap gap-1">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button key={t.key} onClick={() => setTab(t.key)} className={cn("inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors", active ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100")}>
                    <Icon className="h-4 w-4" />{t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {tab === "overview" && <OverviewTab {...props} activeProcesses={activeProcesses} activeAssignments={activeAssignments} onEditBrand={() => setEditBrand(true)} />}
      {tab === "processes" && <ProcessesTab {...props} onCreate={() => setProcessDrawer({ mode: "create" })} onEdit={(p) => setProcessDrawer({ mode: "edit", process: p })} />}
      {tab === "employees" && <EmployeesTab {...props} onAssign={() => setAssignEmployeeOpen(true)} />}
      {tab === "coverage" && <CoverageTab {...props} />}
      {tab === "roster-history" && <RosterHistoryTab rosters={props.rosters} conflicts={props.conflicts} />}
      {tab === "activity" && <ActivityTab auditLogs={props.auditLogs} />}

      <BrandEditDrawer key={editBrand ? `brand-edit-${props.brand.id}` : "brand-edit-closed"} open={editBrand} onClose={() => setEditBrand(false)} brand={props.brand} pending={pending} run={run} />
      <ProcessDrawer key={processDrawer ? `${processDrawer.mode}-${processDrawer.process?.id ?? "new"}` : "process-closed"} open={!!processDrawer} onClose={() => setProcessDrawer(null)} brandId={props.brand.id} mode={processDrawer?.mode ?? "create"} process={processDrawer?.process} brandAssignments={props.brandAssignments} pending={pending} run={run} />
      <AssignBrandEmployeeDrawer key={assignEmployeeOpen ? "assign-open" : "assign-closed"} open={assignEmployeeOpen} onClose={() => setAssignEmployeeOpen(false)} brandId={props.brand.id} allEmployees={props.allEmployees} assignedIds={new Set(activeAssignments.map((a) => a.employeeId))} pending={pending} run={run} />
    </div>
  );
}
function OverviewTab({ brand, processes, activeProcesses, activeAssignments, health, conflicts, auditLogs, referenceMonth, referenceYear, onEditBrand }: Props & { activeProcesses: Process[]; activeAssignments: BrandAssignment[]; onEditBrand: () => void }) {
  const unresolved = conflicts.filter((c) => c.status === "UNRESOLVED");
  const covered = activeProcesses.filter((p) => p.activeEligibleEmployeeIds.length > 0).length;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard icon={Workflow} label="Processes" value={`${activeProcesses.length}/${processes.length}`} sub="active / total" />
        <SummaryCard icon={Users} label="Assigned employees" value={activeAssignments.length} sub="active brand assignments" />
        <SummaryCard icon={CheckCircle2} label="Coverage" value={`${covered}/${activeProcesses.length || 0}`} sub="active processes with eligible staff" />
        <SummaryCard icon={ShieldAlert} label="Unresolved conflicts" value={unresolved.length} sub="brand roster conflicts" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Brand information</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Core brand details. Simple fields can be edited inline-style via quick edit.</p></div><Button variant="ghost" size="sm" onClick={onEditBrand}>Edit</Button></CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 text-sm">
              <InfoItem label="Name" value={brand.name} />
              <InfoItem label="Slug" value={`/${brand.slug}`} />
              <InfoItem label="Status" value={<Badge tone={brand.isActive ? "green" : "default"}>{brand.isActive ? "Active" : "Inactive"}</Badge>} />
              <InfoItem label="Operational health" value={<Badge tone={brandHealthTone(health.level)}>{brandHealthLabel(health.level)}</Badge>} />
              <div className="sm:col-span-2"><InfoItem label="Description" value={brand.description || "—"} /></div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Operational health</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Calculated from real operational data for {referenceMonth}/{referenceYear}. Brand status is separate from health.</p></CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center gap-2"><Badge tone={brandHealthTone(health.level)}>{brandHealthLabel(health.level)}</Badge>{!brand.isActive && <span className="text-xs text-zinc-500">Brand is inactive</span>}</div>
            <div className="space-y-2 text-sm">
              {health.reasons.map((r, i) => <div key={i} className={cn("rounded-md border px-3 py-2", health.level === "CRITICAL" ? "border-red-200/70 bg-red-50 text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300" : health.level === "AT_RISK" ? "border-amber-200/70 bg-amber-50 text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300" : "border-zinc-200/70 bg-zinc-50 text-zinc-700 dark:border-zinc-800/70 dark:bg-zinc-900/30 dark:text-zinc-300")}>{r}</div>)}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Coverage summary</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-zinc-500 dark:text-zinc-400">Active processes with eligible staff</span><span className="font-medium">{covered}/{activeProcesses.length || 0}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500 dark:text-zinc-400">Single-resource processes</span><span className="font-medium">{health.metrics.singleResourceProcesses.length}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500 dark:text-zinc-400">Zero-coverage processes</span><span className="font-medium">{health.metrics.zeroCoverageProcesses.length}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500 dark:text-zinc-400">Uncovered operating day requirements ({referenceMonth}/{referenceYear})</span><span className="font-medium">{health.metrics.uncoveredOperatingDays}</span></div>
            <p className="pt-2 text-xs text-zinc-500 dark:text-zinc-400">Coverage summary is structural (active eligible employees vs process requirements). Date-specific availability/leave impact is reflected in roster conflicts and scheduling validation.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Recent activity</CardTitle></CardHeader>
          <CardContent>
            {auditLogs.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No brand activity recorded yet.</p> : (
              <div className="space-y-3">
                {auditLogs.slice(0, 5).map((log) => (
                  <div key={log.id} className="flex gap-3 border-b border-zinc-100 pb-3 last:border-0 last:pb-0 dark:border-zinc-800/80">
                    <div className="mt-0.5 rounded-full bg-zinc-100 p-1.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Activity className="h-3.5 w-3.5" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-zinc-900 dark:text-zinc-100">{actionLabel(log.action)}</span><Badge tone="default">{log.entity}</Badge></div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">{fmtDate(log.createdAt)} · {log.actor}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ProcessesTab({ brand, processes, onCreate, onEdit }: Props & { onCreate: () => void; onEdit: (p: Process) => void }) {
  const { toast } = useToast();
  const [pending, start] = useTransition();
  function toggle(p: Process) {
    const fd = new FormData();
    fd.set("id", p.id);
    fd.set("brandId", brand.id);
    fd.set("isActive", String(!p.isActive));
    start(async () => {
      const res = await toggleProcessActive(fd);
      toast({ title: res.ok ? (p.isActive ? "Process deactivated" : "Process activated") : res.error, tone: res.ok ? "success" : "error" });
    });
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">Processes</h2><p className="text-sm text-zinc-500 dark:text-zinc-400">Configure operating schedule, staffing requirements, and eligibility per process.</p></div>
        <Button onClick={onCreate}><Plus className="h-4 w-4" />Add process</Button>
      </div>
      {processes.length === 0 ? <EmptyState title="No processes" description="Create a process to define operating rules, staffing, and eligibility." action={<Button onClick={onCreate}>Add process</Button>} /> : (
        <div className="space-y-3">
          {processes.map((p) => {
            const workingDays = p.workingRules.filter((r) => r.isWorkingDay);
            const coverageByDay = new Map(p.coverageRequirements.filter((c) => c.isActive && !c.date && c.dayOfWeek).map((c) => [c.dayOfWeek as Day, c.minEmployees]));
            const genericCoverage = p.coverageRequirements.find((c) => c.isActive && !c.date && !c.dayOfWeek)?.minEmployees;
            return (
              <Card key={p.id}>
                <CardContent className="p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="font-medium text-zinc-950 dark:text-zinc-50">{p.name}</div>
                        <Badge tone={p.isActive ? "green" : "default"}>{p.isActive ? "Active" : "Inactive"}</Badge>
                        {p.activeEligibleEmployeeIds.length === 0 && p.isActive && <Badge tone="red">No eligible staff</Badge>}
                        {p.activeEligibleEmployeeIds.length === 1 && p.isActive && <Badge tone="amber">Single resource</Badge>}
                      </div>
                      {p.description && <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{p.description}</p>}
                      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4 text-sm">
                        <div><div className="text-zinc-500 dark:text-zinc-400">Operating hours</div><div className="font-medium">{workingDays.length ? workingDays.slice(0, 2).map((r) => `${r.dayOfWeek.slice(0,3)} ${r.startTime ?? "—"}-${r.endTime ?? "—"}`).join(", ") + (workingDays.length > 2 ? ` +${workingDays.length - 2}` : "") : "No operating days configured"}</div></div>
                        <div><div className="text-zinc-500 dark:text-zinc-400">Daily min staffing</div><div className="font-medium">{workingDays.length ? workingDays.map((r) => `${r.dayOfWeek.slice(0,3)}:${coverageByDay.get(r.dayOfWeek) ?? genericCoverage ?? 0}`).join(" ") : "—"}</div></div>
                        <div><div className="text-zinc-500 dark:text-zinc-400">Eligible employees</div><div className="font-medium">{p.activeEligibleEmployeeIds.length} active</div></div>
                        <div><div className="text-zinc-500 dark:text-zinc-400">Working days</div><div className="font-medium">{workingDays.length ? workingDays.map((r) => r.dayOfWeek.slice(0,3)).join(", ") : "None"}</div></div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => onEdit(p)}>Edit / Configure</Button>
                      <Button variant="ghost" size="sm" loading={pending} onClick={() => toggle(p)}>{p.isActive ? "Deactivate" : "Activate"}</Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EmployeesTab({ brand, processes, brandAssignments, onAssign }: Props & { onAssign: () => void }) {
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const active = brandAssignments.filter((a) => a.status === "ACTIVE");
  const inactive = brandAssignments.filter((a) => a.status === "INACTIVE");

  function removeBrandAssignment(employeeId: string) {
    if (!confirm("Remove this employee from the brand? Process eligibility records will remain as history but should be reviewed.")) return;
    const fd = new FormData();
    fd.set("employeeId", employeeId);
    fd.set("brandId", brand.id);
    start(async () => {
      const res = await removeEmployeeFromBrand(fd);
      toast({ title: res.ok ? "Employee removed from brand" : res.error, tone: res.ok ? "success" : "error" });
    });
  }

  function toggleEligibility(employeeId: string, processId: string, currentlyActive: boolean) {
    const fd = new FormData();
    fd.set("employeeId", employeeId);
    fd.set("processId", processId);
    fd.set("brandId", brand.id);
    start(async () => {
      const res = await toggleProcessAssignment(fd);
      toast({ title: res.ok ? (currentlyActive ? "Process eligibility removed" : "Process eligibility granted") : res.error, tone: res.ok ? "success" : "error" });
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">Employees</h2><p className="text-sm text-zinc-500 dark:text-zinc-400">Stage 1: assign employees to the brand. Stage 2: grant process eligibility. Eligibility does not mean scheduled.</p></div>
        <Button onClick={onAssign}><UserPlus className="h-4 w-4" />Assign employee</Button>
      </div>

      <Card>
        <CardHeader><CardTitle>Brand-assigned employees & process eligibility</CardTitle></CardHeader>
        <CardContent>
          {active.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No active brand-assigned employees.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800">
                    <th className="py-2 pr-3">Employee</th>
                    <th className="py-2 px-2">Status</th>
                    {processes.map((p) => <th key={p.id} className="py-2 px-2 text-center min-w-28"><div>{p.name}</div><div className="text-[11px] font-normal">{p.isActive ? "Active process" : "Inactive process"}</div></th>)}
                    <th className="py-2 px-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {active.map((a) => (
                    <tr key={a.employeeId} className="border-b border-zinc-100 align-top dark:border-zinc-900">
                      <td className="py-2 pr-3">
                        <Link href={`/employees/${a.employeeId}`} className="font-medium hover:underline">{a.employee.firstName} {a.employee.lastName}</Link>
                        <div className="text-xs text-zinc-500">{a.employee.email}</div>
                      </td>
                      <td className="py-2 px-2">
                        <div className="flex flex-col gap-1">
                          <Badge tone={a.employee.status === "ACTIVE" ? "green" : "default"}>{a.employee.status}</Badge>
                          <span className="text-[11px] text-zinc-500">Brand-assigned</span>
                        </div>
                      </td>
                      {processes.map((p) => {
                        const pa = a.employee.processAssignments.find((x) => x.processId === p.id);
                        const on = pa?.status === "ACTIVE";
                        const disabled = pending || a.employee.status !== "ACTIVE";
                        return (
                          <td key={p.id} className="py-2 px-2 text-center">
                            <button type="button" disabled={disabled} onClick={() => toggleEligibility(a.employeeId, p.id, !!on)} className={cn("h-7 min-w-7 rounded border px-2 text-xs font-medium", on ? "bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-900/40 dark:border-emerald-700 dark:text-emerald-200" : "bg-zinc-50 border-zinc-200 text-zinc-400 dark:bg-zinc-900 dark:border-zinc-700", disabled && "opacity-50 cursor-not-allowed")} aria-label={`${on ? "Remove" : "Grant"} ${a.employee.firstName} ${a.employee.lastName} eligibility for ${p.name}`}>
                              {on ? "Eligible" : "—"}
                            </button>
                            {on && <div className="mt-1 text-[11px] text-zinc-500">Eligible</div>}
                          </td>
                        );
                      })}
                      <td className="py-2 px-2"><Button variant="ghost" size="sm" loading={pending} onClick={() => removeBrandAssignment(a.employeeId)}>Remove</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">Inactive employees cannot be granted process eligibility. Removing a brand assignment preserves assignment history by marking it inactive. Roster scheduling uses actual availability/leave and scheduling rules separately.</p>
        </CardContent>
      </Card>

      {inactive.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Assignment history (inactive)</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {inactive.map((a) => (
              <div key={a.employeeId} className="flex items-center justify-between rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                <div><span className="font-medium">{a.employee.firstName} {a.employee.lastName}</span> <span className="text-zinc-500">({a.employee.email})</span></div>
                <Badge tone="default">Inactive assignment</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}


function CoverageTab({ brand, processes, referenceMonth, referenceYear }: Props) {
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const daysInMonth = new Date(Date.UTC(referenceYear, referenceMonth, 0)).getUTCDate();
  const monthLabel = new Date(Date.UTC(referenceYear, referenceMonth - 1, 1)).toLocaleString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });

  function saveCoverage(fd: FormData) {
    start(async () => {
      const res = await upsertCoverageRequirement(fd);
      toast({ title: res.ok ? "Coverage requirement saved" : res.error, tone: res.ok ? "success" : "error" });
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">Coverage</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Daily staffing requirements and structural coverage for {monthLabel}. Actual day-specific availability and approved leave are evaluated by roster generation/validation; this view shows configured requirements vs. active eligible employees.</p>
      </div>

      {processes.length === 0 ? <EmptyState title="No processes" description="Add processes to configure coverage." /> : processes.map((p) => {
        const byDay = new Map(p.coverageRequirements.filter((c) => c.isActive && !c.date && c.dayOfWeek).map((c) => [c.dayOfWeek as Day, c]));
        const generic = p.coverageRequirements.find((c) => c.isActive && !c.date && !c.dayOfWeek);
        const workingRules = new Map(p.workingRules.map((r) => [r.dayOfWeek, r]));
        const gaps: string[] = [];
        for (let d = 1; d <= daysInMonth; d++) {
          const dateKey = `${referenceYear}-${String(referenceMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const dayName = ["SUNDAY","MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY"][new Date(`${dateKey}T00:00:00.000Z`).getUTCDay()] as Day;
          const rule = workingRules.get(dayName);
          if (!rule?.isWorkingDay) continue;
          const req = byDay.get(dayName)?.minEmployees ?? generic?.minEmployees ?? 0;
          if (req > 0 && p.activeEligibleEmployeeIds.length < req) gaps.push(`${dateKey} (needs ${req}, eligible ${p.activeEligibleEmployeeIds.length})`);
        }
        return (
          <Card key={p.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{p.name}</CardTitle>
                <Badge tone={p.isActive ? "green" : "default"}>{p.isActive ? "Active" : "Inactive"}</Badge>
                {gaps.length > 0 ? <Badge tone="red">{gaps.length} structural gap day(s)</Badge> : <Badge tone="green">Structurally covered</Badge>}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800"><th className="py-2 pr-3">Day</th><th className="py-2 px-2">Operating</th><th className="py-2 px-2">Min staff</th><th className="py-2 px-2">Eligible active</th><th className="py-2 px-2">Status</th><th className="py-2 px-2">Set min</th></tr></thead>
                  <tbody>
                    {DAYS.map((day) => {
                      const rule = workingRules.get(day);
                      const operating = !!rule?.isWorkingDay;
                      const req = byDay.get(day);
                      const min = req?.minEmployees ?? generic?.minEmployees ?? 0;
                      const ok = !operating || min === 0 || p.activeEligibleEmployeeIds.length >= min;
                      return (
                        <tr key={day} className="border-b border-zinc-100 dark:border-zinc-900">
                          <td className="py-2 pr-3 font-medium">{day.slice(0,3)}</td>
                          <td className="py-2 px-2">{operating ? <Badge tone="green">Operating</Badge> : <Badge tone="default">Off</Badge>}</td>
                          <td className="py-2 px-2">{operating ? min : <span className="text-zinc-400">—</span>}</td>
                          <td className="py-2 px-2">{operating ? p.activeEligibleEmployeeIds.length : <span className="text-zinc-400">—</span>}</td>
                          <td className="py-2 px-2">{!operating ? <span className="text-zinc-400">Not required</span> : ok ? <Badge tone="green">Covered</Badge> : <Badge tone="red">Gap</Badge>}</td>
                          <td className="py-2 px-2">
                            {operating ? (
                              <form action={saveCoverage} className="flex items-center gap-2">
                                <input type="hidden" name="brandId" value={brand.id} />
                                <input type="hidden" name="processId" value={p.id} />
                                <input type="hidden" name="dayOfWeek" value={day} />
                                <Input name="minEmployees" type="number" min={0} defaultValue={min} className="h-8 w-20" />
                                <Button size="sm" variant="secondary" type="submit" loading={pending}>Save</Button>
                              </form>
                            ) : <span className="text-xs text-zinc-400">Non-operating day</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {gaps.length > 0 && (
                <div className="rounded-md border border-red-200/70 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300">
                  <div className="font-medium">Understaffed operating days (structural)</div>
                  <div className="mt-1 text-xs">{gaps.slice(0, 12).join(", ")}{gaps.length > 12 ? ` +${gaps.length - 12} more` : ""}</div>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function RosterHistoryTab({ rosters, conflicts }: { rosters: Props["rosters"]; conflicts: Props["conflicts"] }) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Roster history</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Rosters containing assignments for this brand. Statuses use the existing roster lifecycle.</p></CardHeader>
        <CardContent className="space-y-3">
          {rosters.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No roster history for this brand.</p> : rosters.map((r) => (
            <div key={r.id} className="rounded-lg border border-zinc-200/80 p-4 dark:border-zinc-800/80">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link href={`/rosters/${r.id}`} className="font-medium text-zinc-950 hover:underline dark:text-zinc-50">{r.name}</Link>
                  <div className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{new Date(Date.UTC(r.year, r.month - 1, 1)).toLocaleString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })} · {r.assignmentCount} brand assignment(s)</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={rosterStatusTone(r.status)}>{r.status}</Badge>
                  <Link href={`/rosters/${r.id}`} className="text-sm font-medium text-zinc-700 hover:underline dark:text-zinc-300">Open</Link>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Badge tone={r.unresolvedCritical > 0 ? "red" : "default"}>{r.unresolvedCritical} critical conflict(s)</Badge>
                <Badge tone={r.unresolvedWarning > 0 ? "amber" : "default"}>{r.unresolvedWarning} warning conflict(s)</Badge>
                <Badge tone="default">{r.conflictCount} total conflict record(s)</Badge>
              </div>
              <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Lifecycle: Generated/Needs Review/Published/Invalid are actual roster statuses. “Validated” is not a separate persisted status in the current backend.</div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Recent brand conflicts</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {conflicts.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No conflict records for this brand.</p> : conflicts.slice(0, 20).map((c) => (
            <div key={c.id} className="rounded-md border border-zinc-200/80 px-3 py-2 text-sm dark:border-zinc-800/80">
              <div className="flex flex-wrap items-center gap-2"><Badge tone={c.severity === "CRITICAL" ? "red" : "amber"}>{c.severity}</Badge><Badge tone={c.status === "UNRESOLVED" ? "red" : "green"}>{c.status}</Badge><span className="font-medium">{c.date}</span>{c.processName && <span className="text-zinc-500">{c.processName}</span>}</div>
              <div className="mt-1 text-zinc-700 dark:text-zinc-300">{c.reason}</div>
              {c.rosterName && <div className="mt-1 text-xs text-zinc-500">Roster: <Link href={`/rosters/${c.rosterId}`} className="hover:underline">{c.rosterName}</Link> ({c.rosterStatus})</div>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function ActivityTab({ auditLogs }: { auditLogs: Props["auditLogs"] }) {
  return (
    <Card>
      <CardHeader><CardTitle>Activity</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Chronological audit events related to this brand, its processes, and assignment/configuration records.</p></CardHeader>
      <CardContent>
        {auditLogs.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-dashed border-zinc-300 px-4 py-6 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400"><Clock3 className="h-4 w-4" />No activity recorded yet.</div>
        ) : (
          <div className="space-y-3">
            {auditLogs.map((log) => (
              <div key={log.id} className="flex gap-3 border-b border-zinc-100 pb-3 last:border-0 last:pb-0 dark:border-zinc-800/80">
                <div className="mt-0.5 rounded-full bg-zinc-100 p-1.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Activity className="h-3.5 w-3.5" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-zinc-900 dark:text-zinc-100">{actionLabel(log.action)}</span><Badge tone="default">{log.entity}</Badge></div>
                  <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{fmtDate(log.createdAt)} · Actor: {log.actor}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SummaryCard({ icon: Icon, label, value, sub }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string | number; sub?: string }) {
  return <Card><CardContent className="flex items-center gap-3 p-4"><div className="rounded-lg bg-zinc-100 p-2 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Icon className="h-4 w-4" /></div><div><div className="text-xl font-semibold text-zinc-950 dark:text-zinc-50">{value}</div><div className="text-xs text-zinc-500 dark:text-zinc-400">{label}</div>{sub && <div className="text-[11px] text-zinc-400 dark:text-zinc-500">{sub}</div>}</div></CardContent></Card>;
}
function InfoItem({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><dt className="text-zinc-500 dark:text-zinc-400">{label}</dt><dd className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-100">{value}</dd></div>;
}

function BrandEditDrawer({ open, onClose, brand, pending, run }: { open: boolean; onClose: () => void; brand: Props["brand"]; pending: boolean; run: (fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) => void }) {
  const [name, setName] = useState(brand.name);
  const [slug, setSlug] = useState(brand.slug);
  const [description, setDescription] = useState(brand.description ?? "");
  const [isActive, setIsActive] = useState(brand.isActive);
  return (
    <Drawer open={open} onClose={onClose} title="Edit brand">
      <form action={(fd) => run(fd, updateBrand, "Brand updated", onClose)} className="space-y-4">
        <input type="hidden" name="id" value={brand.id} />
        <div className="space-y-1"><Label htmlFor="brand-name">Name</Label><Input id="brand-name" name="name" value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div className="space-y-1"><Label htmlFor="brand-slug">Slug</Label><Input id="brand-slug" name="slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} required /></div>
        <div className="space-y-1"><Label htmlFor="brand-desc">Description</Label><Input id="brand-desc" name="description" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="brand-active">Status</Label><Select id="brand-active" name="isActive" value={String(isActive)} onChange={(e) => setIsActive(e.target.value === "true")}><option value="true">Active</option><option value="false">Inactive</option></Select></div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Brand status is separate from operational health. Inactive brands remain in records but are treated as inactive by operational workflows.</p>
        <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800"><Button type="submit" loading={pending}>Save</Button><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button></div>
      </form>
    </Drawer>
  );
}

function AssignBrandEmployeeDrawer({ open, onClose, brandId, allEmployees, assignedIds, pending, run }: { open: boolean; onClose: () => void; brandId: string; allEmployees: Props["allEmployees"]; assignedIds: Set<string>; pending: boolean; run: (fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) => void }) {
  const available = allEmployees.filter((e) => e.status === "ACTIVE" && !assignedIds.has(e.id));
  const [employeeId, setEmployeeId] = useState(available[0]?.id ?? "");
  return (
    <Drawer open={open} onClose={onClose} title="Assign employee to brand">
      <form action={(fd) => run(fd, assignEmployeeToBrand, "Employee assigned to brand", onClose)} className="space-y-4">
        <input type="hidden" name="brandId" value={brandId} />
        <input type="hidden" name="status" value="ACTIVE" />
        <div className="space-y-1">
          <Label htmlFor="assign-brand-employee">Employee</Label>
          <Select id="assign-brand-employee" name="employeeId" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Select an active employee</option>
            {available.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} ({e.email})</option>)}
          </Select>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Stage 1: brand assignment. After assigning, grant process eligibility in the Employees tab.</p>
        <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800"><Button type="submit" loading={pending} disabled={!employeeId}>Assign</Button><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button></div>
      </form>
    </Drawer>
  );
}

function ProcessDrawer({ open, onClose, brandId, mode, process, brandAssignments, pending, run }: { open: boolean; onClose: () => void; brandId: string; mode: "create" | "edit"; process?: Process; brandAssignments: BrandAssignment[]; pending: boolean; run: (fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) => void }) {
  const [section, setSection] = useState<"basic" | "schedule" | "staffing" | "eligibility" | "warnings">("basic");
  const activeBrandAssignments = brandAssignments.filter((a) => a.status === "ACTIVE");

  const title = mode === "create" ? "Create process" : `Configure: ${process?.name ?? "Process"}`;
  return (
    <Drawer open={open} onClose={onClose} title={title}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1">
          {([["basic","Basic info"],["schedule","Operating days & hours"],["staffing","Daily staffing"],["eligibility","Employee eligibility"],["warnings","Warnings"]] as const).map(([k,l]) => (
            <button key={k} type="button" onClick={() => setSection(k)} className={cn("rounded-md px-3 py-1.5 text-xs font-medium", section===k?"bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900":"bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300")}>{l}</button>
          ))}
        </div>

        {section === "basic" && (
          <form action={(fd) => run(fd, mode === "create" ? createProcess : updateProcess, mode === "create" ? "Process created" : "Process updated", mode === "create" ? onClose : undefined)} className="space-y-4">
            <input type="hidden" name="brandId" value={brandId} />
            {mode === "edit" && <input type="hidden" name="id" value={process?.id} />}
            <div className="space-y-1"><Label>Name</Label><Input name="name" defaultValue={process?.name ?? ""} required /></div>
            <div className="space-y-1"><Label>Description</Label><Input name="description" defaultValue={process?.description ?? ""} /></div>
            <div className="space-y-1"><Label>Status</Label><Select name="isActive" defaultValue={String(process?.isActive ?? true)}><option value="true">Active</option><option value="false">Inactive</option></Select></div>
            <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800"><Button type="submit" loading={pending}>Save</Button><Button type="button" variant="secondary" onClick={onClose}>Close</Button></div>
          </form>
        )}

        {section === "schedule" && mode === "edit" && process && (
          <div className="space-y-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Set operating days and hours per process. Overnight schedules are not supported by the current day-level scheduling model and are validated against.</p>
            {DAYS.map((day) => {
              const rule = process.workingRules.find((r) => r.dayOfWeek === day);
              return (
                <form key={day} action={(fd) => run(fd, upsertWorkingRule, `${day} saved`)} className="grid gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800 md:grid-cols-5 items-end">
                  <input type="hidden" name="processId" value={process.id} />
                  <input type="hidden" name="dayOfWeek" value={day} />
                  <div className="font-medium text-sm">{day.slice(0,3)}</div>
                  <div className="space-y-1"><Label className="text-xs">Operating</Label><Select name="isWorkingDay" defaultValue={String(rule?.isWorkingDay ?? false)}><option value="true">Yes</option><option value="false">No</option></Select></div>
                  <div className="space-y-1"><Label className="text-xs">Start</Label><Input name="startTime" type="time" defaultValue={rule?.startTime ?? ""} /></div>
                  <div className="space-y-1"><Label className="text-xs">End</Label><Input name="endTime" type="time" defaultValue={rule?.endTime ?? ""} /></div>
                  <Button type="submit" size="sm" loading={pending}>Save</Button>
                </form>
              );
            })}
          </div>
        )}
        {section === "schedule" && mode === "create" && <p className="text-sm text-zinc-500 dark:text-zinc-400">Save the process first, then configure operating days and hours.</p>}

        {section === "staffing" && mode === "edit" && process && (
          <div className="space-y-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Set minimum staffing per operating day. Non-operating days do not generate staffing requirements.</p>
            {DAYS.map((day) => {
              const rule = process.workingRules.find((r) => r.dayOfWeek === day);
              const operating = !!rule?.isWorkingDay;
              const cov = process.coverageRequirements.find((c) => c.isActive && !c.date && c.dayOfWeek === day);
              const generic = process.coverageRequirements.find((c) => c.isActive && !c.date && !c.dayOfWeek);
              return (
                <form key={day} action={(fd) => run(fd, upsertCoverageRequirement, `${day} staffing saved`)} className="grid gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800 md:grid-cols-4 items-end">
                  <input type="hidden" name="brandId" value={brandId} />
                  <input type="hidden" name="processId" value={process.id} />
                  <input type="hidden" name="dayOfWeek" value={day} />
                  <div className="text-sm font-medium">{day.slice(0,3)} {operating ? <Badge tone="green">Operating</Badge> : <Badge tone="default">Off</Badge>}</div>
                  <div className="space-y-1"><Label className="text-xs">Min employees</Label><Input name="minEmployees" type="number" min={0} defaultValue={cov?.minEmployees ?? generic?.minEmployees ?? 0} disabled={!operating} /></div>
                  <div className="space-y-1"><Label className="text-xs">Max (optional)</Label><Input name="maxEmployees" type="number" min={0} defaultValue={cov?.maxEmployees ?? ""} disabled={!operating} /></div>
                  <Button type="submit" size="sm" loading={pending} disabled={!operating}>Save</Button>
                </form>
              );
            })}
          </div>
        )}
        {section === "staffing" && mode === "create" && <p className="text-sm text-zinc-500 dark:text-zinc-400">Save the process first, then configure daily staffing requirements.</p>}

        {section === "eligibility" && mode === "edit" && process && (
          <div className="space-y-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Stage 2 eligibility: only employees actively assigned to this brand can be made eligible for this process. Eligibility is not the same as being scheduled.</p>
            {activeBrandAssignments.length === 0 ? <p className="text-sm text-zinc-500">No active brand-assigned employees.</p> : (
              <div className="space-y-2">
                {activeBrandAssignments.map((a) => {
                  const pa = process.processAssignments.find((x) => x.employeeId === a.employeeId);
                  const on = pa?.status === "ACTIVE";
                  return (
                    <div key={a.employeeId} className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                      <div>
                        <div className="font-medium">{a.employee.firstName} {a.employee.lastName}</div>
                        <div className="text-xs text-zinc-500">{a.employee.status} · {on ? "Eligible for this process" : "Not eligible for this process"}</div>
                      </div>
                      <form action={(fd) => run(fd, toggleProcessAssignment, on ? "Eligibility removed" : "Eligibility granted")}>
                        <input type="hidden" name="employeeId" value={a.employeeId} />
                        <input type="hidden" name="processId" value={process.id} />
                        <input type="hidden" name="brandId" value={brandId} />
                        <Button type="submit" size="sm" variant={on ? "secondary" : "primary"} loading={pending} disabled={a.employee.status !== "ACTIVE"}>{on ? "Remove" : "Grant"}</Button>
                      </form>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {section === "eligibility" && mode === "create" && <p className="text-sm text-zinc-500 dark:text-zinc-400">Save the process first, then configure employee eligibility.</p>}

        {section === "warnings" && (
          <div className="space-y-3 text-sm">
            <div className="rounded-md border border-amber-200/70 bg-amber-50 px-3 py-2 text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300">
              <div className="font-medium">Scheduling model limitations</div>
              <ul className="mt-1 list-disc pl-4 space-y-1 text-xs">
                <li>Assignments are day-level. Operating hours are stored for configuration/validation but the deterministic engine does not schedule by hour.</li>
                <li>Minimum rest hours between workdays is not configurable in the current backend/schema and is not enforced by the current day-level engine. This is documented as a limitation.</li>
                <li>Overnight schedules are not supported by the current day-level scheduling model.</li>
                <li>Same-day cross-process assignment is treated as a double-booking conflict by the existing engine.</li>
              </ul>
            </div>
            {mode === "edit" && process && (
              <div className="rounded-md border border-zinc-200/80 p-3 dark:border-zinc-800/80">
                <div className="font-medium">Process coverage signals</div>
                <div className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">Active eligible employees: {process.activeEligibleEmployeeIds.length}. {process.activeEligibleEmployeeIds.length === 0 ? "No active eligible employees - critical staffing risk for operating days." : process.activeEligibleEmployeeIds.length === 1 ? "Single-resource dependency." : "Multiple eligible employees assigned."}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
