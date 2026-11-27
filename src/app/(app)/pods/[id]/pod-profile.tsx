"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addPodMember, removePodMember, transferPodMember, updatePod, bulkSetPodActive } from "@/lib/actions/pods";
import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { Activity, Building2, CalendarDays, Edit3, Layers3, ShieldAlert, UserPlus, Users, Workflow } from "lucide-react";

const TABS = [
  { key: "overview", label: "Overview", icon: Building2 },
  { key: "employees", label: "Employees", icon: Users },
  { key: "processes", label: "Processes", icon: Workflow },
  { key: "coverage", label: "Coverage", icon: CalendarDays },
  { key: "roster-history", label: "Roster History", icon: Layers3 },
  { key: "activity", label: "Activity", icon: Activity },
] as const;
type TabKey = (typeof TABS)[number]["key"];
type ActionRes = { ok: true; data?: unknown } | { ok: false; error: string };

type Membership = {
  employeeId: string; joinedAt: string; isActive: boolean;
  employee: { id: string; firstName: string; lastName: string; email: string; status: "ACTIVE" | "INACTIVE"; title: string | null; employeeCode: string; activeBrands: string[]; currentPodId: string | null; currentPodName: string | null; eligibleBrandProcessIds: string[] };
};
type Process = { id: string; name: string; isActive: boolean; workingRules: { dayOfWeek: string; isWorkingDay: boolean; startTime: string | null; endTime: string | null }[]; coverageRequirements: { dayOfWeek: string | null; minEmployees: number; maxEmployees: number | null; date: string | null }[]; eligibleActiveEmployeeCount: number; podEligibleCount: number };

type Props = {
  initialTab: TabKey;
  pod: { id: string; name: string; description: string | null; isActive: boolean; createdAt: string; brandId: string | null; brandName: string | null; brandIsActive: boolean | null; leadEmployeeId: string | null; leadName: string | null };
  memberships: Membership[];
  activeMemberCount: number;
  inactiveMemberCount: number;
  processes: Process[];
  allEmployees: { id: string; firstName: string; lastName: string; email: string; status: string; employeeCode: string; brandNames: string[]; brandIds: string[]; currentPodId: string | null; currentPodName: string | null }[];
  allPods: { id: string; name: string }[];
  rosters: { id: string; name: string; month: number; year: number; status: string; assignments: { date: string; employeeName: string; processName: string; source: string }[]; conflictCount: number; unresolvedConflictCount: number }[];
  conflicts: { id: string; date: string; severity: string; status: string; reason: string; processName: string | null; rosterId: string }[];
  auditLogs: { id: string; action: string; actor: string; entity: string; entityId: string | null; before: unknown; after: unknown; createdAt: string }[];
};

function fmtDate(iso: string) { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }); }
function actionLabel(a: string) { return a.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()); }
function rosterStatusTone(status: string) { if (status === "PUBLISHED") return "green" as const; if (status === "GENERATED") return "blue" as const; if (status === "NEEDS_REVIEW") return "amber" as const; if (status === "INVALID") return "red" as const; return "default" as const; }

export function PodProfile(props: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const tab = props.initialTab;
  const [editOpen, setEditOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [transfer, setTransfer] = useState<Membership | null>(null);
  const [statusConfirm, setStatusConfirm] = useState<null | "activate" | "deactivate">(null);

  function setTab(next: TabKey) { router.replace(`${pathname}?tab=${next}`, { scroll: false }); }
  function run(fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) {
    start(async () => { const res = await fn(fd); toast({ title: res.ok ? success : res.error, tone: res.ok ? "success" : "error" }); if (res.ok) onSuccess?.(); });
  }

  const activeMembers = props.memberships.filter((m) => m.isActive);
  const lead = activeMembers.find((m) => m.employeeId === props.pod.leadEmployeeId);

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Pods", href: "/pods" }, { label: props.pod.name }]} />

      <Card className="overflow-hidden"><CardContent className="p-0">
        <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">{props.pod.name}</h1>
              <Badge tone={props.pod.isActive ? "green" : "default"}>{props.pod.isActive ? "Active" : "Inactive"}</Badge>
              {props.pod.brandName ? <Badge tone="blue">{props.pod.brandName}</Badge> : <Badge tone="amber">No brand</Badge>}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
              <span>ID: {props.pod.id.slice(0, 8)}…</span>
              <span>{activeMembers.length} active member(s)</span>
              <span>{props.processes.filter((p) => p.isActive).length} active brand process(es)</span>
              {lead && <span>Lead: {lead.employee.firstName} {lead.employee.lastName}</span>}
            </div>
            {props.pod.description && <p className="mt-2 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">{props.pod.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}><Edit3 className="h-4 w-4" />Edit pod</Button>
            <Button variant="secondary" size="sm" onClick={() => setAddMemberOpen(true)}><UserPlus className="h-4 w-4" />Add employee</Button>
            <Button variant={props.pod.isActive ? "danger" : "primary"} size="sm" onClick={() => setStatusConfirm(props.pod.isActive ? "deactivate" : "activate")}>{props.pod.isActive ? "Deactivate" : "Activate"}</Button>
          </div>
        </div>
        <div className="border-t border-zinc-200/80 px-3 py-2 dark:border-zinc-800/80 sm:px-6"><div className="flex flex-wrap gap-1">
          {TABS.map((t) => { const Icon = t.icon; const active = tab === t.key; return (
            <button key={t.key} onClick={() => setTab(t.key)} className={cn("inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors", active ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100")}>
              <Icon className="h-4 w-4" />{t.label}
            </button>
          ); })}
        </div></div>
      </CardContent></Card>

      {tab === "overview" && <OverviewTab {...props} activeMembers={activeMembers} />}
      {tab === "employees" && <EmployeesTab {...props} activeMembers={activeMembers} onAdd={() => setAddMemberOpen(true)} onTransfer={setTransfer} run={run} pending={pending} />}
      {tab === "processes" && <ProcessesTab {...props} />}
      {tab === "coverage" && <CoverageTab {...props} activeMembers={activeMembers} />}
      {tab === "roster-history" && <RosterHistoryTab rosters={props.rosters} />}
      {tab === "activity" && <ActivityTab auditLogs={props.auditLogs} />}

      <EditPodDrawer key={editOpen ? `edit-${props.pod.id}` : "edit-closed"} open={editOpen} onClose={() => setEditOpen(false)} pod={props.pod} activeMembers={activeMembers} pending={pending} run={run} />
      <AddMemberDrawer key={addMemberOpen ? "add-open" : "add-closed"} open={addMemberOpen} onClose={() => setAddMemberOpen(false)} podId={props.pod.id} brandId={props.pod.brandId} allEmployees={props.allEmployees} existingMemberIds={new Set(activeMembers.map((m) => m.employeeId))} pending={pending} run={run} />
      <TransferMemberDrawer key={transfer ? `transfer-${transfer.employeeId}` : "transfer-closed"} open={!!transfer} onClose={() => setTransfer(null)} pod={props.pod} member={transfer} allPods={props.allPods} pending={pending} run={run} />
      <StatusModal open={statusConfirm !== null} onClose={() => !pending && setStatusConfirm(null)} isActive={props.pod.isActive} podId={props.pod.id} podName={props.pod.name} pending={pending} onDone={() => setStatusConfirm(null)} />
    </div>
  );
}

function OverviewTab({ pod, memberships, activeMembers, processes, conflicts, auditLogs }: Props & { activeMembers: Membership[] }) {
  const activeBrandProcesses = processes.filter((p) => p.isActive);
  const eligibleAny = activeMembers.filter((m) => m.employee.status === "ACTIVE" && m.employee.eligibleBrandProcessIds.length > 0).length;
  const unresolved = conflicts.filter((c) => c.status === "UNRESOLVED");
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={Users} label="Active employees" value={activeMembers.filter((m)=>m.employee.status==="ACTIVE").length} sub={`${memberships.length} total memberships`} />
        <Metric icon={Workflow} label="Active brand processes" value={activeBrandProcesses.length} sub="from associated brand" />
        <Metric icon={ShieldAlert} label="Eligible for brand processes" value={eligibleAny} sub="active members with eligibility" />
        <Metric icon={CalendarDays} label="Unresolved conflicts" value={unresolved.length} sub="brand process conflicts" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Card><CardHeader><CardTitle>Pod information</CardTitle></CardHeader><CardContent>
          <dl className="grid gap-3 sm:grid-cols-2 text-sm">
            <Info label="Name" value={pod.name} />
            <Info label="Identifier" value={<span className="font-mono text-xs">{pod.id}</span>} />
            <Info label="Brand" value={pod.brandName ?? "—"} />
            <Info label="Status" value={<Badge tone={pod.isActive ? "green" : "default"}>{pod.isActive ? "Active" : "Inactive"}</Badge>} />
            <Info label="Team lead" value={pod.leadName ?? "—"} />
            <Info label="Created" value={new Date(pod.createdAt).toLocaleDateString()} />
            <div className="sm:col-span-2"><Info label="Description" value={pod.description || "—"} /></div>
          </dl>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Operational signals</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Factual signals from current data. Not fabricated coverage scores.</p></CardHeader><CardContent className="space-y-2 text-sm">
          {activeMembers.filter((m)=>m.employee.status==="ACTIVE").length === 0 && <Signal tone="red">No active employees in this pod.</Signal>}
          {pod.brandId && activeBrandProcesses.length > 0 && eligibleAny === 0 && activeMembers.some((m)=>m.employee.status==="ACTIVE") && <Signal tone="red">No active pod employees are eligible for any active brand process.</Signal>}
          {activeMembers.some((m) => m.isActive && m.employee.status === "ACTIVE" && pod.brandId && !m.employee.activeBrands.includes(pod.brandName ?? "")) && <Signal tone="amber">Some active members lack active assignment to the pod brand.</Signal>}
          {activeMembers.filter((m)=>m.employee.status==="ACTIVE").length === 1 && <Signal tone="amber">Single-resource pod (only 1 active employee).</Signal>}
          {unresolved.length > 0 && <Signal tone="red">{unresolved.length} unresolved brand-process conflict record(s) in recent data.</Signal>}
          {activeMembers.filter((m)=>m.employee.status==="ACTIVE").length > 0 && eligibleAny > 0 && unresolved.length === 0 && <Signal tone="green">No critical structural staffing signals detected from current data.</Signal>}
          <p className="pt-2 text-xs text-zinc-500 dark:text-zinc-400">Process staffing requirements are configured at process level. Pod coverage below is derived from brand processes and employee eligibility/availability signals where available.</p>
        </CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Recent activity</CardTitle></CardHeader><CardContent>
        {auditLogs.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No pod activity recorded yet.</p> : <div className="space-y-3">{auditLogs.slice(0,5).map((log) => (
          <div key={log.id} className="flex gap-3 border-b border-zinc-100 pb-3 last:border-0 last:pb-0 dark:border-zinc-800/80"><div className="mt-0.5 rounded-full bg-zinc-100 p-1.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Activity className="h-3.5 w-3.5" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-medium text-zinc-900 dark:text-zinc-100">{actionLabel(log.action)}</span><Badge tone="default">{log.entity}</Badge></div><div className="text-xs text-zinc-500 dark:text-zinc-400">{fmtDate(log.createdAt)} · {log.actor}</div></div></div>
        ))}</div>}
      </CardContent></Card>
    </div>
  );
}

function EmployeesTab({ pod, memberships, onAdd, onTransfer, run, pending }: Props & { activeMembers: Membership[]; onAdd: () => void; onTransfer: (m: Membership) => void; run: (fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) => void; pending: boolean }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const filtered = memberships.filter((m) => {
    if (status === "ACTIVE" && !m.isActive) return false;
    if (status === "INACTIVE" && m.isActive) return false;
    if (q.trim()) {
      const hay = `${m.employee.firstName} ${m.employee.lastName} ${m.employee.email} ${m.employee.employeeCode}`.toLowerCase();
      if (!hay.includes(q.trim().toLowerCase())) return false;
    }
    return true;
  });

  function remove(employeeId: string) {
    if (!confirm("Remove this employee from the pod? Historical roster assignments are preserved.")) return;
    const fd = new FormData(); fd.set("podId", pod.id); fd.set("employeeId", employeeId);
    run(fd, removePodMember, "Member removed");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">Employees</h2><p className="text-sm text-zinc-500 dark:text-zinc-400">Employees with active primary membership in this pod. Single-primary-pod is enforced.</p></div>
        <Button onClick={onAdd}><UserPlus className="h-4 w-4" />Add employee</Button>
      </div>
      <Card><CardContent className="space-y-4 p-4">
        <div className="flex flex-col gap-3 sm:flex-row"><div className="flex-1 space-y-1"><Label>Search</Label><Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search by name, email, or employee code..." /></div><div className="space-y-1 sm:w-48"><Label>Status</Label><Select value={status} onChange={(e)=>setStatus(e.target.value)}><option value="ALL">All memberships</option><option value="ACTIVE">Active members</option><option value="INACTIVE">Inactive/historical</option></Select></div></div>
        {filtered.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No employees match.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800"><th className="py-2 pr-3">Employee</th><th className="py-2 px-2">Status</th><th className="py-2 px-2">Brand</th><th className="py-2 px-2">Current pod</th><th className="py-2 px-2">Process eligibility</th><th className="py-2 px-2">Actions</th></tr></thead><tbody>
            {filtered.map((m) => (
              <tr key={m.employeeId} className="border-b border-zinc-100 align-top dark:border-zinc-900">
                <td className="py-2 pr-3"><Link href={`/employees/${m.employeeId}`} className="font-medium hover:underline">{m.employee.firstName} {m.employee.lastName}</Link><div className="text-xs text-zinc-500">{m.employee.employeeCode} · {m.employee.email}</div></td>
                <td className="py-2 px-2"><div className="flex flex-col gap-1"><Badge tone={m.employee.status === "ACTIVE" ? "green" : "default"}>{m.employee.status}</Badge><span className="text-[11px] text-zinc-500">{m.isActive ? "Active in pod" : "Historical"}</span></div></td>
                <td className="py-2 px-2 text-xs text-zinc-600 dark:text-zinc-400">{m.employee.activeBrands.length ? m.employee.activeBrands.join(", ") : "—"}</td>
                <td className="py-2 px-2 text-xs">{m.isActive ? pod.name : (m.employee.currentPodName ?? "—")}</td>
                <td className="py-2 px-2 text-xs">{m.employee.eligibleBrandProcessIds.length > 0 ? <Badge tone="blue">{m.employee.eligibleBrandProcessIds.length} brand process(es)</Badge> : <span className="text-zinc-400">None</span>}</td>
                <td className="py-2 px-2"><div className="flex flex-wrap gap-1">{m.isActive && <Button size="sm" variant="secondary" onClick={() => onTransfer(m)}>Transfer</Button>}{m.isActive && <Button size="sm" variant="ghost" loading={pending} disabled={pod.leadEmployeeId===m.employeeId} onClick={() => remove(m.employeeId)} title={pod.leadEmployeeId===m.employeeId?"Assign a new lead before removing":undefined}>Remove</Button>}</div></td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </CardContent></Card>
    </div>
  );
}

function ProcessesTab({ pod, processes }: Props) {
  const active = processes.filter((p) => p.isActive);
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">Supported processes</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Processes belonging to the pod&apos;s brand. Pod-process support is not persisted as a separate relation in the current schema; this view shows brand processes and real employee eligibility.</p>
      </div>
      <div className="rounded-md border border-amber-200/70 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300">
        <strong>Limitation:</strong> Adding/removing &quot;supported processes&quot; cannot be persisted without a schema change. Process support and employee eligibility are separate - employees are not auto-marked eligible, and this view does not modify process assignments.
      </div>
      {processes.length === 0 ? (
        <EmptyState title="No brand processes" description={pod.brandName ? "No processes are configured for this brand yet." : "Assign a brand to this pod to see brand processes."} />
      ) : (
        <div className="grid gap-3">
          {processes.map((p) => (
            <Card key={p.id}><CardContent className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-950 dark:text-zinc-50">{p.name}</span>
                    <Badge tone={p.isActive ? "green" : "default"}>{p.isActive ? "Active" : "Inactive"}</Badge>
                  </div>
                  <div className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                    Operating days: {p.workingRules.filter((r) => r.isWorkingDay).map((r) => r.dayOfWeek.slice(0,3)).join(", ") || "—"}
                  </div>
                </div>
                <div className="flex gap-4 text-sm">
                  <div><div className="text-xs text-zinc-500">Eligible active employees (brand)</div><div className="font-medium">{p.eligibleActiveEmployeeCount}</div></div>
                  <div><div className="text-xs text-zinc-500">Eligible active pod members</div><div className="font-medium">{p.podEligibleCount}</div></div>
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs text-zinc-600 dark:text-zinc-400">
                {p.coverageRequirements.filter((c) => !c.date).slice(0, 7).map((c, i) => (
                  <div key={i} className="rounded bg-zinc-50 px-2 py-1 dark:bg-zinc-900/50">{c.dayOfWeek?.slice(0,3)}: min {c.minEmployees}{c.maxEmployees != null ? ", max " + c.maxEmployees : ""}</div>
                ))}
                {p.coverageRequirements.filter((c) => !c.date).length === 0 && <div className="text-zinc-400">No recurring coverage requirements configured.</div>}
              </div>
            </CardContent></Card>
          ))}
        </div>
      )}
      {active.length > 0 && <p className="text-xs text-zinc-500 dark:text-zinc-400">Removing a process from a brand or changing eligibility affects future scheduling; historical roster assignments are preserved by existing roster records.</p>}
    </div>
  );
}
function CoverageTab({ pod, processes, activeMembers }: Props & { activeMembers: Membership[] }) {
  const activeEmployees = activeMembers.filter((m) => m.employee.status === "ACTIVE");
  const processStats = processes.filter((p) => p.isActive).map((p) => {
    const eligible = activeEmployees.filter((m) => m.employee.eligibleBrandProcessIds.includes(p.id));
    return { process: p, eligibleCount: eligible.length, eligibleNames: eligible.map((m) => m.employee.firstName + " " + m.employee.lastName) };
  });
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">Coverage</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Derived from real pod membership, brand process eligibility, and process coverage configuration. Staffing requirements are process-level; this view does not invent pod-level requirements.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric icon={Users} label="Active pod employees" value={activeEmployees.length} />
        <Metric icon={Workflow} label="Active brand processes" value={processes.filter((p)=>p.isActive).length} />
        <Metric icon={ShieldAlert} label="Processes with no eligible pod members" value={processStats.filter((s) => s.eligibleCount === 0).length} tone="text-amber-600 dark:text-amber-400" />
      </div>
      <Card><CardHeader><CardTitle>Employee distribution by process eligibility</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Eligibility is based on active process assignments. Availability and actual roster assignments are separate signals.</p></CardHeader><CardContent>
        {processStats.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No active brand processes.</p> : (
          <div className="space-y-3">
            {processStats.map((s) => (
              <div key={s.process.id} className="rounded-lg border border-zinc-200/80 p-3 dark:border-zinc-800/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium">{s.process.name}</div>
                  <div className="flex gap-2">
                    <Badge tone={s.eligibleCount === 0 ? "red" : s.eligibleCount === 1 ? "amber" : "green"}>{s.eligibleCount} eligible pod member(s)</Badge>
                    <Badge tone="default">{s.process.eligibleActiveEmployeeCount} eligible brand-wide</Badge>
                  </div>
                </div>
                <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Process min staffing (recurring): {s.process.coverageRequirements.filter((c)=>!c.date).length ? s.process.coverageRequirements.filter((c)=>!c.date).map((c)=> (c.dayOfWeek?.slice(0,3) || "") + " " + c.minEmployees).join(", ") : "not configured"}
                </div>
                {s.eligibleNames.length > 0 && <div className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">Eligible: {s.eligibleNames.join(", ")}</div>}
                {s.eligibleCount === 0 && <div className="mt-2 text-xs text-red-600 dark:text-red-400">Staffing gap signal: no active pod member is eligible for this process.</div>}
              </div>
            ))}
          </div>
        )}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Eligibility vs availability vs assignments</CardTitle></CardHeader><CardContent className="text-sm text-zinc-600 dark:text-zinc-400 space-y-2">
        <p><strong className="text-zinc-900 dark:text-zinc-100">Eligibility:</strong> shown above from active process assignments.</p>
        <p><strong className="text-zinc-900 dark:text-zinc-100">Availability:</strong> determined by employee availability/leave/comp-off/weekly-off records and working rules at scheduling time; not fabricated as a pod-level percentage here.</p>
        <p><strong className="text-zinc-900 dark:text-zinc-100">Actual assignments:</strong> see Roster History tab for generated/assigned roster records.</p>
        {!pod.brandId && <p className="text-amber-700 dark:text-amber-300">This pod has no brand association; brand-process coverage cannot be derived.</p>}
      </CardContent></Card>
    </div>
  );
}

function RosterHistoryTab({ rosters }: { rosters: Props["rosters"] }) {
  return (
    <div className="space-y-4">
      <div><h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">Roster history</h2><p className="text-sm text-zinc-500 dark:text-zinc-400">Rosters containing assignments for this pod. &quot;Validated&quot; is not a persisted roster status in the current schema; generated rosters are shown as generated.</p></div>
      {rosters.length === 0 ? <EmptyState title="No roster history" description="No rosters have assignments for this pod yet." /> : (
        <div className="space-y-3">
          {rosters.map((r) => {
            const dates = Array.from(new Set(r.assignments.map((a) => a.date))).sort();
            const processes = Array.from(new Set(r.assignments.map((a) => a.processName)));
            const employees = Array.from(new Set(r.assignments.map((a) => a.employeeName)));
            return (
              <Card key={r.id}><CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link href={"/rosters/" + r.id} className="font-medium text-zinc-950 hover:underline dark:text-zinc-50">{r.name}</Link>
                    <div className="text-sm text-zinc-500 dark:text-zinc-400">{new Date(Date.UTC(r.year, r.month - 1, 1)).toLocaleString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={rosterStatusTone(r.status)}>{r.status}</Badge>
                    {r.unresolvedConflictCount > 0 && <Badge tone="red">{r.unresolvedConflictCount} unresolved</Badge>}
                  </div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4 text-sm">
                  <div><div className="text-xs text-zinc-500">Date range</div><div className="font-medium">{dates[0] ?? "—"}{dates.length > 1 ? " – " + dates[dates.length-1] : ""}</div></div>
                  <div><div className="text-xs text-zinc-500">Processes</div><div className="font-medium">{processes.join(", ") || "—"}</div></div>
                  <div><div className="text-xs text-zinc-500">Employees</div><div className="font-medium">{employees.length}</div></div>
                  <div><div className="text-xs text-zinc-500">Assignments</div><div className="font-medium">{r.assignments.length}</div></div>
                </div>
                <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Lifecycle: {r.status === "PUBLISHED" ? "Published" : r.status === "GENERATED" ? "Generated (validated status not persisted separately)" : r.status}. Sources: {Array.from(new Set(r.assignments.map((a)=>a.source))).join(", ") || "—"}. Conflicts: {r.conflictCount}.</div>
              </CardContent></Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ActivityTab({ auditLogs }: { auditLogs: Props["auditLogs"] }) {
  return (
    <div className="space-y-4">
      <div><h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">Activity</h2><p className="text-sm text-zinc-500 dark:text-zinc-400">Chronological pod and membership audit events from existing audit infrastructure.</p></div>
      <Card><CardContent className="p-4">
        {auditLogs.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No pod activity recorded yet.</p> : (
          <div className="space-y-3">{auditLogs.map((log) => (
            <div key={log.id} className="flex gap-3 border-b border-zinc-100 pb-3 last:border-0 last:pb-0 dark:border-zinc-800/80">
              <div className="mt-0.5 rounded-full bg-zinc-100 p-1.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Activity className="h-3.5 w-3.5" /></div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-zinc-900 dark:text-zinc-100">{actionLabel(log.action)}</span><Badge tone="default">{log.entity}</Badge></div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">{fmtDate(log.createdAt)} · {log.actor}</div>
              </div>
            </div>
          ))}</div>
        )}
      </CardContent></Card>
    </div>
  );
}

function Metric({ icon: Icon, label, value, sub, tone }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number; sub?: string; tone?: string }) {
  return <Card><CardContent className="flex items-center gap-3 p-4"><div className="rounded-lg bg-zinc-100 p-2 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Icon className="h-4 w-4" /></div><div><div className={cn("text-xl font-semibold text-zinc-950 dark:text-zinc-50", tone)}>{value}</div><div className="text-xs text-zinc-500 dark:text-zinc-400">{label}</div>{sub && <div className="text-[11px] text-zinc-400">{sub}</div>}</div></CardContent></Card>;
}
function Info({ label, value }: { label: string; value: React.ReactNode }) { return <div><dt className="text-zinc-500 dark:text-zinc-400">{label}</dt><dd className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-100">{value}</dd></div>; }
function Signal({ tone, children }: { tone: "red" | "amber" | "green"; children: React.ReactNode }) {
  const cls = tone === "red" ? "text-red-700 bg-red-50 border-red-200/70 dark:text-red-300 dark:bg-red-950/20 dark:border-red-900/40" : tone === "amber" ? "text-amber-700 bg-amber-50 border-amber-200/70 dark:text-amber-300 dark:bg-amber-950/20 dark:border-amber-900/40" : "text-emerald-700 bg-emerald-50 border-emerald-200/70 dark:text-emerald-300 dark:bg-emerald-950/20 dark:border-emerald-900/40";
  return <div className={cn("rounded-md border px-3 py-2 text-sm", cls)}>{children}</div>;
}

function EditPodDrawer({ open, onClose, pod, activeMembers, pending, run }: { open: boolean; onClose: () => void; pod: Props["pod"]; activeMembers: Membership[]; pending: boolean; run: (fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) => void }) {
  const [name, setName] = useState(pod.name);
  const [description, setDescription] = useState(pod.description ?? "");
  const [leadEmployeeId, setLeadEmployeeId] = useState(pod.leadEmployeeId ?? "");
  const [isActive, setIsActive] = useState(pod.isActive);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("id", pod.id); fd.set("name", name); fd.set("description", description); fd.set("brandId", pod.brandId ?? ""); fd.set("leadEmployeeId", leadEmployeeId); fd.set("isActive", String(isActive));
    run(fd, updatePod, "Pod updated", onClose);
  }
  return (
    <Drawer open={open} onClose={onClose} title="Edit pod">
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1"><Label>Name</Label><Input value={name} onChange={(e)=>setName(e.target.value)} required /></div>
        <div className="space-y-1"><Label>Description</Label><Input value={description} onChange={(e)=>setDescription(e.target.value)} /></div>
        <div className="space-y-1"><Label>Brand</Label><Input value={pod.brandName ?? "—"} disabled /><p className="text-xs text-zinc-500">Brand is fixed for existing pods with members/history; create a new pod and transfer explicitly if brand changes are needed.</p></div>
        <div className="space-y-1"><Label>Team lead</Label><Select value={leadEmployeeId} onChange={(e)=>setLeadEmployeeId(e.target.value)}><option value="">No lead</option>{activeMembers.filter((m)=>m.employee.status==="ACTIVE").map((m) => <option key={m.employeeId} value={m.employeeId}>{m.employee.firstName} {m.employee.lastName}</option>)}</Select></div>
        <div className="space-y-1"><Label>Status</Label><Select value={isActive ? "true" : "false"} onChange={(e)=>setIsActive(e.target.value==="true")}><option value="true">Active</option><option value="false">Inactive</option></Select></div>
        <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800"><Button type="submit" loading={pending}>Save changes</Button><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button></div>
      </form>
    </Drawer>
  );
}

function AddMemberDrawer({ open, onClose, podId, brandId, allEmployees, existingMemberIds, pending, run }: { open: boolean; onClose: () => void; podId: string; brandId: string | null; allEmployees: Props["allEmployees"]; existingMemberIds: Set<string>; pending: boolean; run: (fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) => void }) {
  const [employeeId, setEmployeeId] = useState("");
  const [q, setQ] = useState("");
  const candidates = allEmployees.filter((e) => {
    if (existingMemberIds.has(e.id)) return false;
    if (e.status !== "ACTIVE") return false;
    if (q.trim()) { const hay = (e.firstName + " " + e.lastName + " " + e.email + " " + e.employeeCode).toLowerCase(); if (!hay.includes(q.trim().toLowerCase())) return false; }
    return true;
  });
  const selected = allEmployees.find((e) => e.id === employeeId);
  const brandWarning = !!(selected && brandId && selected.brandIds.length > 0 && !selected.brandIds.includes(brandId));
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!employeeId) return;
    const fd = new FormData(); fd.set("podId", podId); fd.set("employeeId", employeeId);
    run(fd, addPodMember, "Employee added to pod", () => { setEmployeeId(""); setQ(""); onClose(); });
  }
  return (
    <Drawer open={open} onClose={onClose} title="Add employee to pod">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Single-primary-pod is enforced: adding this employee will deactivate any other active primary pod membership and record audit events.</p>
        <div className="space-y-1"><Label>Search</Label><Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search active employees..." /></div>
        <div className="space-y-1"><Label>Employee</Label><Select value={employeeId} onChange={(e)=>setEmployeeId(e.target.value)} required><option value="">Select employee</option>{candidates.slice(0,100).map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} ({e.employeeCode}){e.currentPodName ? " — current: " + e.currentPodName : ""}</option>)}</Select></div>
        {selected?.currentPodName && <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300">Currently in <strong>{selected.currentPodName}</strong>. That primary membership will be deactivated.</div>}
        {brandWarning && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300">Employee&apos;s active brand assignments do not include this pod&apos;s brand. Server validation may block this action.</div>}
        <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800"><Button type="submit" loading={pending} disabled={!employeeId}>Add member</Button><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button></div>
      </form>
    </Drawer>
  );
}

function TransferMemberDrawer({ open, onClose, pod, member, allPods, pending, run }: { open: boolean; onClose: () => void; pod: Props["pod"]; member: Membership | null; allPods: { id: string; name: string }[]; pending: boolean; run: (fd: FormData, fn: (fd: FormData) => Promise<ActionRes>, success: string, onSuccess?: () => void) => void }) {
  const [toPodId, setToPodId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  if (!member) return null;
  const destinations = allPods.filter((p) => p.id !== pod.id);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!member || !toPodId || !confirmed) return;
    const fd = new FormData(); fd.set("employeeId", member.employeeId); fd.set("fromPodId", pod.id); fd.set("toPodId", toPodId);
    run(fd, transferPodMember, "Employee transferred", () => { setToPodId(""); setConfirmed(false); onClose(); });
  }
  return (
    <Drawer open={open} onClose={() => { setConfirmed(false); onClose(); }} title="Transfer employee">
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm dark:border-zinc-800 dark:bg-zinc-900/40">
          <div><span className="text-zinc-500">Employee:</span> <span className="font-medium">{member.employee.firstName} {member.employee.lastName}</span></div>
          <div><span className="text-zinc-500">Current pod:</span> <span className="font-medium">{pod.name}</span></div>
        </div>
        <div className="space-y-1"><Label>Destination pod</Label><Select value={toPodId} onChange={(e)=>setToPodId(e.target.value)} required><option value="">Select destination pod</option>{destinations.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300">Transfer moves primary membership. Source membership is deactivated, destination activated. Historical roster assignments are preserved. Single-primary-pod is enforced.</div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e)=>setConfirmed(e.target.checked)} className="mt-1" /><span>I confirm this transfer.</span></label>
        <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800"><Button type="submit" loading={pending} disabled={!toPodId || !confirmed}>Transfer</Button><Button type="button" variant="secondary" onClick={() => { setConfirmed(false); onClose(); }}>Cancel</Button></div>
      </form>
    </Drawer>
  );
}

function StatusModal({ open, onClose, isActive, podId, podName, pending, onDone }: { open: boolean; onClose: () => void; isActive: boolean; podId: string; podName: string; pending: boolean; onDone: () => void }) {
  const { toast } = useToast();
  const [working, startTransition] = useTransition();
  function confirm() {
    startTransition(async () => {
      const res = await bulkSetPodActive({ podIds: [podId], isActive: !isActive });
      if (res.ok) { toast({ title: !isActive ? "Pod activated" : "Pod deactivated", tone: "success" }); onDone(); }
      else toast({ title: res.error, tone: "error" });
    });
  }
  const busy = pending || working;
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={isActive ? "Deactivate pod" : "Activate pod"}>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{isActive ? `Deactivate ${podName}? It will remain discoverable. Historical memberships, process relationships, and roster records are preserved. It should not be used for inappropriate future scheduling per existing backend rules.` : `Activate ${podName}? It will be restored for normal use where valid.`}</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button variant={isActive ? "danger" : "primary"} loading={busy} onClick={confirm}>{isActive ? "Deactivate" : "Activate"}</Button></div>
    </Modal>
  );
}
