"use client";

import { useMemo, useState, useTransition } from "react";
import { getScenarioContext, persistScenarioAsDraftRoster, runWhatIfScenario, type ScenarioMutation, type ScenarioRunResult } from "@/lib/actions/scenarios";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { roleHasPermission } from "@/lib/access/permissions";
import type { Role } from "@/lib/access/types";

type Ctx = { employees: { id: string; name: string; status: string }[]; processes: { id: string; name: string; brandName: string }[]; brands: { id: string; name: string }[] };

const PRESETS = {
  novacare: {
    label: "NovaCare critical",
    description: "Make Avery Reed (emp_nc_1) unavailable on 2026-12-10. NovaCare should show critical understaffing conflicts for affected process(es).",
    affectedBrandIds: ["brand_novacare"],
    focusDate: "2026-12-10",
    build: (ctx: Ctx): ScenarioMutation => {
      const emp = ctx.employees.find((e) => e.id === "emp_nc_1") ?? ctx.employees.find((e) => e.name.toLowerCase().includes("avery"));
      return { extraUnavailability: emp ? [{ employeeId: emp.id, date: "2026-12-10" }] : [] };
    },
  },
  orbitmart: {
    label: "OrbitMart covered",
    description: "Make Jordan Lee (emp_om_1) unavailable on 2026-12-10. OrbitMart Live Chat should remain covered by other eligible employees.",
    affectedBrandIds: ["brand_orbitmart"],
    focusDate: "2026-12-10",
    build: (ctx: Ctx): ScenarioMutation => {
      const emp = ctx.employees.find((e) => e.id === "emp_om_1") ?? ctx.employees.find((e) => e.name.toLowerCase().includes("jordan"));
      return { extraUnavailability: emp ? [{ employeeId: emp.id, date: "2026-12-10" }] : [] };
    },
  },
} as const;

type PresetKey = keyof typeof PRESETS;

export function ScenarioWorkspace({ initialMonth, initialYear, initialContext, initialError, role }: { initialMonth: number; initialYear: number; initialContext: Ctx; initialError: string | null; role?: Role }) {
  const canManage = !role || roleHasPermission(role, "scenarios:manage");
  const canApply = !role || roleHasPermission(role, "scenarios:apply");
  const { toast } = useToast();
  const [month, setMonth] = useState(initialMonth);
  const [year, setYear] = useState(initialYear);
  const [ctx, setCtx] = useState<Ctx>(initialContext);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ScenarioRunResult | null>(null);
  const [preset, setPreset] = useState<PresetKey | "custom">("novacare");
  const [unavailability, setUnavailability] = useState<{ employeeId: string; date: string }[]>([{ employeeId: "emp_nc_1", date: "2026-12-10" }]);
  const [inactiveIds, setInactiveIds] = useState<string[]>([]);
  const [persistName, setPersistName] = useState("");

  const mutation: ScenarioMutation = useMemo(() => {
    if (preset === "custom") return { extraUnavailability: unavailability.filter((u) => u.employeeId && u.date), inactiveEmployeeIds: inactiveIds };
    return PRESETS[preset].build(ctx);
  }, [preset, unavailability, inactiveIds, ctx]);

  function loadContext() {
    start(async () => {
      const res = await getScenarioContext(month, year);
      if (res.ok) { setCtx(res.data); toast({ title: "Context loaded", tone: "success" }); }
      else toast({ title: res.error, tone: "error" });
    });
  }

  function run() {
    start(async () => {
      const res = await runWhatIfScenario(month, year, mutation);
      if (res.ok) { setResult(res.data); toast({ title: "Scenario executed (in-memory, live data unchanged)", tone: "success" }); }
      else toast({ title: res.error, tone: "error" });
    });
  }

  function persist() {
    const name = persistName.trim() || `Scenario ${month}/${year} ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;
    start(async () => {
      const res = await persistScenarioAsDraftRoster(month, year, name, mutation);
      if (res.ok) toast({ title: `Persisted as roster draft (${res.data.rosterId.slice(0, 8)})`, tone: "success" });
      else toast({ title: res.error, tone: "error" });
    });
  }

  function addUnavailabilityRow() {
    setUnavailability((rows) => [...rows, { employeeId: ctx.employees[0]?.id ?? "", date: `${year}-${String(month).padStart(2, "0")}-10` }]);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">What-if scenarios</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">DB-backed scenario sandbox. Loads live data, clones in memory, runs the real scheduling engine, and shows before/after delta. Live roster data is never mutated unless you explicitly persist a draft run.</p>
      </div>

      {initialError && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">{initialError}</div>}

      <Card>
        <CardHeader><CardTitle>Scenario setup</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4 items-end">
            <div className="space-y-1"><Label>Month</Label><Input type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} /></div>
            <div className="space-y-1"><Label>Year</Label><Input type="number" min={2020} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value))} /></div>
            <Button variant="secondary" onClick={loadContext} loading={pending}>Load live context</Button>
            {canManage && <Button onClick={run} loading={pending}>Run scenario</Button>}
          </div>

          <div className="flex flex-wrap gap-2">
            {(Object.keys(PRESETS) as PresetKey[]).map((k) => (
              <Button key={k} size="sm" variant={preset === k ? "primary" : "secondary"} onClick={() => setPreset(k)}>{PRESETS[k].label}</Button>
            ))}
            <Button size="sm" variant={preset === "custom" ? "primary" : "secondary"} onClick={() => setPreset("custom")}>Custom</Button>
          </div>

          {preset !== "custom" && (
            <div className="rounded-md border border-zinc-200 p-3 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
              <div className="font-medium text-zinc-900 dark:text-zinc-100">{PRESETS[preset].label}</div>
              <div>{PRESETS[preset].description}</div>
            </div>
          )}

          {preset === "custom" && (
            <div className="space-y-4 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
              <div>
                <div className="flex items-center justify-between mb-2"><div className="font-medium text-sm">Extra unavailability</div><Button size="sm" variant="secondary" onClick={addUnavailabilityRow}>Add row</Button></div>
                <div className="space-y-2">
                  {unavailability.map((u, i) => (
                    <div key={i} className="grid gap-2 md:grid-cols-[1fr_180px_auto] items-end">
                      <div className="space-y-1"><Label>Employee</Label><Select value={u.employeeId} onChange={(e) => setUnavailability((rows) => rows.map((r, idx) => idx === i ? { ...r, employeeId: e.target.value } : r))}><option value="">Select</option>{ctx.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select></div>
                      <div className="space-y-1"><Label>Date</Label><Input type="date" value={u.date} onChange={(e) => setUnavailability((rows) => rows.map((r, idx) => idx === i ? { ...r, date: e.target.value } : r))} /></div>
                      <Button variant="ghost" size="sm" onClick={() => setUnavailability((rows) => rows.filter((_, idx) => idx !== i))}>Remove</Button>
                    </div>
                  ))}
                  {unavailability.length === 0 && <p className="text-sm text-zinc-500">No extra unavailability.</p>}
                </div>
              </div>
              <div>
                <div className="font-medium text-sm mb-2">Mark employees inactive for scenario</div>
                <div className="flex flex-wrap gap-2">
                  {ctx.employees.slice(0, 40).map((e) => {
                    const on = inactiveIds.includes(e.id);
                    return <button key={e.id} type="button" onClick={() => setInactiveIds((ids) => on ? ids.filter((x) => x !== e.id) : [...ids, e.id])} className={`rounded-full px-3 py-1 text-xs border ${on ? "bg-red-100 border-red-300 text-red-800 dark:bg-red-950 dark:border-red-800 dark:text-red-200" : "bg-zinc-50 border-zinc-200 text-zinc-700 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300"}`}>{e.name}{on ? " (inactive)" : ""}</button>;
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 items-end border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <div className="space-y-1 min-w-[260px]"><Label>Persist as DRAFT roster name (optional)</Label><Input value={persistName} onChange={(e) => setPersistName(e.target.value)} placeholder={`Scenario ${month}/${year}`} /></div>
            {canApply && <Button variant="secondary" onClick={persist} loading={pending} disabled={!result}>Persist DRAFT scenario run</Button>}
            {result && <span className="text-xs text-zinc-500">Persists the current scenario result. Live data is not mutated.</span>}
          </div>
        </CardContent>
      </Card>

      {result && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Before (live baseline)</CardTitle></CardHeader>
              <CardContent className="text-sm space-y-2">
                <div>Overall status: <Badge tone={tone(result.delta.baseline.status)}>{result.delta.baseline.status}</Badge></div>
                <div>Assignments: {result.delta.baseline.assignments}</div>
                <div>Unresolved conflicts: {result.delta.baseline.unresolvedConflicts}</div>
                <BrandStatusBadges label="Affected brand status" result={result.baseline} ctx={ctx} preset={preset} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>After (what-if scenario)</CardTitle></CardHeader>
              <CardContent className="text-sm space-y-2">
                <div>Overall status: <Badge tone={tone(result.delta.scenario.status)}>{result.delta.scenario.status}</Badge></div>
                <div>Assignments: {result.delta.scenario.assignments}</div>
                <div>Unresolved conflicts: {result.delta.scenario.unresolvedConflicts}</div>
                <BrandStatusBadges label="Affected brand status" result={result.scenario} ctx={ctx} preset={preset} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>Delta</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-3 md:grid-cols-4">
                <DeltaStat label="Added assignments" value={result.delta.addedAssignments.length} tone="green" />
                <DeltaStat label="Removed assignments" value={result.delta.removedAssignments.length} tone="red" />
                <DeltaStat label="Added conflicts" value={result.delta.addedConflicts.length} tone="red" />
                <DeltaStat label="Removed conflicts" value={result.delta.removedConflicts.length} tone="green" />
              </div>

              <DeltaList title="Added conflicts" empty="No new conflicts." items={result.delta.addedConflicts.map((c) => `${c.date} — ${c.brandName} / ${c.processName}: ${c.reason} [${c.severity}]`)} />
              <DeltaList title="Removed conflicts" empty="No conflicts removed." items={result.delta.removedConflicts.map((c) => `${c.date} — ${c.brandName} / ${c.processName}: ${c.reason}`)} />
              <DeltaList title="Removed assignments" empty="No assignments removed." items={result.delta.removedAssignments.map((a) => `${a.date} — ${a.employeeName} — ${a.brandName} / ${a.processName}`)} />
              <DeltaList title="Added assignments" empty="No assignments added." items={result.delta.addedAssignments.slice(0, 30).map((a) => `${a.date} — ${a.employeeName} — ${a.brandName} / ${a.processName}`)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Scenario conflicts (focus)</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Brand</th><th className="py-2 pr-3">Process</th><th className="py-2 pr-3">Severity</th><th className="py-2">Reason</th></tr></thead>
                <tbody>
                  {result.scenario.conflicts.filter((c) => c.status === "UNRESOLVED").slice(0, 50).map((c, i) => (
                    <tr key={i} className="border-b border-zinc-100 dark:border-zinc-900 align-top">
                      <td className="py-2 pr-3">{c.date}</td><td className="py-2 pr-3">{c.brandId}</td><td className="py-2 pr-3">{c.processId}</td>
                      <td className="py-2 pr-3"><Badge tone={c.severity === "CRITICAL" ? "red" : "amber"}>{c.severity}</Badge></td>
                      <td className="py-2">{c.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.scenario.conflicts.filter((c) => c.status === "UNRESOLVED").length === 0 && <p className="text-sm text-emerald-600 mt-2">No unresolved conflicts in scenario.</p>}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function BrandStatusBadges({ label, result, ctx, preset }: { label: string; result: ScenarioRunResult["baseline"]; ctx: Ctx; preset: PresetKey | "custom" }) {
  const brandIds = preset !== "custom" ? [...PRESETS[preset].affectedBrandIds] : Array.from(new Set(result.conflicts.filter((c) => c.status === "UNRESOLVED").map((c) => c.brandId)));
  if (brandIds.length === 0) return null;
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className="flex flex-wrap gap-2">
        {brandIds.map((brandId) => {
          const name = ctx.brands.find((b) => b.id === brandId)?.name ?? brandId;
          const unresolved = result.conflicts.filter((c) => c.brandId === brandId && c.status === "UNRESOLVED");
          const critical = unresolved.some((c) => c.severity === "CRITICAL");
          const status = unresolved.length === 0 ? "Covered" : critical ? "Critical understaffing" : "Needs review";
          const t: "green" | "red" | "amber" = unresolved.length === 0 ? "green" : critical ? "red" : "amber";
          return <Badge key={brandId} tone={t}>{name}: {status}{unresolved.length > 0 ? ` (${unresolved.length})` : ""}</Badge>;
        })}
      </div>
    </div>
  );
}

function tone(status: string) {
  if (status === "GENERATED" || status === "PUBLISHED") return "green" as const;
  if (status === "INVALID") return "red" as const;
  if (status === "NEEDS_REVIEW") return "amber" as const;
  return "default" as const;
}

function DeltaStat({ label, value, tone: t }: { label: string; value: number; tone: "green" | "red" }) {
  const cls = t === "red" ? "border-red-200 dark:border-red-900 text-red-700 dark:text-red-300" : "border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300";
  return <div className={`rounded border p-3 ${cls}`}><div className="text-zinc-500 text-xs">{label}</div><div className="text-xl font-semibold">{value}</div></div>;
}

function DeltaList({ title, empty, items }: { title: string; empty: string; items: string[] }) {
  return (
    <div>
      <div className="font-medium mb-1">{title}</div>
      {items.length === 0 ? <p className="text-zinc-500">{empty}</p> : <ul className="list-disc pl-5 space-y-1">{items.slice(0, 20).map((it, i) => <li key={i}>{it}</li>)}{items.length > 20 && <li className="text-zinc-500">...and {items.length - 20} more</li>}</ul>}
    </div>
  );
}
