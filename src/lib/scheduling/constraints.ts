import { dayOfWeekFromDateKey, isWithin } from "./date-utils";
import type {
  BrandAssignment,
  CompOff,
  CoverageRequirement,
  EmployeeAvailability,
  LeaveRequest,
  ProcessAssignment,
  PublicHoliday,
  SchedulingProcess,
  WeeklyOff,
  WorkingRule,
} from "./types";

export function isProcessOperatingOnDate(
  process: SchedulingProcess,
  dateKey: string,
  workingRules: WorkingRule[],
  holidays: PublicHoliday[],
): { operating: boolean; reason?: string } {
  if (!process.isActive) return { operating: false, reason: "Process is inactive" };

  const day = dayOfWeekFromDateKey(dateKey);
  const rules = workingRules.filter(
    (r) =>
      r.processId === process.id &&
      r.dayOfWeek === day &&
      isWithin(dateKey, r.effectiveFrom, r.effectiveTo),
  );
  // If rules exist, require at least one working rule; if none exist, default to non-operating for safety
  const hasWorkingRule = rules.some((r) => r.isWorkingDay);
  if (!hasWorkingRule) {
    return { operating: false, reason: `Process is not operating on ${day}` };
  }

  const holiday = holidays.find(
    (h) =>
      h.isActive &&
      h.date === dateKey &&
      (h.processId === process.id || (h.brandId === process.brandId && !h.processId) || (!h.brandId && !h.processId)),
  );
  if (holiday) {
    return { operating: false, reason: `Public holiday on ${dateKey}` };
  }

  return { operating: true };
}

export function isEmployeeAssignedToProcess(
  employeeId: string,
  process: SchedulingProcess,
  dateKey: string,
  brandAssignments: BrandAssignment[],
  processAssignments: ProcessAssignment[],
): boolean {
  const brandOk = brandAssignments.some(
    (a) =>
      a.employeeId === employeeId &&
      a.brandId === process.brandId &&
      a.status === "ACTIVE" &&
      isWithin(dateKey, a.startDate, a.endDate),
  );
  const processOk = processAssignments.some(
    (a) =>
      a.employeeId === employeeId &&
      a.processId === process.id &&
      a.status === "ACTIVE" &&
      isWithin(dateKey, a.startDate, a.endDate),
  );
  return brandOk && processOk;
}

export function getEmployeeUnavailabilityReasons(
  employeeId: string,
  dateKey: string,
  weeklyOffs: WeeklyOff[],
  availability: EmployeeAvailability[],
  leaves: LeaveRequest[],
  compOffs: CompOff[],
): string[] {
  const reasons: string[] = [];
  const day = dayOfWeekFromDateKey(dateKey);

  const weeklyOff = weeklyOffs.find(
    (w) =>
      w.employeeId === employeeId &&
      w.isActive &&
      w.dayOfWeek === day &&
      isWithin(dateKey, w.effectiveFrom, w.effectiveTo),
  );
  if (weeklyOff) reasons.push(`Weekly off (${day})`);

  const leave = leaves.find(
    (l) =>
      l.employeeId === employeeId &&
      l.status === "APPROVED" &&
      isWithin(dateKey, l.startDate, l.endDate),
  );
  if (leave) reasons.push("Approved leave");

  const compOff = compOffs.find(
    (c) => c.employeeId === employeeId && c.date === dateKey && (c.status === "AVAILABLE" || c.status === "USED"),
  );
  if (compOff) reasons.push("Approved comp-off");

  // Specific date availability overrides/general records
  const dateAvailability = availability.filter((a) => a.employeeId === employeeId && a.date === dateKey);
  const dayAvailability = availability.filter((a) => a.employeeId === employeeId && !a.date && a.dayOfWeek === day);

  if (dateAvailability.some((a) => !a.isAvailable)) {
    reasons.push("Marked unavailable for date");
  } else if (dateAvailability.length === 0 && dayAvailability.some((a) => !a.isAvailable)) {
    reasons.push(`Marked unavailable for ${day}`);
  }

  return reasons;
}

export function getCoverageRequirementForDate(
  processId: string,
  dateKey: string,
  coverageRequirements: CoverageRequirement[],
): CoverageRequirement | undefined {
  const day = dayOfWeekFromDateKey(dateKey);
  // Date-specific requirement takes precedence over day-of-week/generic
  const specific = coverageRequirements.find(
    (c) => c.isActive && c.processId === processId && c.date === dateKey,
  );
  if (specific) return specific;
  const dayRule = coverageRequirements.find(
    (c) => c.isActive && c.processId === processId && !c.date && c.dayOfWeek === day,
  );
  if (dayRule) return dayRule;
  return coverageRequirements.find(
    (c) => c.isActive && c.processId === processId && !c.date && !c.dayOfWeek,
  );
}
