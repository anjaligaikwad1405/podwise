# Podwise Approach Note (DataStraw Assessment)

**Date:** 2026-11-27  
**Project:** Podwise — Smart Roster Management System  
**Stack:** Next.js 16.4.6, TypeScript, Prisma 6, PostgreSQL, Zod, Auth.js v5, Vitest, Playwright

## Problem understanding

Operations teams need to generate rosters across Brands, Processes, and Pods while respecting eligibility, availability, leave, operating calendars, and staffing requirements. The core assessment priorities are **reliable scheduling**, **accurate staffing coverage**, and **clear conflict detection**. Where staffing cannot be satisfied, the system must report the shortage honestly rather than fabricating a complete roster.

## Architecture

- **Next.js App Router** for UI and server-rendered data flows.
- **Prisma 6 + PostgreSQL** for relational data and migrations.
- **Server actions / route handlers** for mutations and exports, with Zod validation in key paths.
- **Deterministic scheduling engine** in `src/lib/scheduling/` — pure domain logic, no DB/LLM dependencies.
- **Auth.js v5 Credentials + JWT sessions** and server-side RBAC guards in `src/lib/access/*`.
- **Audit logging** for key roster/scenario/manual override actions.

## Database relationships

- **Brand** has many **Processes** and **Pods** (`Process.brandId`, `Pod.brandId`).
- **Employee** has assignments and availability constraints: `EmployeeBrandAssignment`, `EmployeeProcessAssignment`, `EmployeePod`, `WeeklyOff`, `EmployeeAvailability`, `LeaveRequest`, `CompOff`.
- **Process** has `WorkingRule` and `CoverageRequirement` records.
- **Roster** has `RosterAssignment` and `RosterConflict`; `AuditLog` records actor/action metadata.
- **Eligibility vs availability vs allocation:** process/brand assignments define eligibility; availability/leave/weekly off/comp-off constrain when eligible; roster assignments represent actual allocation.

## Scheduling engine

`generateRoster()` (`src/lib/scheduling/generator.ts`) is deterministic and day-level:

1. Expands selected month into date keys.
2. Iterates active processes in deterministic order.
3. Skips non-operating days (working rules/holidays).
4. Loads coverage requirement (date-specific > day-of-week > generic).
5. Filters eligible employees by mandatory constraints.
6. Excludes same-day double-booked employees.
7. Ranks candidates by monthly load ascending, preference score descending, employeeId ascending.
8. Assigns up to required count and emits CRITICAL/UNRESOLVED conflicts when understaffed.
9. Returns `INVALID` when unresolved conflicts exist, otherwise `GENERATED`.

`revalidateRoster()` rechecks manual/existing assignments against mandatory constraints, double-booking, and coverage.

## Constraint validation

Mandatory constraints enforced by the current engine:
- Active employee status.
- Active brand and process assignment valid for date.
- Process operating day / working rule / holiday.
- Weekly off.
- Approved leave.
- Comp-off (AVAILABLE/USED).
- Date/day availability.
- No same-day double-booking across processes.
- Coverage minimums.

Soft preference: `EmployeeProcessAssignment.preferenceWeight` influences ranking only after mandatory constraints.

## Single-resource handling

The engine does not special-case single-resource brands; it evaluates required coverage against eligible available candidates. If a single responsible employee is unavailable, affected process/date slots produce understaffing conflicts with required/available counts and suggestions, and the roster becomes INVALID when unresolved. NovaCare-style scenarios are covered by tests/scenario flows.

## Insufficient staffing behavior

When required staffing cannot be met, Podwise reports required count, available eligible count, reason, and suggestions. It does not fabricate assignments and does not mark unresolved understaffed rosters as fully covered.

## Conflict handling

Conflicts are explicit `RosterConflict` records with severity/status/reason/required/available/suggestions. Manual overrides require explicit manager confirmation and reason, are recorded in assignment notes as manager override, and audited. Revalidation runs after manual changes.

## Human-controlled decisions

Automated: deterministic candidate filtering, ranking, coverage evaluation, conflict detection, status calculation, revalidation, scenario simulation.  
Human-controlled: configuration, pod lead decisions, manual assignment/removal, override decisions, conflict resolution, publish/needs-review decisions, and explicit scenario persistence as draft.

## Key trade-offs

- **Deterministic over opaque optimization:** easier to explain and test.
- **Day-level engine:** simpler and reliable for current model; does not yet enforce hourly overlap, overnight schedules, or minimum rest.
- **Server-side enforcement:** validation/authorization in server actions/routes; UI visibility is not sufficient.
- **Honest invalid states:** invalid/understaffed rosters are surfaced, not hidden.

## Known limitations

- No time-aware hourly scheduling enforcement; `WorkingRule.startTime/endTime` exist in schema but engine is day-level.
- Minimum rest hours not implemented.
- No explicit PodProcess support model; eligibility is assignment-based.
- Primary pod uniqueness is app-enforced, not a DB active-unique constraint.
- No full approval workflow, notifications, or AI explanations.
- Scenario/regeneration workflows are limited; no silent published-roster mutation.
- Supabase/Vercel not connected/verified in this workspace; no public URL.
- Complete original DataStraw assessment document not found in repo; supplied requirements used where available.