import { generateRoster } from "@/lib/scheduling/generator";
import type { SchedulerInput, SchedulerResult } from "@/lib/scheduling/types";
import {
  seedBrandAssignments,
  seedBrands,
  seedCoverageRequirements,
  seedEmployees,
  seedProcessAssignments,
  seedProcesses,
} from "../../../prisma/seed-data";

const weekdays = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] as const;
type Day = "SUNDAY" | "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY";

function rulesFor(processId: string, workingDays: Day[]): SchedulerInput["workingRules"] {
  const all: Day[] = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
  return all.map((dayOfWeek) => ({ processId, dayOfWeek, isWorkingDay: workingDays.includes(dayOfWeek) }));
}

export function buildDecember2026Input(extraUnavailability: { employeeId: string; date: string }[] = []): SchedulerInput {
  const workingRules: SchedulerInput["workingRules"] = [
    ...rulesFor("proc_nc_intake", ["MONDAY", "WEDNESDAY", "FRIDAY"]),
    ...rulesFor("proc_nc_billing", ["TUESDAY", "THURSDAY"]),
    ...rulesFor("proc_om_chat", [...weekdays, "SATURDAY"]),
    ...rulesFor("proc_om_returns", [...weekdays]),
    ...rulesFor("proc_om_escalations", [...weekdays]),
    ...rulesFor("proc_pf_moderation", ["TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]),
    ...rulesFor("proc_pf_coaching", ["TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]),
  ];

  const weeklyOffs: SchedulerInput["weeklyOffs"] = [
    ["emp_nc_1", "SATURDAY"], ["emp_nc_1", "SUNDAY"],
    ["emp_om_1", "SUNDAY"], ["emp_om_2", "SATURDAY"], ["emp_om_3", "SUNDAY"],
    ["emp_008", "SUNDAY"], ["emp_009", "SATURDAY"], ["emp_010", "SUNDAY"],
    ["emp_011", "SATURDAY"], ["emp_012", "SUNDAY"], ["emp_013", "SATURDAY"],
    ["emp_014", "SUNDAY"], ["emp_015", "SATURDAY"], ["emp_016", "SUNDAY"],
    ["emp_017", "SATURDAY"], ["emp_018", "SUNDAY"], ["emp_019", "SATURDAY"],
    ["emp_020", "SUNDAY"], ["emp_021", "MONDAY"], ["emp_022", "SATURDAY"],
    ["emp_023", "SUNDAY"], ["emp_024", "SATURDAY"], ["emp_025", "SUNDAY"],
    ["emp_026", "SATURDAY"], ["emp_027", "SUNDAY"], ["emp_028", "SATURDAY"],
    ["emp_029", "SUNDAY"], ["emp_030", "MONDAY"], ["emp_031", "SATURDAY"],
    ["emp_032", "SUNDAY"], ["emp_pf_1", "SUNDAY"], ["emp_pf_2", "MONDAY"], ["emp_pf_3", "SUNDAY"],
  ].map(([employeeId, dayOfWeek]) => ({ employeeId, dayOfWeek: dayOfWeek as Day, isActive: true }));

  return {
    month: 12,
    year: 2026,
    employees: seedEmployees.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, status: "ACTIVE" as const })),
    brands: seedBrands.map((b) => ({ id: b.id, name: b.name })),
    processes: seedProcesses.map((p) => ({ id: p.id, brandId: p.brandId, name: p.name, isActive: p.isActive })),
    workingRules,
    coverageRequirements: seedCoverageRequirements.map((c) => ({ ...c, isActive: true, dayOfWeek: null, date: null, maxEmployees: null })),
    brandAssignments: seedBrandAssignments.map(([employeeId, brandId]) => ({ employeeId, brandId, status: "ACTIVE" as const })),
    processAssignments: seedProcessAssignments.map(([employeeId, processId]) => ({ employeeId, processId, status: "ACTIVE" as const })),
    weeklyOffs,
    availability: [
      { employeeId: "emp_015", dayOfWeek: "MONDAY" as const, isAvailable: false },
      { employeeId: "emp_024", date: "2026-12-16", isAvailable: false },
      ...extraUnavailability.map((u) => ({ employeeId: u.employeeId, date: u.date, isAvailable: false })),
    ],
    publicHolidays: [
      { brandId: "brand_orbitmart", date: "2026-12-25", isActive: true },
      { brandId: "brand_novacare", date: "2026-12-25", isActive: true },
      { brandId: "brand_pulsefit", date: "2026-12-31", isActive: true },
    ],
    leaves: [
      { employeeId: "emp_om_2", status: "APPROVED" as const, startDate: "2026-12-14", endDate: "2026-12-15" },
    ],
    compOffs: [
      { employeeId: "emp_011", date: "2026-12-18", status: "AVAILABLE" as const },
      { employeeId: "emp_pf_2", date: "2026-12-24", status: "AVAILABLE" as const },
    ],
  };
}

export type ScenarioResult = {
  id: string;
  title: string;
  description: string;
  result: SchedulerResult;
  focusDate: string;
  focusProcessIds: string[];
};

export function runScenarioDemos(): { baseline: SchedulerResult; scenarios: ScenarioResult[] } {
  const baseline = generateRoster(buildDecember2026Input());

  const novaCare = generateRoster(buildDecember2026Input([{ employeeId: "emp_nc_1", date: "2026-12-10" }]));
  const orbitMart = generateRoster(buildDecember2026Input([{ employeeId: "emp_om_1", date: "2026-12-10" }]));

  return {
    baseline,
    scenarios: [
      {
        id: "novacare-single-resource",
        title: "NovaCare single-resource unavailable",
        description:
          "Avery Reed (emp_nc_1) is the only employee assigned to all NovaCare processes. NovaCare uses non-overlapping process calendars (Intake Mon/Wed/Fri, Billing Tue/Thu) so baseline is feasible with day-level no-double-booking. When Avery is unavailable on 2026-12-10 (Thu, Billing operating day), Billing becomes critically understaffed.",
        result: novaCare,
        focusDate: "2026-12-10",
        focusProcessIds: ["proc_nc_intake", "proc_nc_billing"],
      },
      {
        id: "orbitmart-multi-employee",
        title: "OrbitMart multi-employee remains covered",
        description:
          "Jordan Lee (emp_om_1) is unavailable on 2026-12-10 for OrbitMart Live Chat. Other assigned/eligible OrbitMart employees can still satisfy minimum coverage, so Live Chat remains covered.",
        result: orbitMart,
        focusDate: "2026-12-10",
        focusProcessIds: ["proc_om_chat"],
      },
    ],
  };
}
