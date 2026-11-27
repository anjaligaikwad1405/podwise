export type DayOfWeek =
  | "SUNDAY"
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY";

export type RosterStatus = "DRAFT" | "GENERATED" | "NEEDS_REVIEW" | "PUBLISHED" | "INVALID";
export type ConflictSeverity = "CRITICAL" | "WARNING";
export type ConflictStatus = "UNRESOLVED" | "RESOLVED" | "ACKNOWLEDGED";
export type AssignmentSource = "GENERATED" | "MANUAL";
export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type CompOffStatus = "AVAILABLE" | "USED" | "EXPIRED" | "CANCELLED";

export interface SchedulingEmployee {
  id: string;
  name: string;
  status: "ACTIVE" | "INACTIVE";
}

export interface SchedulingBrand {
  id: string;
  name: string;
}

export interface SchedulingProcess {
  id: string;
  brandId: string;
  name: string;
  isActive: boolean;
}

export interface WorkingRule {
  processId: string;
  dayOfWeek: DayOfWeek;
  isWorkingDay: boolean;
  effectiveFrom?: string | null; // YYYY-MM-DD
  effectiveTo?: string | null; // YYYY-MM-DD
}

export interface CoverageRequirement {
  brandId: string;
  processId: string;
  dayOfWeek?: DayOfWeek | null;
  date?: string | null; // YYYY-MM-DD
  minEmployees: number;
  maxEmployees?: number | null;
  isActive: boolean;
}

export interface ProcessAssignment {
  employeeId: string;
  processId: string;
  status: "ACTIVE" | "INACTIVE";
  startDate?: string | null;
  endDate?: string | null;
}

export interface BrandAssignment {
  employeeId: string;
  brandId: string;
  status: "ACTIVE" | "INACTIVE";
  startDate?: string | null;
  endDate?: string | null;
}

export interface WeeklyOff {
  employeeId: string;
  dayOfWeek: DayOfWeek;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  isActive: boolean;
}

export interface EmployeeAvailability {
  employeeId: string;
  dayOfWeek?: DayOfWeek | null;
  date?: string | null; // YYYY-MM-DD
  isAvailable: boolean;
}

export interface PublicHoliday {
  brandId?: string | null;
  processId?: string | null;
  date: string; // YYYY-MM-DD
  isActive: boolean;
}

export interface LeaveRequest {
  employeeId: string;
  status: LeaveStatus;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export interface CompOff {
  employeeId: string;
  date: string; // YYYY-MM-DD
  status: CompOffStatus;
}

export interface EmployeePreference {
  employeeId: string;
  processId?: string;
  brandId?: string;
  weight?: number; // higher = stronger preference
}

export interface RosterAssignmentInput {
  employeeId: string;
  brandId: string;
  processId: string;
  date: string; // YYYY-MM-DD
  source?: AssignmentSource;
  podId?: string | null;
}

export interface SchedulerInput {
  month: number; // 1-12
  year: number;
  employees: SchedulingEmployee[];
  brands: SchedulingBrand[];
  processes: SchedulingProcess[];
  workingRules: WorkingRule[];
  coverageRequirements: CoverageRequirement[];
  brandAssignments: BrandAssignment[];
  processAssignments: ProcessAssignment[];
  weeklyOffs: WeeklyOff[];
  availability: EmployeeAvailability[];
  publicHolidays: PublicHoliday[];
  leaves: LeaveRequest[];
  compOffs: CompOff[];
  preferences?: EmployeePreference[];
  existingAssignments?: RosterAssignmentInput[]; // for revalidation/manual-preserve scenarios
}

export interface SchedulingConflict {
  date: string;
  brandId: string;
  processId: string;
  employeeId?: string | null;
  severity: ConflictSeverity;
  status: ConflictStatus;
  reason: string;
  requiredCount?: number | null;
  availableCount?: number | null;
  suggestions: string[];
}

export interface GeneratedAssignment {
  employeeId: string;
  brandId: string;
  processId: string;
  date: string;
  source: AssignmentSource;
  podId?: string | null;
}

export interface SchedulerResult {
  status: RosterStatus;
  assignments: GeneratedAssignment[];
  conflicts: SchedulingConflict[];
  summary: {
    totalAssignments: number;
    totalConflicts: number;
    unresolvedConflicts: number;
  };
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

export interface EligibleCandidate {
  employeeId: string;
  monthlyLoad: number;
  preferenceScore: number;
}

export interface ExcludedCandidate {
  employeeId: string;
  reasons: string[];
}

export interface EligibleCandidatesResult {
  eligible: EligibleCandidate[];
  excluded: ExcludedCandidate[];
}
