"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createBrandOnboarding } from "@/lib/actions/onboarding";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

type Employee = { id: string; firstName: string; lastName: string; email: string };
type Day = { dayOfWeek: "SUNDAY"|"MONDAY"|"TUESDAY"|"WEDNESDAY"|"THURSDAY"|"FRIDAY"|"SATURDAY"; isWorkingDay: boolean };
const DAYS: Day["dayOfWeek"][] = ["SUNDAY","MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY"];
const defaultDays = (): Day[] => DAYS.map((d) => ({ dayOfWeek: d, isWorkingDay: !["SATURDAY","SUNDAY"].includes(d) }));

function slugify(v: string) {
  return v.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-");
}

export function OnboardingWizard({ employees }: { employees: Employee[] }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [brand, setBrand] = useState({ name: "", slug: "", description: "" });
  const [processes, setProcesses] = useState([{ name: "", description: "" }]);
  const [assignments, setAssignments] = useState<Record<string, number[]>>({});
  const [rules, setRules] = useState<Record<number, { days: Day[]; minEmployees: number }>>({ 0: { days: defaultDays(), minEmployees: 1 } });

  const canNext = useMemo(() => {
    if (step === 1) return brand.name.trim() && brand.slug.trim();
    if (step === 2) return processes.every((p) => p.name.trim());
    if (step === 4) return processes.every((_, i) => (rules[i]?.minEmployees ?? 1) >= 1);
    return true;
  }, [step, brand, processes, rules]);

  function updateProcess(index: number, patch: Partial<{ name: string; description: string }>) {
    setProcesses((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }
  function addProcess() {
    setProcesses((prev) => {
      const next = [...prev, { name: "", description: "" }];
      setRules((r) => ({ ...r, [next.length - 1]: { days: defaultDays(), minEmployees: 1 } }));
      return next;
    });
  }
  function toggleAssignment(employeeId: string, processIndex: number) {
    setAssignments((prev) => {
      const current = prev[employeeId] ?? [];
      const has = current.includes(processIndex);
      const next = has ? current.filter((i) => i !== processIndex) : [...current, processIndex];
      return { ...prev, [employeeId]: next };
    });
  }
  function setRuleDay(processIndex: number, dayOfWeek: Day["dayOfWeek"], isWorkingDay: boolean) {
    setRules((prev) => {
      const r = prev[processIndex] ?? { days: defaultDays(), minEmployees: 1 };
      return { ...prev, [processIndex]: { ...r, days: r.days.map((d) => d.dayOfWeek === dayOfWeek ? { ...d, isWorkingDay } : d) } };
    });
  }
  function setMinEmployees(processIndex: number, value: number) {
    setRules((prev) => ({ ...prev, [processIndex]: { ...(prev[processIndex] ?? { days: defaultDays(), minEmployees: 1 }), minEmployees: value } }));
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const payload = {
        brand,
        processes,
        assignments: Object.entries(assignments)
          .filter(([, idxs]) => idxs.length > 0)
          .map(([employeeId, processIndexes]) => ({ employeeId, processIndexes })),
        operatingRules: processes.map((_, i) => ({
          processIndex: i,
          days: (rules[i]?.days ?? defaultDays()),
          minEmployees: rules[i]?.minEmployees ?? 1,
        })),
      };
      const res = await createBrandOnboarding(payload);
      if (!res.ok) { setError(res.error); return; }
      router.push(`/brands/${res.brandId}`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[1,2,3,4,5].map((s) => (
          <Badge key={s} tone={s === step ? "green" : "default"}>Step {s}</Badge>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle>{["Brand information","Operational processes","Assign employees","Operating days & coverage","Review & create"][step-1]}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {step === 1 && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1"><Label>Brand name</Label><Input value={brand.name} onChange={(e) => { const name = e.target.value; setBrand((b) => ({ ...b, name, slug: b.slug || slugify(name) })); }} /></div>
              <div className="space-y-1"><Label>Slug</Label><Input value={brand.slug} onChange={(e) => setBrand((b) => ({ ...b, slug: slugify(e.target.value) }))} /></div>
              <div className="space-y-1 md:col-span-2"><Label>Description</Label><Input value={brand.description} onChange={(e) => setBrand((b) => ({ ...b, description: e.target.value }))} /></div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              {processes.map((p, i) => (
                <div key={i} className="grid gap-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-800 md:grid-cols-2">
                  <div className="space-y-1"><Label>Process name</Label><Input value={p.name} onChange={(e) => updateProcess(i, { name: e.target.value })} /></div>
                  <div className="space-y-1"><Label>Description</Label><Input value={p.description} onChange={(e) => updateProcess(i, { description: e.target.value })} /></div>
                </div>
              ))}
              <Button type="button" variant="secondary" onClick={addProcess}>Add process</Button>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Assign employees to brand processes. An employee can be assigned to multiple processes.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-zinc-200 text-left dark:border-zinc-800"><th className="py-2 pr-3">Employee</th>{processes.map((p, i) => <th key={i} className="py-2 pr-3">{p.name || `Process ${i+1}`}</th>)}</tr></thead>
                  <tbody>
                    {employees.map((e) => (
                      <tr key={e.id} className="border-b border-zinc-100 dark:border-zinc-900">
                        <td className="py-2 pr-3">{e.firstName} {e.lastName}</td>
                        {processes.map((_, i) => (
                          <td key={i} className="py-2 pr-3">
                            <input type="checkbox" checked={(assignments[e.id] ?? []).includes(i)} onChange={() => toggleAssignment(e.id, i)} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              {processes.map((p, i) => {
                const r = rules[i] ?? { days: defaultDays(), minEmployees: 1 };
                return (
                  <div key={i} className="rounded-md border border-zinc-200 p-4 dark:border-zinc-800 space-y-3">
                    <div className="font-medium">{p.name || `Process ${i+1}`}</div>
                    <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-7">
                      {r.days.map((d) => (
                        <label key={d.dayOfWeek} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={d.isWorkingDay} onChange={(e) => setRuleDay(i, d.dayOfWeek, e.target.checked)} />
                          {d.dayOfWeek.slice(0,3)}
                        </label>
                      ))}
                    </div>
                    <div className="max-w-xs space-y-1">
                      <Label>Minimum employees required</Label>
                      <Input type="number" min={1} value={r.minEmployees} onChange={(e) => setMinEmployees(i, Number(e.target.value || 1))} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3 text-sm">
              <div><span className="font-medium">Brand:</span> {brand.name} ({brand.slug})</div>
              <div><span className="font-medium">Processes:</span> {processes.map((p) => p.name).join(", ")}</div>
              <div><span className="font-medium">Assignments:</span> {Object.values(assignments).filter((a) => a.length > 0).length} employees assigned</div>
              <div className="space-y-2">
                {processes.map((p, i) => {
                  const r = rules[i];
                  const workingDays = r?.days.filter((d) => d.isWorkingDay).map((d) => d.dayOfWeek.slice(0,3)).join(", ");
                  return <div key={i} className="rounded border border-zinc-200 p-2 dark:border-zinc-800"><span className="font-medium">{p.name}:</span> {workingDays || "No working days"}; min {r?.minEmployees ?? 1}</div>;
                })}
              </div>
              {error && <p className="text-red-600">{error}</p>}
            </div>
          )}

          <div className="flex justify-between gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1 || pending}>Back</Button>
            {step < 5 ? (
              <Button type="button" onClick={() => { if (canNext) setStep((s) => s + 1); }} disabled={!canNext}>Next</Button>
            ) : (
              <Button type="button" onClick={submit} disabled={pending}>{pending ? "Creating..." : "Create brand"}</Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
