# Podwise

**Workforce operations, intelligently coordinated.**

> Smart Roster Management System â€” DataStraw Tech Internship Assessment

## 1. Project Overview

Podwise is a browser-based workforce roster management system for managing employees across multiple brands, processes, and operational pods. It focuses on correct, deterministic scheduling with explicit conflict detection, coverage validation, auditability, and manager-controlled change workflows.

**Status:** Phase 0-8 core implemented with hardening in progress. Core flows (data model, deterministic engine, management/onboarding, roster generation/editing/revalidation, conflicts, audit history/diff, DB-backed what-if scenarios, health/CI/docker/e2e scaffolding) are implemented. Brands & Process Management has been enhanced with a real-data directory/profile, process configuration, two-stage eligibility, structural coverage/health signals, and audited actions. Public Vercel deployment is not configured in this environment.

## 2. Problem Statement

Operations teams need to generate monthly rosters across multiple brands and processes while respecting employee assignments, availability, leaves, holidays, weekly offs, comp-offs, and minimum coverage requirements. Manual scheduling is error-prone, especially when employees work across multiple brands/processes or when single-resource brands lose availability.

Podwise models these constraints explicitly, generates deterministic rosters, surfaces conflicts clearly, supports manual edits/revalidation, logs audit events, and provides DB-backed what-if scenario analysis before changes affect live roster data.

## 3. Features

### Completed

- [x] Prisma/PostgreSQL data model for required entities and relationships, plus `RosterConflict`, `AuditLog`, and `EmployeeProcessAssignment.preferenceWeight`
- [x] Migrations and deterministic seed (32 employees, 3 brands, 7 processes, 4 pods)
- [x] Seed covers cross-brand/process assignments, single-primary-pod memberships, different calendars, coverage rules, leaves/comp-offs/holidays/availability
- [x] Deterministic scheduling engine with mandatory constraints, soft preference tie-breakers, conflict reporting, and revalidation
- [x] Pure eligible-candidate evaluation for manual assignment decisions (`getEligibleCandidates`)
- [x] Unit/integration tests for scheduling constraints, seed invariants, validators/utils, what-if scenarios, and DB seed parity
- [x] Management UI: employees directory/detail CRUD, brands, pods directory/profile, pod lead/member management, single-primary-pod enforcement
- [x] Guided 5-step brand onboarding: brand info â†’ processes â†’ assign employees â†’ operating days & minimum coverage â†’ review & create
- [x] Brands & Process Management: directory with table/card view, search by brand/slug/process, status/health/coverage filters, sort, pagination (10/25/50), row selection + bulk activate/deactivate, CSV export, active filter chips/clear-all, remembered view preference
- [x] Brand profile: URL-synced tabs (Overview, Processes, Employees, Coverage, Roster History, Activity), real brand/process/assignment/conflict/roster/audit data, quick edit drawer for brand details, process config drawer (basic info, operating days/hours, daily minimum staffing, employee eligibility, warnings)
- [x] Brand health: separate brand status vs automatic structural operational health (Healthy/At Risk/Critical) with factual reasons from active eligible employees, requirements, uncovered operating-day requirements in reference month, and unresolved roster conflicts
- [x] Two-stage assignment flow: assign employee to brand, then grant process eligibility; process eligibility is blocked unless brand assignment is active
- [x] Coverage monitoring: day-wise operating/staffing/eligibility status, structural gap detection, and clear distinction between structural coverage and date-specific availability/leave evaluated by roster generation/validation
- [x] Roster generation wired to DB and scheduling engine (persist assignments/conflicts/status)
- [x] Manual roster editing (add/remove assignment) with automatic revalidation
- [x] Manager override for ineligible manual assignment requires explicit flag/reason and is recorded in assignment notes + audit log
- [x] 5 roster views: company-wide, pod-wise, brand-wise, process-wise, employee-wise
- [x] Roster heatmap, conflicts panel, fairness indicators, CSV export, print-friendly view
- [x] Roster status workflow: Needs review / Publish; publish blocked when unresolved conflicts exist
- [x] Audit log for roster actions (`GENERATE`, `REGENERATE`, `REVALIDATE`, `MANUAL_ADD`, `OVERRIDE`, `MANUAL_REMOVE`, `PUBLISH`, `STATUS_CHANGE`, `SCENARIO_PERSIST`) with roster history and same-month diff
- [x] DB-backed what-if scenarios: load live data, clone in memory, run real engine, show before/after delta, presets, custom builder, optional persist as DRAFT roster
- [x] `/api/health` DB health endpoint
- [x] Docker Compose for local Postgres
- [x] GitHub Actions CI workflow (install, Prisma generate/deploy/seed, typecheck, lint, unit tests, Playwright install, build, e2e)
- [x] Playwright smoke e2e scaffold

### Planned / Not Implemented

- [ ] Full approval workflow and role-based access control
- [ ] Public Vercel deployment and managed DB provisioning in this environment
- [ ] Guided apply-to-live scenario mutation flow (current scenarios are in-memory; explicit persist creates a DRAFT roster)
- [ ] Coverage request workflow (optional)

## 4. Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| Framework | Next.js 16.4.6 (App Router) | Full-stack React application |
| Language | TypeScript | Type safety across app and domain logic |
| Database | PostgreSQL | Relational data storage |
| ORM | Prisma 6 | Schema, migrations, typed DB access |
| Styling | Tailwind CSS 4 | UI styling |
| Validation | Zod | Input validation at boundaries |
| Unit testing | Vitest + Testing Library | Unit/component/domain tests |
| E2E testing | Playwright | Smoke browser tests |
| Date utilities | date-fns | Deterministic date handling |
| CI | GitHub Actions | Automated checks |

## 5. Architecture Overview

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

- `src/app` â€” routes/pages (dashboard, employees, brands/onboarding, pods, rosters, scenarios, health API)
- `src/components` â€” shared UI components
- `src/lib/actions` â€” server actions (Prisma + Zod + audit)
- `src/lib/scheduling` â€” pure deterministic scheduling engine
- `src/lib/scenarios` â€” pure what-if clone/mutation/delta logic
- `src/lib/validators.ts` â€” Zod schemas
- `prisma` â€” schema, migrations, seed data
- `e2e` â€” Playwright smoke tests
- `docs` â€” project documentation

## 6. Database Model

See [docs/DATA_MODEL.md](docs/DATA_MODEL.md).

Implemented entities: Employee, Brand, Process, Pod, EmployeePod, EmployeeBrandAssignment, EmployeeProcessAssignment, WorkingRule, EmployeeAvailability, WeeklyOff, PublicHoliday, LeaveRequest, CompOff, Roster, RosterAssignment, CoverageRequirement, RosterConflict, AuditLog.

Notable model details:
- `EmployeeProcessAssignment.preferenceWeight` supports soft preference tie-breaking.
- `RosterConflict` persists explicit conflict records; invalid rosters are never silent.
- `AuditLog` captures roster/assignment/status/scenario-persist actions with before/after JSON snapshots.

## 7. Scheduling Algorithm

See [docs/SCHEDULING_LOGIC.md](docs/SCHEDULING_LOGIC.md).

Deterministic domain engine (`generateRoster`, `revalidateRoster`, `getEligibleCandidates`) enforces mandatory constraints, applies soft preferences as tie-breakers only, emits conflicts with required/available/suggestions, and returns `INVALID` on unresolved conflicts. The engine is pure (no DB access). Server actions load scheduler input from Prisma, persist results, and log audit events.

## 8. Mandatory Constraints vs Preferences

### Mandatory (enforced)

- Process operating calendar (`WorkingRule`) and public holidays
- Active employee status
- Active brand and process assignments valid for date
- Weekly offs
- Approved leaves
- Comp-offs (`AVAILABLE` or `USED` block scheduling)
- Date/day unavailability
- No same-day double-booking across processes (day-level granularity)
- Minimum coverage requirements

### Soft preferences (tie-breakers only)

- Employee process preference weight (`EmployeeProcessAssignment.preferenceWeight`)
- Monthly load balancing

Manager override: manual assignment can bypass eligibility only when an explicit override flag is provided; the action records `MANAGER_OVERRIDE` notes and an `OVERRIDE` audit event.

## 9. Conflict Detection

Conflicts include: affected date, brand, process, reason, `requiredCount`, `availableCount`, suggestions, severity/status. Engine returns `INVALID` when unresolved conflicts exist. Conflicts are persisted in `RosterConflict` and displayed in roster UI. Manual edits trigger automatic revalidation. Roster history includes audit events and same-month roster diff.

## 10. Installation and Local Setup

### Prerequisites

- Node.js 20+
- npm
- PostgreSQL 14+ (local install or Docker)

### Option A: Local Postgres / existing DB

```bash
npm install
cp .env.example .env
# set DATABASE_URL in .env
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

### Option B: Docker Compose Postgres

```bash
docker compose up -d
cp .env.example .env
# DATABASE_URL="postgresql://postgres:postgres@localhost:5432/podwise?schema=public"
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

## 11. Environment Variables

See [.env.example](.env.example) and [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). Never commit secrets.

| Variable | Required | Description |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL runtime connection string (Supabase pooler for Vercel/serverless) |
| `DIRECT_URL` | Yes | Direct/session PostgreSQL connection for Prisma migrations/admin (`prisma migrate deploy`) |
| `AUTH_SECRET` | Yes | Auth.js/NextAuth secret for JWT/session signing |
| `AUTH_URL` | Recommended | Canonical app URL in deployed environments |
| `AUTH_TRUST_HOST` | Recommended | Set `true` on Vercel/proxy deployments |
| `PODWISE_AUTH_MODE` | Yes outside local dev | `enforced` for preview/production; `open` only for local dev compatibility |
| `NEXT_PUBLIC_APP_URL` | No | Public app URL for local/dev use |

## 12. Database Migration and Seeding Instructions

```bash
npm run db:generate
npm run db:deploy   # apply existing migrations
npm run db:seed
npm run db:studio   # optional
```

For schema development, use `npm run db:migrate` (Prisma migrate dev).

Migrations in repo:
- `20261125000000_init`
- `20261125101218_employee_preference_weight`
- `20261125105139_audit_log`

Verification in this environment:
- `npx prisma migrate status` reports database schema up to date (3 migrations) against local Postgres.
- `npm test` includes `src/lib/scheduling/seed-integration.test.ts`, which verifies DB-generated December 2026 roster parity with the in-memory engine when `DATABASE_URL` is configured.

## 13. Test Instructions

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e      # requires Playwright browsers + running app/DB; CI installs browsers
npm run test:e2e:ui   # local Playwright UI mode
```

Current automated checks (latest local run, 2026-11-27, Phase 2): `typecheck` pass, `lint` pass, `vitest` pass (**15 files, 81 tests**), `build` pass. Build emitted a non-blocking Next.js warning: `middleware` file convention is deprecated; use `proxy`.

E2E status: Playwright config and smoke tests are present (`e2e/smoke.spec.ts`), CI workflow installs Chromium and runs e2e. E2E was not executed in this local audit pass.

## 14. Deployment Instructions

**Status:** Not deployed. Supabase/Vercel are not linked/configured in this workspace, no preview deployment was verified, and no live migration/deployment has been performed. Final verdict: **Blocked** (see [`docs/DEPLOYMENT_READINESS.md`](docs/DEPLOYMENT_READINESS.md)).

Use [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the full procedure. Summary:

1. **Human setup**: create/select Supabase project and Vercel project; do not share secrets in chat.
2. **Configure env vars** in Vercel Preview/Production: `DATABASE_URL` (pooler), `DIRECT_URL` (direct/session), `AUTH_SECRET`, `AUTH_URL`/`AUTH_TRUST_HOST` as needed, `PODWISE_AUTH_MODE=enforced`, `NEXT_PUBLIC_APP_URL` optional.
3. **Isolate environments**: Preview must use staging/isolated DB; never point Preview at production by default.
4. **Migrations (approval required)**: inspect target DB/migration history/drift/backup, then run `npx prisma migrate deploy` only. Never run `migrate dev`, `db push`, `migrate reset`, or `db:seed` against production.
5. **Preview first**: deploy Preview, verify auth/RBAC, core workflows, `/api/health`, and logs.
6. **Production only with explicit human approval** after preview smoke tests and backup confirmation.

### Local production-like check

```bash
docker compose up -d
cp .env.example .env
# set DATABASE_URL, DIRECT_URL, AUTH_SECRET, PODWISE_AUTH_MODE
npm run db:generate
npm run db:deploy
npm run db:seed   # local/dev only
npm run build
npm run start
```

## 15. Screenshots / GIF Placeholders

> Add screenshots/GIFs before final submission. Suggested paths: `docs/screenshots/*.png`.

| Screen | Preview |
|---|---|
| Dashboard KPIs | _TODO: add screenshot (`docs/screenshots/dashboard.png`)_ |
| Brand Onboarding | _TODO: add screenshot (`docs/screenshots/onboarding.png`)_ |
| Roster Heatmap / Views | _TODO: add screenshot/GIF (`docs/screenshots/roster-views.png`)_ |
| Conflict / Override Flow | _TODO: add screenshot (`docs/screenshots/conflicts.png`)_ |
| Audit History / Diff | _TODO: add screenshot (`docs/screenshots/audit-diff.png`)_ |
| What-if Scenarios | _TODO: add screenshot (`docs/screenshots/scenarios.png`)_ |

## 16. Deployment Readiness (Supabase + Vercel)

- **Status:** Blocked for live production deployment in this environment (no Supabase/Vercel access, no preview deployment, no live migration verification, no explicit human approval).
- **Deployment docs:** See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for setup, env vars, safe Prisma migration procedure, smoke tests, rollback, and secret rotation.
- **Readiness audit:** See [`docs/DEPLOYMENT_READINESS.md`](docs/DEPLOYMENT_READINESS.md) for the detailed readiness matrix, blockers, and final verdict.
- **Assessment compliance:** See [`docs/DATASTRAW_COMPLIANCE.md`](docs/DATASTRAW_COMPLIANCE.md) for requirement-by-requirement status/evidence.
- **Submission artifacts:** [`docs/APPROACH.md`](docs/APPROACH.md), [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md), [`docs/SUBMISSION_CHECKLIST.md`](docs/SUBMISSION_CHECKLIST.md).
- **Pre-deploy checks (local):** `npm run db:generate`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` â€” all pass in current workspace state (2026-11-27: 15 files, 81 tests).
- **Critical safety rules:** use `prisma migrate deploy` only; never `migrate dev`/`db push`/`migrate reset`/seed against production; never commit secrets; isolate Preview and Production databases; require explicit human approval before live migration or production deployment.

## 17. Known Limitations

- No public Vercel deployment/URL in this environment; Supabase/Vercel integration is documented but not executed/verified.
- Playwright e2e tests are configured but not executed locally in this session (browsers not installed). CI workflow includes e2e execution.
- Full approval workflow and fine-grained role management UI are not implemented; roster status controls are basic (Needs review / Publish).
- What-if scenarios are DB-backed for live input and run in-memory; they do not mutate live rosters unless explicitly persisted as a DRAFT roster.
- Scheduling engine is day-level (no shifts); same-day cross-process assignment is treated as double-booking.
- **Minimum rest hours not supported:** configurable minimum rest hours (default 11h) are not modeled in the current schema/day-level engine and are not enforced during auto generation, manual allocation, or cross-process assignment validation.
- **Operating hours / overnight / hourly overlap not enforced by scheduler:** process operating hours are stored and validated for configuration, but the deterministic engine schedules at day granularity only. Hourly overlap detection and overnight schedules are not supported; overnight schedules are rejected by validation.
- **Brand coverage/health is structural, not date-specific simulation:** Brands coverage and automatic health use real configured data (active eligible employees, requirements, uncovered operating-day requirements in the reference month, unresolved conflicts). They do not fake date-specific availability/leave calendars; actual date-specific availability/approved leave impact is enforced by roster generation/revalidation and visible through roster conflicts.
- **Roster "Validated" lifecycle status not persisted:** current roster statuses are Draft/Generated/Needs Review/Published/Invalid. A separate "Validated" state is not modeled in the backend.
- **Emergency leave override boundary:** managers can apply explicit manual overrides with required reason and audit logging. There is no dedicated emergency-leave approval workflow; approved leave/unavailability remains a hard scheduling constraint unless explicitly overridden and recorded.
- Pod-wise roster view groups by active pod membership; generated assignments do not auto-assign `podId`.
- Audit log write failures are intentionally non-blocking for core roster actions; this favors availability but can miss audit records in rare DB write failures.

## 18. Future Improvements

- Real authentication and role-based access control.
- Full approval workflow and publish permissions.
- Employee coverage request workflow (optional assessment feature).
- Shift-level scheduling and finer-grained time modeling.
- Background job/queue for large roster generation and diff-based persistence.
- Notification system for conflicts/coverage requests.
- Richer audit explorer and immutable event export.

## 19. How We Approached the Problem

> Answers reflect implemented behavior where noted. Evidence references point to current code/docs in this repository. Where a capability is partial or unsupported, it is stated explicitly.

### 1. How did you model employees, brands, processes, pods, and their relationships?

**Implemented.** Prisma models Employee, Brand, Process, Pod, and explicit join/assignment tables: `EmployeePod` for pod membership, `EmployeeBrandAssignment` and `EmployeeProcessAssignment` for cross-brand/process work, and `Pod.leadEmployeeId` for a designated pod lead. `Process` belongs to `Brand`. Working rules and coverage requirements are process-scoped. Brand ownership, employee assignment, and pod membership are separate concepts. The app enforces a single active primary pod per employee (schema still allows historical/multiple rows; no DB active-unique constraint). UI/actions support creating/managing employees, brands/processes, assignments, pod membership/leads, and onboarding.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?

**Implemented.** `generateRoster()` in `src/lib/scheduling/generator.ts` iterates month dates and active processes deterministically. It filters eligible employees by mandatory constraints (active status, active brand+process assignment, working calendar/holiday, weekly off, approved leave, comp-off, availability, no same-day double-booking), ranks candidates by monthly load asc / preference score desc / employeeId asc, and emits conflicts when coverage is unmet. It returns `INVALID` on unresolved conflicts, otherwise `GENERATED`. `revalidateRoster()` rechecks assignments and coverage after edits. Server actions load scheduler input from Prisma, persist assignments/conflicts, and log audit events; the roster UI exposes generate/regenerate/revalidate/manual edit.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?

**Implemented.** Coverage is evaluated per process/date against `CoverageRequirement.minEmployees`. The engine does not special-case single-resource brands; it computes eligible candidates and required counts. Seed includes NovaCare single-resource processes (Avery Reed only) and OrbitMart multi-employee processes. Tests verify NovaCare understaffing when the single resource is unavailable and OrbitMart remaining covered when other eligible employees satisfy minimum. The UI and DB-backed what-if scenarios demonstrate both outcomes with before/after delta and conflict details.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?

**Implemented.** The engine emits `CRITICAL/UNRESOLVED` conflicts for affected required process/date slots with reason, `requiredCount`, `availableCount`, and suggestions, and marks the roster `INVALID` if unresolved conflicts remain. This is covered by engine tests and visible in roster conflicts UI. In the NovaCare preset scenario (Avery unavailable 2026-12-10), the what-if flow shows baseline vs scenario delta and added critical understaffing conflict(s) for NovaCare.

### 5. How does your system handle conflicting requirements or insufficient staffing?

**Implemented.** Mandatory constraints are enforced before assignment; preferences only break ties. Insufficient staffing produces explicit conflicts with affected date, brand, process, reason, required/available counts, and suggestions. Roster status becomes `INVALID` when unresolved conflicts exist; Podwise never silently reports a valid roster in that case. Manual edits trigger revalidation and can be blocked/flagged; manager overrides require explicit confirmation and are audited.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?

**Implemented with deliberate boundaries.** Automated: deterministic candidate filtering/selection, coverage evaluation, conflict detection, roster status determination, revalidation after edits, audit logging, and in-memory what-if simulation. Human control: brand/process/rule/assignment configuration, pod lead decisions, manual assignment/removal, manager override decisions, conflict resolution choices, publish/needs-review status, and whether to persist a scenario as a DRAFT roster. Rationale: scheduling constraints are consistent and auditable in code, while staffing exceptions and business tradeoffs require manager judgment and accountability.

### 7. If the company doubled its team and brand count, what would you change about your solution?

**Implemented architecture, scaling changes needed.** Current design is suitable for assessment scale, but at 2x+ scale I would:

- **Scope scheduler input queries**: `buildSchedulerInput()` currently loads broad tables and filters in memory. I would query by active assignments, date range, and relevant brand/process IDs; validate indexes/query plans.
- **Move generation to background jobs**: run generation/revalidation asynchronously with job status/progress and idempotent roster generation.
- **Diff-based persistence**: avoid delete/recreate of all assignments/conflicts where possible; batch writes and use conflict fingerprints.
- **Optimize reads/views**: paginate/filter roster detail by date/brand/process/employee/pod, add server-side aggregates, and virtualize large tables.
- **Scale domain evaluation**: precompute eligibility indexes/caches per process-date and separate planning-horizon caches for holidays/rules/assignments; consider workspace partitioning for very large orgs.

### 8. If you had one additional week to work on this, what would you improve first?

**I would prioritize production deployment confidence and operational safety.** First, deploy to Vercel + managed Postgres, run migrations/seed in that environment, and execute the Playwright e2e suite in CI against a real app+DB. Second, add role-based access control and stronger audit review/export for manual overrides, publish actions, and scenario persists. These improvements would make the demo reproducible for reviewers and make manager actions traceable and safer in real operations. After that, I would move heavy roster generation to background jobs and add diff-based persistence for scale.
