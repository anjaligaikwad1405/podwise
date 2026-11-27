import { generateRoster } from "@/lib/scheduling/generator";
import type { SchedulerInput, SchedulerResult } from "@/lib/scheduling/types";

export type ScenarioMutation = {
  extraUnavailability?: { employeeId: string; date: string }[];
  inactiveEmployeeIds?: string[];
};

export type ScenarioDelta = {
  baseline: { status: SchedulerResult["status"]; assignments: number; unresolvedConflicts: number };
  scenario: { status: SchedulerResult["status"]; assignments: number; unresolvedConflicts: number };
  addedAssignments: { date: string; employeeId: string; employeeName: string; processName: string; brandName: string }[];
  removedAssignments: { date: string; employeeId: string; employeeName: string; processName: string; brandName: string }[];
  addedConflicts: { date: string; brandName: string; processName: string; reason: string; severity: string }[];
  removedConflicts: { date: string; brandName: string; processName: string; reason: string; severity: string }[];
};

export type ScenarioRunResult = {
  baseline: SchedulerResult;
  scenario: SchedulerResult;
  delta: ScenarioDelta;
};

export function cloneInput(input: SchedulerInput): SchedulerInput {
  return JSON.parse(JSON.stringify(input)) as SchedulerInput;
}

export function applyMutations(input: SchedulerInput, mutation: ScenarioMutation): SchedulerInput {
  const next = cloneInput(input);
  for (const u of mutation.extraUnavailability ?? []) {
    if (!u.employeeId || !u.date) continue;
    next.availability.push({ employeeId: u.employeeId, date: u.date, isAvailable: false });
  }
  const inactive = new Set(mutation.inactiveEmployeeIds ?? []);
  if (inactive.size > 0) {
    next.employees = next.employees.map((e) => (inactive.has(e.id) ? { ...e, status: "INACTIVE" as const } : e));
  }
  return next;
}

function nameMaps(input: SchedulerInput) {
  const emp = new Map(input.employees.map((e) => [e.id, e.name]));
  const proc = new Map(input.processes.map((p) => [p.id, p.name]));
  const brand = new Map(input.brands.map((b) => [b.id, b.name]));
  const procBrand = new Map(input.processes.map((p) => [p.id, brand.get(p.brandId) ?? p.brandId]));
  return { emp, proc, procBrand };
}

export function diffResults(baseline: SchedulerResult, scenario: SchedulerResult, input: SchedulerInput): ScenarioDelta {
  const { emp, proc, procBrand } = nameMaps(input);
  const aKey = (a: { employeeId: string; processId: string; date: string }) => `${a.employeeId}|${a.processId}|${a.date}`;
  const bMap = new Map(baseline.assignments.map((a) => [aKey(a), a]));
  const sMap = new Map(scenario.assignments.map((a) => [aKey(a), a]));

  const addedAssignments = Array.from(sMap.entries()).filter(([k]) => !bMap.has(k)).map(([, a]) => ({
    date: a.date, employeeId: a.employeeId, employeeName: emp.get(a.employeeId) ?? a.employeeId,
    processName: proc.get(a.processId) ?? a.processId, brandName: procBrand.get(a.processId) ?? a.brandId,
  })).sort((x, y) => x.date.localeCompare(y.date) || x.employeeName.localeCompare(y.employeeName));

  const removedAssignments = Array.from(bMap.entries()).filter(([k]) => !sMap.has(k)).map(([, a]) => ({
    date: a.date, employeeId: a.employeeId, employeeName: emp.get(a.employeeId) ?? a.employeeId,
    processName: proc.get(a.processId) ?? a.processId, brandName: procBrand.get(a.processId) ?? a.brandId,
  })).sort((x, y) => x.date.localeCompare(y.date) || x.employeeName.localeCompare(y.employeeName));

  const cKey = (c: { processId: string; date: string; reason: string }) => `${c.processId}|${c.date}|${c.reason}`;
  const bc = new Map(baseline.conflicts.map((c) => [cKey(c), c]));
  const sc = new Map(scenario.conflicts.map((c) => [cKey(c), c]));
  const addedConflicts = Array.from(sc.entries()).filter(([k]) => !bc.has(k)).map(([, c]) => ({
    date: c.date, brandName: procBrand.get(c.processId) ?? c.brandId, processName: proc.get(c.processId) ?? c.processId, reason: c.reason, severity: c.severity,
  })).sort((x, y) => x.date.localeCompare(y.date));
  const removedConflicts = Array.from(bc.entries()).filter(([k]) => !sc.has(k)).map(([, c]) => ({
    date: c.date, brandName: procBrand.get(c.processId) ?? c.brandId, processName: proc.get(c.processId) ?? c.processId, reason: c.reason, severity: c.severity,
  })).sort((x, y) => x.date.localeCompare(y.date));

  return {
    baseline: { status: baseline.status, assignments: baseline.summary.totalAssignments, unresolvedConflicts: baseline.summary.unresolvedConflicts },
    scenario: { status: scenario.status, assignments: scenario.summary.totalAssignments, unresolvedConflicts: scenario.summary.unresolvedConflicts },
    addedAssignments, removedAssignments, addedConflicts, removedConflicts,
  };
}

export function runWhatIf(input: SchedulerInput, mutation: ScenarioMutation): ScenarioRunResult {
  const baseline = generateRoster(cloneInput(input));
  const scenario = generateRoster(applyMutations(input, mutation));
  return { baseline, scenario, delta: diffResults(baseline, scenario, input) };
}
