# Data Model

## Status

Implemented in Prisma schema with migrations applied locally (3 migrations). Seed and integration tests verify December 2026 baseline generation.

## Implemented Entities

Required entities are modeled in `prisma/schema.prisma`:

- **Employee** — workforce member; code, name, email, title, status.
- **Brand** — business unit/client brand; active flag, slug.
- **Process** — operational process belonging to a brand.
- **Pod** — operational team belonging to one brand (app requires `brandId`; schema field is nullable for compatibility), one designated `leadEmployeeId`.
- **EmployeePod** — employee↔pod membership join. Schema allows many-to-many rows (`@@unique([employeeId,podId])`), but the application enforces a single active primary pod per employee; historical memberships may remain inactive.
- **EmployeeBrandAssignment** — employee assignment to brand with status/date range.
- **EmployeeProcessAssignment** — employee assignment to process with status/date range and `preferenceWeight`.
- **WorkingRule** — process operating calendar by day-of-week (working flag, optional times, effective range).
- **EmployeeAvailability** — employee availability by day-of-week or specific date.
- **WeeklyOff** — recurring weekly off by day-of-week, effective range.
- **PublicHoliday** — holiday by date, optionally scoped to brand/process.
- **LeaveRequest** — planned/sick/personal/other leave with status and date range.
- **CompOff** — compensatory off with status and date.
- **Roster** — monthly roster (`month`, `year`, status, generated/published timestamps).
- **RosterAssignment** — employee assignment to roster/date/brand/process (optional pod), source manual/generated, notes.
- **CoverageRequirement** — minimum staffing requirement per brand/process, optionally by day-of-week or specific date.

### Additional Entities

- **RosterConflict** — persisted conflict record for invalid/unresolved roster states (date, brand/process/employee, reason, required/available counts, suggestions, severity/status). Supports "never silently generate an invalid roster".
- **AuditLog** — roster-scoped action log (`action`, `actor`, `entity`, `entityId`, `before`, `after`, timestamps) for generate/regenerate/revalidate/manual edit/override/publish/status/scenario persist.

## Key Relationships

- `Brand 1..* Process`
- `Employee *..* Pod` through `EmployeePod`
- `Pod.leadEmployeeId -> Employee` (designated lead)
- `Employee *..* Brand` through `EmployeeBrandAssignment`
- `Employee *..* Process` through `EmployeeProcessAssignment`
- `Process 1..* WorkingRule`
- `Process/Brand 1..* CoverageRequirement`
- `Employee 1..* EmployeeAvailability|WeeklyOff|LeaveRequest|CompOff`
- `Brand/Process 0..* PublicHoliday`
- `Roster 1..* RosterAssignment`
- `Roster 1..* RosterConflict`
- `Roster 0..* AuditLog`

## Integrity / Constraints

- Relational join/assignment tables; no unstructured multi-ID arrays for core assignments.
- Unique constraints for key natural keys (employee code/email, brand name/slug, process per brand name, pod name per brand, assignment uniqueness, roster uniqueness, roster assignment uniqueness).
- Foreign keys with cascading deletes for dependent records; set-null for optional references where appropriate.
- Indexes on common query fields (status, dates, brand/process/employee/roster IDs).
- Enums for statuses/types (`EmployeeStatus`, `AssignmentStatus`, `LeaveType/Status`, `CompOffStatus`, `RosterStatus`, `RosterAssignmentSource`, `ConflictSeverity/Status`, `DayOfWeek`).

## Seed Coverage

`prisma/seed-data.ts` + `prisma/seed.ts` provide deterministic seed data:

- **32 employees** (>=30).
- **3 brands**: NovaCare, OrbitMart, PulseFit.
- **7 processes** across brands; multiple processes per brand.
- **4 pods** with designated leads; seed uses single active primary pod membership per employee (historical multi-pod rows are possible in schema but not created by seed).
- **Cross-brand/process assignments**.
- **Single-resource scenario**: NovaCare processes assigned only to Avery Reed (`emp_nc_1`), with non-overlapping calendars (Intake Mon/Wed/Fri, Billing Tue/Thu).
- **Multi-employee scenario**: OrbitMart Live Chat has 3+ assigned employees.
- **Different calendars**: NovaCare Mon-Fri split by process; OrbitMart Chat Mon-Sat, Returns/Escalations Mon-Fri; PulseFit Tue-Sat.
- **Coverage requirements**, **weekly offs**, **public holidays**, **availability**, **approved/pending leaves**, **comp-offs**.
- Seed generates December 2026 baseline roster through the scheduling engine and stores assignments/conflicts/status.

## Migrations

- `20261125000000_init`
- `20261125101218_employee_preference_weight`
- `20261125105139_audit_log`

## Notes / Follow-ups

- `WorkingRule` unique constraint includes nullable effective dates; app logic should prevent ambiguous overlapping rules.
- Roster assignment granularity is day+process level; shift-level modeling can be added if required.
- `AuditLog.before/after` are JSON snapshots; schema can be evolved to typed event payloads if needed.
- Add ERD diagram for final submission polish if desired.