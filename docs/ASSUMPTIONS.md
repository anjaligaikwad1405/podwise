# Assumptions

## Status

Living document. Updated through Phase 8 hardening.

## Current Assumptions

1. **Assessment scope over production auth**: Core focuses on scheduling correctness. No full auth/RBAC; basic roster status controls exist.
2. **Monthly roster granularity**: Rosters are generated for a calendar month. Assignments are day+process level (`RosterAssignment.date + processId + employeeId`), not shift-level.
3. **Deterministic seed**: Seed data is deterministic (`prisma/seed-data.ts`, fixed IDs) so demos and tests are reproducible.
4. **PostgreSQL as source of truth**: All scheduling-relevant state is persisted in PostgreSQL via Prisma.
5. **No LLM scheduling decisions**: Runtime scheduling decisions are deterministic code.
6. **Single operational time zone**: Date handling uses UTC date keys/day-level granularity unless future requirements add time zones/shifts.
7. **RosterConflict extra entity**: Added to persist explicit conflict records (reason, required/available, suggestions, severity/status). Supports "never silently generate an invalid roster".
8. **AuditLog extra entity**: Added to capture roster/assignment/status/scenario actions with before/after snapshots for accountability.
9. **Pod brand association**: Pod has optional `brandId` in schema for legacy compatibility; Podwise app validation requires a brand for new/updated pods. Pod membership does not replace brand/process assignment eligibility.
10. **Day-level double-booking**: An employee cannot be assigned to more than one process on the same date.
11. **Comp-off blocking statuses**: `AVAILABLE` or `USED` block scheduling on that date; `EXPIRED`/`CANCELLED` do not.
12. **Manager override is explicit**: Ineligible manual assignment is allowed only with explicit override flag/reason, recorded in notes and audit log.
13. **What-if scenarios are safe by default**: Scenarios clone live DB input in memory and do not mutate live roster data unless user explicitly persists a DRAFT roster run.
14. **Audit logging is best-effort**: `logAudit` failures are caught/logged so core roster operations are not blocked by audit persistence failures.

## Validated / Implemented Decisions

- Pod default lead: first active member added to pod with no lead becomes lead; manager can change.
- Single primary pod: an employee may have only one active primary pod at a time. The app enforces this by deactivating other active `EmployeePod` memberships on add/transfer/bulk assign and logging audit events. Schema limitation: no DB unique active-per-employee constraint or primary flag exists yet; historical inactive memberships are preserved.
- Pod-process support is not persisted: there is no `PodProcess` relation. Pods view brand processes factually; process eligibility remains on `EmployeeProcessAssignment` and is not auto-changed by pod membership.
- NovaCare seed calendar split (Mon/Wed/Fri Intake, Tue/Thu Billing) gives deterministic single-resource coverage baseline for Dec 2026.
- Same-month roster diff compares assignments and conflict state for manager review.

## Known Gaps

- No RBAC/approval workflow; publish control is basic.
- No live public deployment in this environment.
- E2E configured in CI but not executed locally in this session.
- **Minimum rest hours not modeled:** configurable minimum rest hours (default 11h) are not supported by the current day-level schema/scheduling engine and are not enforced in auto generation, manual allocation, or cross-process assignment validation.
- **Day-level scheduling only:** operating hours are stored/validated for process configuration, but the deterministic engine does not perform hour-based scheduling, hourly overlap detection, or overnight-shift handling. Overnight schedules are rejected by validation.
- **Structural vs date-specific coverage:** Brands coverage/health signals are structural (active eligible employees vs configured requirements/reference-month operating days). Date-specific availability and approved leave impact is evaluated by roster generation/revalidation and surfaced through roster conflicts, not simulated as fake calendar availability in the brand UI.
- **Roster lifecycle:** current backend has no persisted "Validated" roster status; UI should present actual statuses (Draft/Generated/Needs Review/Published/Invalid).
- **Emergency leave override boundary:** manual assignment supports explicit manager override with required reason and audit logging, but there is no dedicated emergency-leave approval workflow; approved leave/unavailability remains a hard scheduling constraint unless a manager explicitly overrides with recorded reason.

## Changes Log

- 2026-11-24: Initial assumptions recorded during scaffold.
- 2026-11-25: Added RosterConflict, day-level granularity, pod brand association, working rule caveat.
- 2026-11-25: Added no double-booking and comp-off blocking statuses.
- 2026-11-25: Added pod default-lead rule and management flow notes.
- 2026-11-25: Added AuditLog, explicit manager override, safe DB-backed what-if scenarios, best-effort audit logging.
## Pods Management Limitations

- **No persisted pod supported-process relation:** schema has no `PodProcess`/supported-process join. UI shows brand processes and eligibility factually and does not fake add/remove persistence.
- **Single primary pod not DB-enforced:** app enforces one active primary pod per employee; schema still permits multiple `EmployeePod` rows and lacks a partial unique constraint.
- **Pod brand required by app, nullable in schema:** `Pod.brandId` remains nullable in Prisma schema for compatibility; create/update actions require brand.
- **Brand change restricted:** changing a pod brand is blocked when active members or historical roster assignments exist; create a new pod and transfer explicitly.
- **Pod-level staffing requirements not modeled:** coverage/staffing requirements are process-level (`CoverageRequirement`); pod coverage view is derived and does not invent pod-level targets.
