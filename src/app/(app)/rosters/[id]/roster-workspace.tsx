"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addManualAssignment, compareRosters, deleteAssignment, getRosterCellCandidates, type RosterDiff } from "@/lib/actions/rosters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { roleHasPermission } from "@/lib/access/permissions";
import type { Role } from "@/lib/access/types";

type Process = { id: string; name: string; brandId: string; brandName: string };
type Brand = { id: string; name: string };
type Pod = { id: string; name: string; memberIds: string[] };
type Emp = { id: string; name: string };
type Assignment = { id: string; date: string; employeeId: string; employeeName: string; brandId: string; brandName: string; processId: string; processName: string; podId: string | null; podName: string | null; source: "GENERATED" | "MANUAL"; notes: string | null };
type Conflict = { id: string; date: string; brandId: string | null; brandName: string; processId: string | null; processName: string; employeeId: string | null; severity: string; status: string; reason: string; requiredCount: number | null; availableCount: number | null; suggestions: string[] };
type WorkingRule = { processId: string; dayOfWeek: string; isWorkingDay: boolean };
type CoverageReq = { processId: string; dayOfWeek: string | null; date: string | null; minEmployees: number };
type Holiday = { brandId: string | null; processId: string | null; date: string };
type AuditLogEntry = { id: string; action: string; actor: string; entity: string; entityId: string | null; before: unknown; after: unknown; createdAt: string };
type SameMonthRoster = { id: string; name: string; status: string };

const DOW = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

function dow(date: string) { return DOW[new Date(`${date}T00:00:00.000Z`).getUTCDay()]!; }

function isOperating(process: Process, date: string, rules: WorkingRule[], holidays: Holiday[]) {
  const day = dow(date);
  const rule = rules.find((r) => r.processId === process.id && r.dayOfWeek === day);
  if (!rule || !rule.isWorkingDay) return false;
  const holiday = holidays.find((h) => h.date === date && (h.processId === process.id || (h.brandId === process.brandId && !h.processId) || (!h.brandId && !h.processId)));
  return !holiday;
}

function requiredFor(processId: string, date: string, reqs: CoverageReq[]) {
  const day = dow(date);
  const specific = reqs.find((r) => r.processId === processId && r.date === date);
  if (specific) return specific.minEmployees;
  const byDay = reqs.find((r) => r.processId === processId && !r.date && r.dayOfWeek === day);
  if (byDay) return byDay.minEmployees;
  const generic = reqs.find((r) => r.processId === processId && !r.date && !r.dayOfWeek);
  return generic?.minEmployees ?? 0;
}

export function RosterWorkspace(props: {
  rosterId: string; role?: Role; month: number; year: number; dates: string[];
  processes: Process[]; brands: Brand[]; pods: Pod[]; employees: Emp[];
  assignments: Assignment[]; conflicts: Conflict[];
  workingRules: WorkingRule[]; coverageRequirements: CoverageReq[]; holidays: Holiday[];
  auditLogs: AuditLogEntry[]; sameMonthRosters: SameMonthRoster[];
}) {
  const { rosterId, dates, processes, assignments, conflicts } = props;
  const [tab, setTab] = useState<"heatmap" | "conflicts" | "views" | "fairness" | "history">("heatmap");
  const tabs = [["heatmap", "Heatmap"], ["conflicts", "Conflicts"], ["views", "Views"], ["fairness", "Fairness"], ["history", "History"]] as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 no-print">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"}`}>{l}</button>)}
      </div>
      {tab === "heatmap" && <Heatmap {...props} />}
      {tab === "conflicts" && <ConflictsPanel rosterId={rosterId} conflicts={conflicts} processes={processes} dates={dates} />}
      {tab === "views" && <ViewsTab {...props} />}
      {tab === "fairness" && <FairnessTab assignments={assignments} employees={props.employees} holidays={props.holidays} />}
      {tab === "history" && <HistoryTab rosterId={rosterId} auditLogs={props.auditLogs} sameMonthRosters={props.sameMonthRosters} />}
    </div>
  );
}

function Heatmap(props: Parameters<typeof RosterWorkspace>[0]) {
  const { rosterId, dates, processes, assignments, workingRules, coverageRequirements, holidays } = props;
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [cell, setCell] = useState<{ date: string; processId: string } | null>(null);
  const [candidates, setCandidates] = useState<{ eligible: { employeeId: string; name: string; monthlyLoad: number; preferenceScore: number }[]; excluded: { employeeId: string; name: string; reasons: string[] }[] } | null>(null);
  const [overrideId, setOverrideId] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const canEdit = !props.role || roleHasPermission(props.role, "rosters:edit");
  const canOverride = !props.role || roleHasPermission(props.role, "rosters:override");

  const byBrand = useMemo(() => {
    const map = new Map<string, Process[]>();
    for (const p of processes) {
      const arr = map.get(p.brandName) ?? [];
      arr.push(p);
      map.set(p.brandName, arr);
    }
    return Array.from(map.entries());
  }, [processes]);

  const cellInfo = (process: Process, date: string) => {
    const operating = isOperating(process, date, workingRules, holidays);
    const req = operating ? requiredFor(process.id, date, coverageRequirements) : 0;
    const assigned = assignments.filter((a) => a.processId === process.id && a.date === date);
    return { operating, req, assigned };
  };

  async function openCell(date: string, processId: string) {
    setCell({ date, processId });
    setCandidates(null);
    setOverrideId("");
    setOverrideReason("");
    const res = await getRosterCellCandidates(rosterId, date, processId);
    if (res.ok) setCandidates(res.data);
    else toast({ title: res.error, tone: "error" });
  }

  function remove(assignmentId: string) {
    const fd = new FormData();
    fd.set("rosterId", rosterId);
    fd.set("assignmentId", assignmentId);
    start(async () => {
      const res = await deleteAssignment(fd);
      toast({ title: res.ok ? "Assignment removed and revalidated" : res.error, tone: res.ok ? "success" : "error" });
      if (res.ok) { router.refresh(); if (cell) openCell(cell.date, cell.processId); }
    });
  }

  function add(employeeId: string, override = false) {
    if (!cell) return;
    if (override && !overrideReason.trim()) { toast({ title: "Override reason is required", tone: "error" }); return; }
    const fd = new FormData();
    fd.set("rosterId", rosterId);
    fd.set("employeeId", employeeId);
    fd.set("processId", cell.processId);
    fd.set("date", cell.date);
    if (override) { fd.set("override", "true"); fd.set("overrideReason", overrideReason.trim()); }
    start(async () => {
      const res = await addManualAssignment(fd);
      toast({ title: res.ok ? (override ? "Override assignment added and revalidated" : "Assignment added and revalidated") : res.error, tone: res.ok ? (override ? "info" : "success") : "error" });
      if (res.ok) { router.refresh(); openCell(cell.date, cell.processId); }
    });
  }

  const selectedProcess = cell ? processes.find((p) => p.id === cell.processId) : null;
  const selectedAssignments = cell ? assignments.filter((a) => a.date === cell.date && a.processId === cell.processId) : [];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Coverage heatmap</CardTitle>
          <div className="flex flex-wrap gap-3 text-xs text-zinc-600 dark:text-zinc-400">
            <span><span className="inline-block h-3 w-3 rounded bg-emerald-200 align-middle mr-1" />Covered</span>
            <span><span className="inline-block h-3 w-3 rounded bg-amber-200 align-middle mr-1" />Tight</span>
            <span><span className="inline-block h-3 w-3 rounded bg-red-200 align-middle mr-1" />Understaffed</span>
            <span><span className="inline-block h-3 w-3 rounded bg-zinc-200 align-middle mr-1" />Off/holiday</span>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-auto max-h-[70vh]">
          <table className="w-full min-w-[900px] text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-white dark:bg-zinc-950">
              <tr>
                <th className="sticky left-0 z-20 bg-white dark:bg-zinc-950 border-b border-r border-zinc-200 dark:border-zinc-800 p-2 text-left min-w-[180px]">Process</th>
                {dates.map((d) => <th key={d} className="border-b border-zinc-200 dark:border-zinc-800 p-1 min-w-[52px] text-center font-normal text-zinc-500">{d.slice(8)}<div>{dow(d).slice(0, 2)}</div></th>)}
              </tr>
            </thead>
            <tbody>
              {byBrand.map(([brandName, procs]) => (
                <Fragment key={brandName}>
                  <tr key={`b-${brandName}`}><td colSpan={dates.length + 1} className="sticky left-0 bg-zinc-50 dark:bg-zinc-900 p-2 font-semibold border-b border-zinc-200 dark:border-zinc-800">{brandName}</td></tr>
                  {procs.map((p) => (
                    <tr key={p.id}>
                      <td className="sticky left-0 z-10 bg-white dark:bg-zinc-950 border-b border-r border-zinc-200 dark:border-zinc-800 p-2 font-medium">{p.name}</td>
                      {dates.map((d) => {
                        const { operating, req, assigned } = cellInfo(p, d);
                        const count = assigned.length;
                        let cls = "bg-zinc-100 text-zinc-400 dark:bg-zinc-900 dark:text-zinc-600";
                        let label = "—";
                        if (operating && req > 0) {
                          label = `${count}/${req}`;
                          if (count < req) cls = "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200";
                          else if (count === req) cls = "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200";
                          else cls = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200";
                        } else if (operating) {
                          label = `${count}/0`;
                          cls = "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300";
                        }
                        return (
                          <td key={d} className="border-b border-zinc-100 dark:border-zinc-900 p-0.5 text-center">
                            <button type="button" onClick={() => openCell(d, p.id)} className={`w-full rounded px-1 py-1.5 ${cls} hover:ring-2 ring-zinc-400`} title={`${p.brandName} / ${p.name} ${d}: ${label}`}>
                              {label}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>

      <Drawer open={!!cell} onClose={() => setCell(null)} title={cell && selectedProcess ? `${selectedProcess.brandName} / ${selectedProcess.name} — ${cell.date}` : "Cell"} wide>
        {cell && (
          <div className="space-y-5 text-sm">
            <div>
              <div className="font-medium mb-2">Assigned employees</div>
              <div className="space-y-2">
                {selectedAssignments.map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                    <div>
                      <div className="font-medium">{a.employeeName} {a.source === "MANUAL" && <Badge tone="amber">MANUAL</Badge>} {a.notes?.startsWith("MANAGER_OVERRIDE") && <Badge tone="red">OVERRIDE</Badge>}</div>
                      <div className="text-xs text-zinc-500">{a.source}{a.notes ? ` · ${a.notes}` : ""}</div>
                    </div>
                    {canEdit && <Button size="sm" variant="ghost" disabled={pending} onClick={() => remove(a.id)}>Remove</Button>}
                  </div>
                ))}
                {selectedAssignments.length === 0 && <p className="text-zinc-500">No assignments.</p>}
              </div>
            </div>

            <div>
              <div className="font-medium mb-2">Eligible candidates</div>
              {!candidates && <p className="text-zinc-500">Loading...</p>}
              <div className="space-y-2">
                {candidates?.eligible.map((c) => (
                  <div key={c.employeeId} className="flex items-center justify-between rounded border border-emerald-200 px-3 py-2 dark:border-emerald-900">
                    <div><div className="font-medium">{c.name}</div><div className="text-xs text-zinc-500">Load: {c.monthlyLoad} · Preference: {c.preferenceScore}</div></div>
                    {canEdit && <Button size="sm" disabled={pending} onClick={() => add(c.employeeId, false)}>Assign</Button>}
                  </div>
                ))}
                {candidates && candidates.eligible.length === 0 && <p className="text-zinc-500">No eligible candidates.</p>}
              </div>
            </div>

            {canOverride && (
            <div>
              <div className="font-medium mb-2">Manager override (flagged & recorded)</div>
              <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto] items-end">
                <div className="space-y-1"><Label>Ineligible employee</Label>
                  <Select value={overrideId} onChange={(e) => setOverrideId(e.target.value)}>
                    <option value="">Select employee</option>
                    {candidates?.excluded.map((c) => <option key={c.employeeId} value={c.employeeId}>{c.name} — {c.reasons.join(", ")}</option>)}
                  </Select>
                </div>
                <div className="space-y-1"><Label>Override reason (required)</Label><Input value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="Why this override is necessary" /></div>
                <Button variant="danger" size="sm" disabled={pending || !overrideId || !overrideReason.trim()} onClick={() => add(overrideId, true)}>Override</Button>
              </div>
              <p className="mt-2 text-xs text-zinc-500">Overrides are explicit, audited, and never silent. Approved leave/emergency exceptions require a clear reason.</p>
            </div>
            )}

            <div>
              <div className="font-medium mb-2">Excluded employees</div>
              <div className="space-y-1">
                {candidates?.excluded.map((c) => (
                  <div key={c.employeeId} className="rounded border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                    <div className="font-medium">{c.name}</div>
                    <div className="text-xs text-zinc-500">{c.reasons.join("; ")}</div>
                  </div>
                ))}
                {candidates && candidates.excluded.length === 0 && <p className="text-zinc-500">No excluded employees.</p>}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </Card>
  );
}

function ConflictsPanel({ rosterId, conflicts, processes, dates }: { rosterId: string; conflicts: Conflict[]; processes: Process[]; dates: string[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [severity, setSeverity] = useState("ALL");
  const [brand, setBrand] = useState("ALL");
  const [processId, setProcessId] = useState("ALL");
  const [date, setDate] = useState("ALL");
  const [candidatesByKey, setCandidatesByKey] = useState<Record<string, { employeeId: string; name: string; monthlyLoad: number }[]>>({});

  const filtered = conflicts.filter((c) =>
    c.status === "UNRESOLVED" &&
    (severity === "ALL" || c.severity === severity) &&
    (brand === "ALL" || c.brandId === brand) &&
    (processId === "ALL" || c.processId === processId) &&
    (date === "ALL" || c.date === date)
  );
  const grouped = useMemo(() => {
    const map = new Map<string, Conflict[]>();
    for (const c of filtered) { const arr = map.get(c.date) ?? []; arr.push(c); map.set(c.date, arr); }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  async function loadCandidates(c: Conflict) {
    if (!c.processId) return;
    const key = `${c.date}|${c.processId}`;
    if (candidatesByKey[key]) return;
    const res = await getRosterCellCandidates(rosterId, c.date, c.processId);
    if (res.ok) setCandidatesByKey((prev) => ({ ...prev, [key]: res.data.eligible.map((e) => ({ employeeId: e.employeeId, name: e.name, monthlyLoad: e.monthlyLoad })) }));
  }

  function apply(c: Conflict, employeeId: string) {
    if (!c.processId) return;
    const fd = new FormData();
    fd.set("rosterId", rosterId); fd.set("employeeId", employeeId); fd.set("processId", c.processId); fd.set("date", c.date);
    start(async () => {
      const res = await addManualAssignment(fd);
      toast({ title: res.ok ? "Assignment applied and roster revalidated" : res.error, tone: res.ok ? "success" : "error" });
      if (res.ok) router.refresh();
    });
  }

  const brands = Array.from(new Set(conflicts.map((c) => c.brandId).filter(Boolean))) as string[];
  const brandNames = new Map(conflicts.map((c) => [c.brandId, c.brandName]));

  return (
    <Card>
      <CardHeader><CardTitle>Conflicts</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 md:grid-cols-4 no-print">
          <div className="space-y-1"><Label>Severity</Label><Select value={severity} onChange={(e) => setSeverity(e.target.value)}><option value="ALL">All</option><option value="CRITICAL">CRITICAL</option><option value="WARNING">WARNING</option></Select></div>
          <div className="space-y-1"><Label>Brand</Label><Select value={brand} onChange={(e) => setBrand(e.target.value)}><option value="ALL">All</option>{brands.map((b) => <option key={b} value={b}>{brandNames.get(b) ?? b}</option>)}</Select></div>
          <div className="space-y-1"><Label>Process</Label><Select value={processId} onChange={(e) => setProcessId(e.target.value)}><option value="ALL">All</option>{processes.map((p) => <option key={p.id} value={p.id}>{p.brandName} / {p.name}</option>)}</Select></div>
          <div className="space-y-1"><Label>Date</Label><Select value={date} onChange={(e) => setDate(e.target.value)}><option value="ALL">All</option>{dates.map((d) => <option key={d} value={d}>{d}</option>)}</Select></div>
        </div>
        {grouped.map(([d, items]) => (
          <div key={d} className="rounded-lg border border-zinc-200 dark:border-zinc-800">
            <div className="border-b border-zinc-200 px-4 py-2 font-medium dark:border-zinc-800">{d} <span className="text-zinc-500">({items.length})</span></div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {items.map((c) => {
                const key = `${c.date}|${c.processId}`;
                const cands = candidatesByKey[key] ?? [];
                return (
                  <div key={c.id} className="p-4 text-sm space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={c.severity === "CRITICAL" ? "red" : "amber"}>{c.severity}</Badge>
                      <span className="font-medium">{c.brandName} / {c.processName}</span>
                      <span className="text-zinc-500">Req {c.requiredCount ?? "—"} / Avail {c.availableCount ?? "—"}</span>
                    </div>
                    <div className="text-zinc-700 dark:text-zinc-300">{c.reason}</div>
                    <div className="text-zinc-500">Suggestions: {c.suggestions.join("; ")}</div>
                    <div className="flex flex-wrap gap-2 no-print">
                      {c.processId && <Button size="sm" variant="secondary" onClick={() => loadCandidates(c)}>Load eligible candidates</Button>}
                      {c.employeeId && <Button size="sm" variant="ghost" onClick={() => router.push(`/employees/${c.employeeId}`)}>Open employee</Button>}
                      {cands.slice(0, 5).map((cand) => (
                        <Button key={cand.employeeId} size="sm" disabled={pending} onClick={() => apply(c, cand.employeeId)}>Apply: {cand.name}</Button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {grouped.length === 0 && <p className="text-sm text-emerald-600">No unresolved conflicts for selected filters.</p>}
      </CardContent>
    </Card>
  );
}

function ViewsTab(props: Parameters<typeof RosterWorkspace>[0]) {
  const [view, setView] = useState<"company" | "pod" | "brand" | "process" | "employee">("company");
  const views = [["company", "Company-wide"], ["pod", "Pod-wise"], ["brand", "Brand-wise"], ["process", "Process-wise"], ["employee", "Employee-wise"]] as const;
  const { assignments, pods, rosterId } = props;
  const [pending, start] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  const canEdit = !props.role || roleHasPermission(props.role, "rosters:edit");

  function remove(assignmentId: string) {
    const fd = new FormData(); fd.set("rosterId", rosterId); fd.set("assignmentId", assignmentId);
    start(async () => { const res = await deleteAssignment(fd); toast({ title: res.ok ? "Removed" : res.error, tone: res.ok ? "success" : "error" }); if (res.ok) router.refresh(); });
  }

  const groups = useMemo(() => {
    const byDate = (a: Assignment, b: Assignment) => a.date.localeCompare(b.date) || a.employeeName.localeCompare(b.employeeName);
    if (view === "company") {
      const datesArr = Array.from(new Set(assignments.map((a) => a.date))).sort();
      return datesArr.map((d) => ({ key: d, title: d, rows: assignments.filter((a) => a.date === d).sort(byDate) }));
    }
    if (view === "brand") {
      const map = new Map<string, { title: string; rows: Assignment[] }>();
      for (const a of assignments) { const g = map.get(a.brandId) ?? { title: a.brandName, rows: [] }; g.rows.push(a); map.set(a.brandId, g); }
      return Array.from(map.entries()).sort((a,b)=>a[1].title.localeCompare(b[1].title)).map(([k,g])=>({key:k,title:g.title,rows:g.rows.sort(byDate)}));
    }
    if (view === "process") {
      const map = new Map<string, { title: string; rows: Assignment[] }>();
      for (const a of assignments) { const k = a.processId; const g = map.get(k) ?? { title: `${a.brandName} / ${a.processName}`, rows: [] }; g.rows.push(a); map.set(k, g); }
      return Array.from(map.entries()).sort((a,b)=>a[1].title.localeCompare(b[1].title)).map(([k,g])=>({key:k,title:g.title,rows:g.rows.sort(byDate)}));
    }
    if (view === "employee") {
      const map = new Map<string, { title: string; rows: Assignment[] }>();
      for (const a of assignments) { const g = map.get(a.employeeId) ?? { title: a.employeeName, rows: [] }; g.rows.push(a); map.set(a.employeeId, g); }
      return Array.from(map.entries()).sort((a,b)=>a[1].title.localeCompare(b[1].title)).map(([k,g])=>({key:k,title:g.title,rows:g.rows.sort(byDate)}));
    }
    return pods.map((p) => ({ key: p.id, title: p.name, rows: assignments.filter((a) => new Set(p.memberIds).has(a.employeeId)).sort(byDate) })).sort((a,b)=>a.title.localeCompare(b.title));
  }, [view, assignments, pods]);

  return (
    <Card>
      <CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Roster views</CardTitle><div className="flex flex-wrap gap-2">{views.map(([k,l]) => <Button key={k} size="sm" variant={view===k?"primary":"secondary"} onClick={() => setView(k)}>{l}</Button>)}</div></div></CardHeader>
      <CardContent className="space-y-4">
        {groups.map((g) => (
          <div key={g.key} className="rounded-lg border border-zinc-200 dark:border-zinc-800">
            <div className="border-b border-zinc-200 px-4 py-2 text-sm font-medium dark:border-zinc-800">{g.title} <span className="text-zinc-500">({g.rows.length})</span></div>
            <div className="px-4 py-2 overflow-x-auto">
              <table className="w-full text-sm"><thead><tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Employee</th><th className="py-2 pr-3">Brand</th><th className="py-2 pr-3">Process</th><th className="py-2 pr-3">Source</th><th className="py-2"></th></tr></thead>
                <tbody>{g.rows.map((a) => <tr key={a.id} className="border-b border-zinc-100 dark:border-zinc-900"><td className="py-2 pr-3">{a.date}</td><td className="py-2 pr-3">{a.employeeName}</td><td className="py-2 pr-3">{a.brandName}</td><td className="py-2 pr-3">{a.processName}</td><td className="py-2 pr-3"><Badge tone={a.source==="MANUAL"?"amber":"default"}>{a.source}</Badge></td><td className="py-2">{canEdit && <Button size="sm" variant="ghost" disabled={pending} onClick={() => remove(a.id)}>Remove</Button>}</td></tr>)}</tbody></table>
            </div>
          </div>
        ))}
        {groups.length === 0 && <p className="text-sm text-zinc-500">No data.</p>}
      </CardContent>
    </Card>
  );
}

function FairnessTab({ assignments, employees, holidays }: { assignments: Assignment[]; employees: Emp[]; holidays: Holiday[] }) {
  const rows = useMemo(() => {
    const map = new Map<string, { count: number; weekend: number; holiday: number }>();
    for (const e of employees) map.set(e.id, { count: 0, weekend: 0, holiday: 0 });
    for (const a of assignments) {
      const r = map.get(a.employeeId) ?? { count: 0, weekend: 0, holiday: 0 };
      r.count += 1;
      const day = new Date(`${a.date}T00:00:00.000Z`).getUTCDay();
      if (day === 0 || day === 6) r.weekend += 1;
      const isHoliday = holidays.some((h) => h.date === a.date && (h.processId === a.processId || (h.brandId === a.brandId && !h.processId) || (!h.brandId && !h.processId)));
      if (isHoliday) r.holiday += 1;
      map.set(a.employeeId, r);
    }
    return employees.map((e) => ({ ...e, ...(map.get(e.id) ?? { count: 0, weekend: 0, holiday: 0 }) })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [assignments, employees, holidays]);
  const values = rows.map((c) => c.count);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const avg = values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0;
  const maxBar = Math.max(1, max);
  return (
    <Card>
      <CardHeader><CardTitle>Fairness & load distribution</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3 text-sm">
          <div className="rounded border border-zinc-200 p-3 dark:border-zinc-800"><div className="text-zinc-500">Min load</div><div className="text-xl font-semibold">{min}</div></div>
          <div className="rounded border border-zinc-200 p-3 dark:border-zinc-800"><div className="text-zinc-500">Average load</div><div className="text-xl font-semibold">{avg.toFixed(1)}</div></div>
          <div className="rounded border border-zinc-200 p-3 dark:border-zinc-800"><div className="text-zinc-500">Max load</div><div className="text-xl font-semibold">{max}</div></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800"><th className="py-2 pr-3">Employee</th><th className="py-2 pr-3">Days worked</th><th className="py-2 pr-3">Weekend days</th><th className="py-2 pr-3">Holiday days</th><th className="py-2">Load</th></tr></thead>
            <tbody>{rows.map((c) => (
              <tr key={c.id} className="border-b border-zinc-100 dark:border-zinc-900">
                <td className="py-2 pr-3">{c.name}</td><td className="py-2 pr-3">{c.count}</td><td className="py-2 pr-3">{c.weekend}</td><td className="py-2 pr-3">{c.holiday}</td>
                <td className="py-2"><div className="flex items-center gap-2"><div className="h-3 w-32 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden"><div className="h-3 bg-zinc-700 dark:bg-zinc-300" style={{ width: `${(c.count / maxBar) * 100}%` }} /></div><span className="text-zinc-500">{c.count}</span></div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}


function HistoryTab({ rosterId, auditLogs, sameMonthRosters }: { rosterId: string; auditLogs: AuditLogEntry[]; sameMonthRosters: SameMonthRoster[] }) {
  const { toast } = useToast();
  const [compareId, setCompareId] = useState("");
  const [pending, start] = useTransition();
  const [diff, setDiff] = useState<RosterDiff | null>(null);

  function runCompare() {
    if (!compareId) return;
    start(async () => {
      const res = await compareRosters(rosterId, compareId);
      if (res.ok) setDiff(res.data);
      else { setDiff(null); toast({ title: res.error, tone: "error" }); }
    });
  }

  function fmt(v: unknown) {
    if (v == null) return "—";
    if (typeof v === "string") return v;
    try { return JSON.stringify(v); } catch { return String(v); }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Audit history</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800"><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Entity</th><th className="py-2 pr-3">Before</th><th className="py-2">After</th></tr></thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr key={l.id} className="border-b border-zinc-100 align-top dark:border-zinc-900">
                    <td className="py-2 pr-3 whitespace-nowrap text-zinc-500">{new Date(l.createdAt).toLocaleString()}</td>
                    <td className="py-2 pr-3"><Badge tone={l.action.includes("OVERRIDE") ? "red" : l.action.includes("PUBLISH") ? "green" : l.action.includes("REMOVE") ? "amber" : "default"}>{l.action}</Badge></td>
                    <td className="py-2 pr-3">{l.entity}{l.entityId ? <div className="text-xs text-zinc-400">{l.entityId.slice(0, 8)}</div> : null}</td>
                    <td className="py-2 pr-3 max-w-[240px] truncate text-xs text-zinc-500" title={fmt(l.before)}>{fmt(l.before)}</td>
                    <td className="py-2 max-w-[240px] truncate text-xs text-zinc-500" title={fmt(l.after)}>{fmt(l.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {auditLogs.length === 0 && <p className="text-sm text-zinc-500">No audit events yet.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Compare with same-month roster</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2 items-end no-print">
            <div className="space-y-1 min-w-[260px]">
              <Label>Roster to compare</Label>
              <Select value={compareId} onChange={(e) => setCompareId(e.target.value)}>
                <option value="">Select roster</option>
                {sameMonthRosters.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.status})</option>)}
              </Select>
            </div>
            <Button onClick={runCompare} loading={pending} disabled={!compareId}>Compare</Button>
          </div>
          {sameMonthRosters.length === 0 && <p className="text-sm text-zinc-500">No other rosters in the same month/year.</p>}
          {diff && (
            <div className="space-y-4 text-sm">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded border border-emerald-200 p-3 dark:border-emerald-900"><div className="text-zinc-500">Added assignments</div><div className="text-xl font-semibold text-emerald-700 dark:text-emerald-300">{diff.added.length}</div></div>
                <div className="rounded border border-red-200 p-3 dark:border-red-900"><div className="text-zinc-500">Removed assignments</div><div className="text-xl font-semibold text-red-700 dark:text-red-300">{diff.removed.length}</div></div>
                <div className="rounded border border-amber-200 p-3 dark:border-amber-900"><div className="text-zinc-500">Changed conflicts</div><div className="text-xl font-semibold text-amber-700 dark:text-amber-300">{diff.changedConflicts.length}</div></div>
              </div>
              <div>
                <div className="font-medium mb-1">Added assignments</div>
                {diff.added.length === 0 ? <p className="text-zinc-500">None</p> : <ul className="list-disc pl-5 space-y-1">{diff.added.slice(0, 50).map((a, i) => <li key={i}>{a.date} — {a.employeeName} — {a.brandName} / {a.processName}</li>)}</ul>}
              </div>
              <div>
                <div className="font-medium mb-1">Removed assignments</div>
                {diff.removed.length === 0 ? <p className="text-zinc-500">None</p> : <ul className="list-disc pl-5 space-y-1">{diff.removed.slice(0, 50).map((a, i) => <li key={i}>{a.date} — {a.employeeName} — {a.brandName} / {a.processName}</li>)}</ul>}
              </div>
              <div>
                <div className="font-medium mb-1">Changed conflicts</div>
                {diff.changedConflicts.length === 0 ? <p className="text-zinc-500">None</p> : <ul className="list-disc pl-5 space-y-1">{diff.changedConflicts.slice(0, 50).map((c, i) => <li key={i}>{c.date} — {c.brandName} / {c.processName}<div className="text-xs text-zinc-500">Before: {c.before}</div><div className="text-xs text-zinc-500">After: {c.after}</div></li>)}</ul>}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
