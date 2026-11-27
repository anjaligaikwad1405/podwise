import { dayOfWeekFromDateKey, getMonthDateKeys } from "@/lib/scheduling/date-utils";

export type BrandHealthLevel = "HEALTHY" | "AT_RISK" | "CRITICAL";

export type BrandHealthInput = {
  id: string;
  isActive: boolean;
  processes: Array<{
    id: string;
    name: string;
    isActive: boolean;
    workingRules: Array<{ dayOfWeek: string; isWorkingDay: boolean }>;
    coverageRequirements: Array<{ dayOfWeek: string | null; date: string | null; minEmployees: number; isActive: boolean }>;
    activeEligibleEmployeeIds: string[];
  }>;
  unresolvedConflicts: Array<{ severity: "CRITICAL" | "WARNING"; reason: string; processId: string | null; date: string }>;
  /** Reference month for structural operating-day coverage checks. */
  referenceMonth: number;
  referenceYear: number;
};

export type BrandHealthResult = {
  level: BrandHealthLevel;
  reasons: string[];
  metrics: {
    activeProcesses: number;
    totalProcesses: number;
    activeEligibleEmployees: number;
    singleResourceProcesses: string[];
    zeroCoverageProcesses: string[];
    unresolvedCriticalConflicts: number;
    unresolvedWarningConflicts: number;
    uncoveredOperatingDays: number;
  };
};

function coverageForDay(process: BrandHealthInput["processes"][number], dateKey: string): number {
  const day = dayOfWeekFromDateKey(dateKey);
  const specific = process.coverageRequirements.find((c) => c.isActive && c.date === dateKey);
  if (specific) return specific.minEmployees;
  const dayRule = process.coverageRequirements.find((c) => c.isActive && !c.date && c.dayOfWeek === day);
  if (dayRule) return dayRule.minEmployees;
  const generic = process.coverageRequirements.find((c) => c.isActive && !c.date && !c.dayOfWeek);
  return generic?.minEmployees ?? 0;
}

export function computeBrandHealth(input: BrandHealthInput): BrandHealthResult {
  const reasons: string[] = [];
  const activeProcesses = input.processes.filter((p) => p.isActive);
  const allEligible = new Set<string>();
  const singleResourceProcesses: string[] = [];
  const zeroCoverageProcesses: string[] = [];
  let uncoveredOperatingDays = 0;

  const dateKeys = getMonthDateKeys(input.referenceMonth, input.referenceYear);

  for (const p of activeProcesses) {
    for (const id of p.activeEligibleEmployeeIds) allEligible.add(id);
    const eligibleCount = p.activeEligibleEmployeeIds.length;

    for (const dateKey of dateKeys) {
      const day = dayOfWeekFromDateKey(dateKey);
      const rule = p.workingRules.find((r) => r.dayOfWeek === day);
      const operating = rule ? rule.isWorkingDay : false; // safe default matches scheduler
      if (!operating) continue;
      const minRequired = coverageForDay(p, dateKey);
      if (minRequired <= 0) continue;
      if (eligibleCount < minRequired) {
        uncoveredOperatingDays++;
      }
    }

    const hasStaffingNeed = p.coverageRequirements.some((c) => c.isActive && c.minEmployees > 0) || p.workingRules.some((r) => r.isWorkingDay);
    if (hasStaffingNeed && eligibleCount === 0) zeroCoverageProcesses.push(p.name);
    else if (hasStaffingNeed && eligibleCount === 1) singleResourceProcesses.push(p.name);
  }

  const unresolvedCriticalConflicts = input.unresolvedConflicts.filter((c) => c.severity === "CRITICAL").length;
  const unresolvedWarningConflicts = input.unresolvedConflicts.filter((c) => c.severity === "WARNING").length;

  if (!input.isActive) {
    reasons.push("Brand is inactive; operational health is informational only.");
  }
  for (const name of zeroCoverageProcesses) {
    reasons.push(`${name}: no active eligible employees assigned for an operating process.`);
  }
  if (uncoveredOperatingDays > 0) {
    reasons.push(`${uncoveredOperatingDays} operating day/process requirement(s) in ${input.referenceMonth}/${input.referenceYear} exceed structurally eligible active employees.`);
  }
  if (unresolvedCriticalConflicts > 0) {
    reasons.push(`${unresolvedCriticalConflicts} unresolved critical roster conflict(s) recorded for this brand.`);
  }
  for (const name of singleResourceProcesses) {
    reasons.push(`${name}: single-resource dependency (only 1 active eligible employee).`);
  }
  if (unresolvedWarningConflicts > 0) {
    reasons.push(`${unresolvedWarningConflicts} unresolved warning roster conflict(s) recorded for this brand.`);
  }

  let level: BrandHealthLevel = "HEALTHY";
  if (zeroCoverageProcesses.length > 0 || unresolvedCriticalConflicts > 0 || uncoveredOperatingDays > 0) level = "CRITICAL";
  else if (singleResourceProcesses.length > 0 || unresolvedWarningConflicts > 0) level = "AT_RISK";

  if (reasons.length === 0) reasons.push("No structural staffing, dependency, or unresolved conflict signals detected for the reference period.");

  return {
    level,
    reasons,
    metrics: {
      activeProcesses: activeProcesses.length,
      totalProcesses: input.processes.length,
      activeEligibleEmployees: allEligible.size,
      singleResourceProcesses,
      zeroCoverageProcesses,
      unresolvedCriticalConflicts,
      unresolvedWarningConflicts,
      uncoveredOperatingDays,
    },
  };
}

export function brandHealthTone(level: BrandHealthLevel): "green" | "amber" | "red" {
  if (level === "HEALTHY") return "green";
  if (level === "AT_RISK") return "amber";
  return "red";
}

export function brandHealthLabel(level: BrandHealthLevel): string {
  if (level === "HEALTHY") return "Healthy";
  if (level === "AT_RISK") return "At Risk";
  return "Critical";
}