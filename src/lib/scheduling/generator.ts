import { getMonthDateKeys } from "./date-utils";
import {
  getCoverageRequirementForDate,
  getEmployeeUnavailabilityReasons,
  isEmployeeAssignedToProcess,
  isProcessOperatingOnDate,
} from "./constraints";
import type {
  EligibleCandidatesResult,
  GeneratedAssignment,
  RosterAssignmentInput,
  SchedulerInput,
  SchedulerResult,
  SchedulingConflict,
} from "./types";

type LoadMap = Map<string, number>; // employeeId -> assignments in month

function incLoad(load: LoadMap, employeeId: string) {
  load.set(employeeId, (load.get(employeeId) ?? 0) + 1);
}

function preferenceScore(
  employeeId: string,
  processId: string,
  brandId: string,
  preferences: SchedulerInput["preferences"] = [],
): number {
  let score = 0;
  for (const p of preferences) {
    if (p.employeeId !== employeeId) continue;
    if (p.processId && p.processId === processId) score += p.weight ?? 1;
    if (p.brandId && p.brandId === brandId) score += (p.weight ?? 1) * 0.5;
  }
  return score;
}

function buildConflict(params: {
  date: string;
  brandId: string;
  processId: string;
  reason: string;
  requiredCount?: number | null;
  availableCount?: number | null;
  suggestions?: string[];
  employeeId?: string | null;
}): SchedulingConflict {
  return {
    date: params.date,
    brandId: params.brandId,
    processId: params.processId,
    employeeId: params.employeeId ?? null,
    severity: "CRITICAL",
    status: "UNRESOLVED",
    reason: params.reason,
    requiredCount: params.requiredCount ?? null,
    availableCount: params.availableCount ?? null,
    suggestions: params.suggestions ?? [],
  };
}

function eligibleEmployeesForProcessDate(input: SchedulerInput, processId: string, dateKey: string) {
  const process = input.processes.find((p) => p.id === processId);
  if (!process) return { process: null, eligible: [] as string[], reasonsByEmployee: new Map<string, string[]>() };

  const reasonsByEmployee = new Map<string, string[]>();
  const eligible: string[] = [];

  for (const employee of input.employees) {
    const reasons: string[] = [];
    if (employee.status !== "ACTIVE") reasons.push("Employee is inactive");
    if (!isEmployeeAssignedToProcess(employee.id, process, dateKey, input.brandAssignments, input.processAssignments)) {
      reasons.push("Employee not assigned to brand/process");
    }
    reasons.push(
      ...getEmployeeUnavailabilityReasons(
        employee.id,
        dateKey,
        input.weeklyOffs,
        input.availability,
        input.leaves,
        input.compOffs,
      ),
    );
    if (reasons.length === 0) eligible.push(employee.id);
    else reasonsByEmployee.set(employee.id, reasons);
  }

  return { process, eligible, reasonsByEmployee };
}

export function generateRoster(input: SchedulerInput): SchedulerResult {
  const dateKeys = getMonthDateKeys(input.month, input.year);
  const assignments: GeneratedAssignment[] = [];
  const conflicts: SchedulingConflict[] = [];
  const load: LoadMap = new Map();
  const assignedByDateEmployee = new Set<string>(); // `${date}|${employeeId}`

  // Sort processes deterministically
  const processes = [...input.processes]
    .filter((p) => p.isActive)
    .sort((a, b) => a.brandId.localeCompare(b.brandId) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  for (const dateKey of dateKeys) {
    for (const process of processes) {
      const op = isProcessOperatingOnDate(process, dateKey, input.workingRules, input.publicHolidays);
      if (!op.operating) continue;

      const coverage = getCoverageRequirementForDate(process.id, dateKey, input.coverageRequirements);
      const minRequired = coverage?.minEmployees ?? 0;
      const maxAllowed = coverage?.maxEmployees ?? minRequired;
      if (minRequired <= 0) continue;

      const { eligible, reasonsByEmployee } = eligibleEmployeesForProcessDate(input, process.id, dateKey);
      const available = eligible.filter((id) => !assignedByDateEmployee.has(`${dateKey}|${id}`));

      const sorted = [...available].sort((a, b) => {
        const loadDiff = (load.get(a) ?? 0) - (load.get(b) ?? 0);
        if (loadDiff !== 0) return loadDiff;
        const prefDiff =
          preferenceScore(b, process.id, process.brandId, input.preferences) -
          preferenceScore(a, process.id, process.brandId, input.preferences);
        if (prefDiff !== 0) return prefDiff;
        return a.localeCompare(b);
      });

      const selected = sorted.slice(0, Math.max(minRequired, Math.min(maxAllowed, sorted.length)));
      for (const employeeId of selected) {
        assignments.push({
          employeeId,
          brandId: process.brandId,
          processId: process.id,
          date: dateKey,
          source: "GENERATED",
        });
        incLoad(load, employeeId);
        assignedByDateEmployee.add(`${dateKey}|${employeeId}`);
      }

      if (selected.length < minRequired) {
        const brand = input.brands.find((b) => b.id === process.brandId);
        const nameById = new Map(input.employees.map((e) => [e.id, e.name]));
        const reason = `Insufficient staffing for ${brand?.name ?? process.brandId} / ${process.name} on ${dateKey}: required ${minRequired}, available ${available.length}.`;
        const suggestions: string[] = [];

        // Recommend only employees who fully satisfy all constraints (eligible and not double-booked).
        const remainingAvailable = available.filter((id) => !selected.includes(id));
        if (remainingAvailable.length > 0) {
          suggestions.push(
            `Eligible backup candidates: ${remainingAvailable
              .map((id) => nameById.get(id) ?? id)
              .join(", ")}`,
          );
        }

        // Explain why no replacement is available.
        if (remainingAvailable.length === 0) {
          const excludedSummaries = Array.from(reasonsByEmployee.entries())
            .slice(0, 5)
            .map(([id, rs]) => `${nameById.get(id) ?? id}: ${rs.join("; ")}`);
          if (excludedSummaries.length > 0) {
            suggestions.push(`No fully eligible replacement available. Excluded: ${excludedSummaries.join(" | ")}`);
          } else {
            suggestions.push("No fully eligible replacement available for this process/date.");
          }

          const doubleBooked = eligible.filter((id) => assignedByDateEmployee.has(`${dateKey}|${id}`));
          if (doubleBooked.length > 0) {
            suggestions.push(
              `Potential if reassigned (currently assigned to another process same day; not currently eligible): ${doubleBooked
                .map((id) => nameById.get(id) ?? id)
                .join(", ")}`,
            );
          }
        }

        suggestions.push("Review coverage requirement or operating calendar for this date if business allows.");
        conflicts.push(
          buildConflict({
            date: dateKey,
            brandId: process.brandId,
            processId: process.id,
            reason,
            requiredCount: minRequired,
            availableCount: available.length,
            suggestions,
          }),
        );
      }
    }
  }

  const unresolved = conflicts.filter((c) => c.status === "UNRESOLVED");
  const status = unresolved.length > 0 ? "INVALID" : "GENERATED";

  return {
    status,
    assignments,
    conflicts,
    summary: {
      totalAssignments: assignments.length,
      totalConflicts: conflicts.length,
      unresolvedConflicts: unresolved.length,
    },
  };
}

export function revalidateRoster(input: SchedulerInput, assignments: RosterAssignmentInput[]): SchedulerResult {
  const conflicts: SchedulingConflict[] = [];
  const seenEmployeeDate = new Map<string, RosterAssignmentInput>(); // `${date}|${employeeId}` -> assignment

  // Validate each assignment against mandatory constraints
  for (const a of assignments) {
    const process = input.processes.find((p) => p.id === a.processId && p.brandId === a.brandId);
    if (!process) {
      conflicts.push(buildConflict({ date: a.date, brandId: a.brandId, processId: a.processId, employeeId: a.employeeId, reason: "Assignment references unknown process/brand", suggestions: ["Remove or correct the assignment"] }));
      continue;
    }

    const op = isProcessOperatingOnDate(process, a.date, input.workingRules, input.publicHolidays);
    if (!op.operating) {
      conflicts.push(buildConflict({ date: a.date, brandId: a.brandId, processId: a.processId, employeeId: a.employeeId, reason: `Process not operating: ${op.reason ?? "not operating"}`, suggestions: ["Move assignment to an operating day", "Update working rules/holidays if appropriate"] }));
    }

    if (!isEmployeeAssignedToProcess(a.employeeId, process, a.date, input.brandAssignments, input.processAssignments)) {
      conflicts.push(buildConflict({ date: a.date, brandId: a.brandId, processId: a.processId, employeeId: a.employeeId, reason: "Employee is not assigned to brand/process", suggestions: ["Assign employee to brand/process", "Choose another eligible employee"] }));
    }

    const unavailability = getEmployeeUnavailabilityReasons(a.employeeId, a.date, input.weeklyOffs, input.availability, input.leaves, input.compOffs);
    if (unavailability.length > 0) {
      conflicts.push(buildConflict({ date: a.date, brandId: a.brandId, processId: a.processId, employeeId: a.employeeId, reason: `Employee unavailable: ${unavailability.join(", ")}`, suggestions: ["Reassign to another eligible employee", "Change leave/comp-off/availability if appropriate"] }));
    }

    const employee = input.employees.find((e) => e.id === a.employeeId);
    if (!employee || employee.status !== "ACTIVE") {
      conflicts.push(buildConflict({ date: a.date, brandId: a.brandId, processId: a.processId, employeeId: a.employeeId, reason: "Employee is inactive or unknown", suggestions: ["Assign an active employee"] }));
    }

    const key = `${a.date}|${a.employeeId}`;
    const existing = seenEmployeeDate.get(key);
    if (existing) {
      conflicts.push(buildConflict({ date: a.date, brandId: a.brandId, processId: a.processId, employeeId: a.employeeId, reason: `Employee double-booked on ${a.date} across processes (${existing.processId} and ${a.processId})`, suggestions: ["Remove one of the conflicting assignments", "Assign a different employee to one process"] }));
    } else {
      seenEmployeeDate.set(key, a);
    }
  }

  // Coverage validation per process/date in roster month
  const dateKeys = getMonthDateKeys(input.month, input.year);
  const activeProcesses = input.processes.filter((p) => p.isActive);
  for (const dateKey of dateKeys) {
    for (const process of activeProcesses) {
      const op = isProcessOperatingOnDate(process, dateKey, input.workingRules, input.publicHolidays);
      if (!op.operating) continue;
      const coverage = getCoverageRequirementForDate(process.id, dateKey, input.coverageRequirements);
      const minRequired = coverage?.minEmployees ?? 0;
      if (minRequired <= 0) continue;

      const assignedCount = assignments.filter((a) => a.date === dateKey && a.processId === process.id && a.brandId === process.brandId).length;
      if (assignedCount < minRequired) {
        const { eligible } = eligibleEmployeesForProcessDate(input, process.id, dateKey);
        const brand = input.brands.find((b) => b.id === process.brandId);
        conflicts.push(
          buildConflict({
            date: dateKey,
            brandId: process.brandId,
            processId: process.id,
            reason: `Insufficient staffing for ${brand?.name ?? process.brandId} / ${process.name} on ${dateKey}: required ${minRequired}, assigned ${assignedCount}, eligible available ${eligible.length}.`,
            requiredCount: minRequired,
            availableCount: eligible.length,
            suggestions: [
              "Assign another qualified employee to this brand/process",
              "Adjust leave/comp-off/availability for an eligible employee",
              "Review coverage requirement or operating calendar for this date",
            ],
          }),
        );
      }
    }
  }

  const unresolved = conflicts.filter((c) => c.status === "UNRESOLVED");
  return {
    status: unresolved.length > 0 ? "INVALID" : "GENERATED",
    assignments: assignments.map((a) => ({ ...a, source: a.source ?? "MANUAL" })),
    conflicts,
    summary: {
      totalAssignments: assignments.length,
      totalConflicts: conflicts.length,
      unresolvedConflicts: unresolved.length,
    },
  };
}
export function getEligibleCandidates(input: SchedulerInput, date: string, processId: string): EligibleCandidatesResult {
  const process = input.processes.find((p) => p.id === processId);
  if (!process) return { eligible: [], excluded: [] };

  const monthPrefix = `${input.year}-${String(input.month).padStart(2, "0")}-`;
  const load = new Map<string, number>();
  for (const a of input.existingAssignments ?? []) {
    if (a.date.startsWith(monthPrefix)) load.set(a.employeeId, (load.get(a.employeeId) ?? 0) + 1);
  }

  const assignedThatDay = new Map<string, string[]>();
  for (const a of input.existingAssignments ?? []) {
    if (a.date !== date) continue;
    const arr = assignedThatDay.get(a.employeeId) ?? [];
    const pName = input.processes.find((p) => p.id === a.processId)?.name ?? a.processId;
    arr.push(pName);
    assignedThatDay.set(a.employeeId, arr);
  }

  const eligible: EligibleCandidatesResult["eligible"] = [];
  const excluded: EligibleCandidatesResult["excluded"] = [];

  for (const employee of input.employees) {
    const reasons: string[] = [];
    if (employee.status !== "ACTIVE") reasons.push("Inactive");
    if (!isEmployeeAssignedToProcess(employee.id, process, date, input.brandAssignments, input.processAssignments)) {
      reasons.push("Not assigned to this process");
    }
    const unavailability = getEmployeeUnavailabilityReasons(employee.id, date, input.weeklyOffs, input.availability, input.leaves, input.compOffs);
    for (const r of unavailability) {
      if (r.startsWith("Weekly off")) reasons.push("Weekly off");
      else if (r === "Approved leave") reasons.push("On approved leave");
      else if (r === "Approved comp-off") reasons.push("Comp-off");
      else reasons.push("Unavailable");
    }
    const dayAssignments = assignedThatDay.get(employee.id);
    if (dayAssignments && dayAssignments.length > 0) {
      reasons.push(`Already assigned to ${dayAssignments.join(", ")} that day`);
    }

    const uniqReasons = Array.from(new Set(reasons));
    if (uniqReasons.length === 0) {
      eligible.push({
        employeeId: employee.id,
        monthlyLoad: load.get(employee.id) ?? 0,
        preferenceScore: preferenceScore(employee.id, process.id, process.brandId, input.preferences),
      });
    } else {
      excluded.push({ employeeId: employee.id, reasons: uniqReasons });
    }
  }

  eligible.sort((a, b) => {
    const loadDiff = a.monthlyLoad - b.monthlyLoad;
    if (loadDiff !== 0) return loadDiff;
    const prefDiff = b.preferenceScore - a.preferenceScore;
    if (prefDiff !== 0) return prefDiff;
    return a.employeeId.localeCompare(b.employeeId);
  });

  return { eligible, excluded };
}
