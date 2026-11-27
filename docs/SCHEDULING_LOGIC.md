# Scheduling Logic

## Status

Implemented as a pure deterministic domain engine in `src/lib/scheduling/`, wired to DB/actions/UI. What-if scenarios reuse the same engine on in-memory cloned inputs.

## Implementation

- `src/lib/scheduling/types.ts` — domain input/output types
- `src/lib/scheduling/date-utils.ts` — UTC date keys, month iteration, day-of-week mapping
- `src/lib/scheduling/constraints.ts` — mandatory constraint checks
- `src/lib/scheduling/generator.ts` — `generateRoster()`, `revalidateRoster()`, `getEligibleCandidates()`
- `src/lib/actions/rosters.ts` — DB input loading, persistence, audit logging, manual edit/revalidation
- `src/lib/scenarios/whatif.ts` — pure scenario clone/mutation/delta
- `src/lib/actions/scenarios.ts` — DB-backed scenario actions, optional DRAFT persist

## Deterministic Generation

`generateRoster(input)`:

1. Builds month date keys (UTC, day-level granularity).
2. Iterates dates and active processes in deterministic order (`brandId`, `name`, `id`).
3. Skips non-operating days (working rule/holiday checks).
4. Reads coverage requirement for process/date (date-specific > day-of-week > generic; default min 0).
5. Finds eligible employees by mandatory constraints.
6. Excludes employees already assigned that same day (no double-booking).
7. Sorts candidates deterministically: **monthly load asc**, **preference score desc**, **employeeId asc**.
8. Assigns up to required count.
9. If assigned < required, emits a `CRITICAL/UNRESOLVED` conflict with reason, required/available counts, and suggestions.
10. Returns `status: INVALID` when unresolved conflicts exist, otherwise `GENERATED`.

## Mandatory Constraints (enforced)

- **Process operating calendar**: `WorkingRule.isWorkingDay` for day-of-week; effective date range respected.
- **Public holidays**: active holiday on date blocks process operation (process-scoped, brand-scoped, or global).
- **Brand/process assignment**: employee must have ACTIVE brand assignment and ACTIVE process assignment valid for date.
- **Employee active status**: inactive/unknown employees are ineligible.
- **Weekly off**: active weekly off on day blocks employee.
- **Approved leave**: `LeaveRequest.status === APPROVED` blocks employee for date range.
- **Comp-off**: `CompOff.status === AVAILABLE || USED` blocks employee on date.
- **Availability**: explicit date unavailability overrides; otherwise day-of-week unavailability applies.
- **No double-booking**: one employee cannot be assigned to more than one process on the same date (day-level granularity).
- **Coverage minimum**: if assigned < `minEmployees`, roster is invalid with conflict.

## Soft Preferences (applied after mandatory constraints)

- `EmployeeProcessAssignment.preferenceWeight` contributes to candidate ranking.
- Monthly load balancing is used before preference score to distribute work.
- Preferences never override mandatory constraints.

## Manual Edit / Override

- `getEligibleCandidates()` returns eligible and ineligible employees with reasons/scores for a process/date.
- UI uses it for candidate selection.
- Manual add can override ineligibility only with explicit override flag/reason.
- Overrides are recorded in `RosterAssignment.notes` as `MANAGER_OVERRIDE...` and audited as `OVERRIDE`.
- Any manual add/remove triggers `revalidateRoster()` and persists resulting conflicts/status.

## Conflict Detection

Conflicts include:

- `date`
- `brandId`, `processId`
- optional `employeeId`
- `severity`, `status`
- human-readable `reason`
- `requiredCount`, `availableCount` where applicable
- `suggestions[]`

`revalidateRoster(input, assignments)` rechecks all assignments for mandatory constraints, double-booking, and coverage gaps. It returns `INVALID` if unresolved conflicts exist.

## What-if Scenarios

- DB-backed actions load live scheduler input for selected month/year.
- `runWhatIf()` clones input in memory, applies mutation (extra unavailability, inactive employees), runs `generateRoster`, and computes delta.
- Live DB data is not mutated during simulation.
- `persistScenarioAsDraftRoster()` explicitly creates a new DRAFT roster from scenario result and logs `SCENARIO_PERSIST`.

## Required Scenarios (covered)

### Single-resource brand becomes unavailable

NovaCare: Avery Reed unavailable on 2026-12-10 causes understaffing conflict(s) and invalid/needs-review scenario outcome. Covered by engine/seed/scenario tests and scenario UI.

### Multi-employee brand

OrbitMart: one employee unavailable on 2026-12-10 remains covered by other eligible employees; no unresolved OrbitMart focus conflict. Covered by tests and scenario UI.

## Known Limitations / Follow-ups

- Day-level granularity only (no shifts). Same-day cross-process assignment is treated as double-booking.
- Generator currently staffs processes with `minEmployees > 0`; processes without coverage requirements are not auto-staffed.
- Assignment/conflict persistence uses replace-all strategy in transaction; diff-based persistence would scale better.
- Suggestions are heuristic strings, not automated actions.
- Audit log writes are best-effort and should not block core operations; consider stricter audit guarantees for production RBAC environments.