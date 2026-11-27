# Podwise

**Workforce operations, intelligently coordinated.**
A browser-based roster management system for planning, generating, validating and managing monthly rosters across multiple brands, processes and pods.

> DataStraw Tech Internship Assessment: Smart Roster Management System

| | |
|---|---|
| **Live app** | [podwise-9q7nqyhdr-anjali-cde8ca18.vercel.app](https://podwise-9q7nqyhdr-anjali-cde8ca18.vercel.app/) (see [Deployment status](#deployment-status)) |
| **Demo video** | `TODO: add link` (3-5 min walkthrough) |
| **GitHub** | `TODO: add repo URL` |
| **Author** | `TODO: Full Name` · [LinkedIn](TODO-add-linkedin-url) |

---

## Table of contents

1. [What it does](#what-it-does)
2. [Quick start](#quick-start)
3. [Sample data](#sample-data)
4. [Feature overview](#feature-overview)
5. [How scheduling works](#how-scheduling-works)
6. [Handling a change after generation](#handling-a-change-after-generation)
7. [Assumptions](#assumptions)
8. [Tech stack and architecture](#tech-stack-and-architecture)
9. [Testing](#testing)
10. [Deployment status](#deployment-status)
11. [Known limitations](#known-limitations)
12. [Tell us how you think](#tell-us-how-you-think)
13. [Future improvements](#future-improvements)
14. [Screenshots](#screenshots)

---

## What it does

Operations teams must produce a monthly roster for people who work across several brands and processes (Customer Support, ACC, NDR, retention and so on), while meeting each client's coverage rules, weekly offs, holidays, leaves and comp-offs. Doing that by hand breaks down quickly, especially when a single person is the only resource for a brand.

Podwise models those constraints explicitly and:

- **Generates** a deterministic monthly roster from real configuration data.
- **Detects conflicts** and explains them (date, brand, process, required vs. available, suggestions). It never silently produces an invalid roster.
- **Lets managers edit** assignments, and revalidates automatically after every edit.
- **Audits** every roster action, with a history and same-month diff.
- **Simulates changes** (what-if scenarios) on live data before anything touches a real roster.

The focus is correct scheduling and clear conflict detection rather than UI polish.

---

## Quick start

**Prerequisites:** Node.js 20+, npm, PostgreSQL 14+ (local or Docker).

### Option A: Docker Postgres (easiest)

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

### Option B: Existing local Postgres

```bash
npm install
cp .env.example .env      # set DATABASE_URL (and DIRECT_URL, AUTH_SECRET)
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

Open <http://localhost:3000>.

### Environment variables

See `.env.example`. Never commit secrets.

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Runtime PostgreSQL connection string (use the pooler URL on serverless) |
| `DIRECT_URL` | Yes | Direct/session connection used by Prisma migrations |
| `AUTH_SECRET` | Yes | Auth.js secret for JWT/session signing |
| `AUTH_URL` | Recommended | Canonical app URL in deployed environments |
| `AUTH_TRUST_HOST` | Recommended | Set `true` on Vercel/proxy deployments |
| `PODWISE_AUTH_MODE` | Yes outside local dev | `enforced` for preview/production; `open` for local dev only |
| `NEXT_PUBLIC_APP_URL` | No | Public app URL |

### Useful database commands

```bash
npm run db:generate   # generate Prisma client
npm run db:deploy     # apply existing migrations
npm run db:seed       # load deterministic sample data (local/dev only)
npm run db:studio     # optional DB browser
npm run db:migrate    # schema development (prisma migrate dev)
```

---

## Sample data

The deterministic seed creates a realistic dataset:

- **32 employees**, **3 brands**, **7 processes**, **4 pods**
- Single-resource processes (e.g. **NovaCare**, served only by Avery Reed) and multi-employee processes (e.g. **OrbitMart**)
- Cross-brand and cross-process assignments, and some processes that need more than one person
- One primary pod per employee, each pod with a lead
- Different operating calendars (365-day, daily except holidays, Sundays/holidays off)
- Coverage rules, leaves, comp-offs, public holidays and availability records

Everything is data, not code. New brands, processes, employees, rules and assignments are added through the UI.

---

## Feature overview

### Team, brand and process management
- Employee directory and detail pages with full CRUD
- Pods directory and profile, pod lead and member management, single-primary-pod enforcement
- **Guided 5-step brand onboarding:** brand info, processes, assign employees, operating days and minimum coverage, review and create
- **Brands directory:** table/card view, search, status/health/coverage filters, sort, pagination, bulk activate/deactivate, CSV export
- **Brand profile** with URL-synced tabs: Overview, Processes, Employees, Coverage, Roster History, Activity
- **Process configuration drawer:** operating days/hours, daily minimum staffing, employee eligibility
- **Two-stage assignment:** assign an employee to a brand first, then grant process eligibility (blocked unless the brand assignment is active)
- **Brand health** (Healthy / At Risk / Critical), kept separate from brand status and derived from real structural data

### Roster generation and validation
- Pick a month and generate a roster for the whole team
- Conflict panel with severity, reason, required vs. available counts and suggestions
- Manual add/remove with automatic revalidation
- Manager override for ineligible assignments, which requires an explicit flag and reason and is audited
- Status workflow: Needs review / Publish (publish is blocked while unresolved conflicts exist)

### Views
Company-wide, pod-wise, brand-wise, process-wise and employee-wise, plus a coverage heatmap, fairness indicators, CSV export and a print-friendly view.

### Change handling and audit
- **What-if scenarios:** load live data, clone in memory, run the real engine, show a before/after delta. Presets and a custom builder are available, and a scenario can optionally be persisted as a DRAFT roster.
- **Audit log** for GENERATE, REGENERATE, REVALIDATE, MANUAL_ADD, OVERRIDE, MANUAL_REMOVE, PUBLISH, STATUS_CHANGE and SCENARIO_PERSIST, with before/after JSON snapshots and same-month diff.

### Engineering
`/api/health` endpoint, Docker Compose, GitHub Actions CI, and Vitest and Playwright test suites.

---

## How scheduling works

The engine (`src/lib/scheduling`) is **pure and deterministic**: no DB access, same input gives same output. Server actions load data from Prisma, call the engine, persist results and write audit events.

Main functions: `generateRoster`, `revalidateRoster`, `getEligibleCandidates`.

### Mandatory constraints (always enforced)

- Process operating calendar and public holidays
- Active employee status
- Active brand and process assignment valid for the date
- Weekly offs
- Approved leaves
- Comp-offs (AVAILABLE or USED block scheduling)
- Date/day unavailability
- No same-day double-booking across processes
- Minimum coverage requirements

### Soft preferences (tie-breakers only)

- Employee process preference weight (`preferenceWeight`)
- Monthly load balancing

Candidates are ranked by **monthly load (ascending), preference score (descending), then employee ID (ascending)**, so results are reproducible.

### Conflict detection

When a process/date cannot meet its minimum coverage, the engine emits a conflict with: affected date, brand, process, reason, `requiredCount`, `availableCount`, suggestions, and severity/status. If any unresolved conflict remains, the roster is marked **INVALID**. Conflicts are stored in `RosterConflict` and shown in the roster UI. Mandatory constraints always beat preferences. A required coverage day takes priority over a preferred weekly off.

---

## Handling a change after generation

The assessment asks for at least one demonstrated change. Podwise ships this as a preset scenario:

> **NovaCare** has a single resource (Avery Reed). Mark Avery unavailable on **2026-12-10**.

1. Open **Scenarios** and choose the NovaCare preset.
2. The engine runs against live data in memory.
3. The result shows a **before/after delta** and new CRITICAL understaffing conflict(s) for NovaCare, with required/available counts and suggestions.
4. For contrast, the same kind of absence in **OrbitMart** (multiple eligible employees) stays covered.
5. The manager can resolve it in the roster by manually assigning another eligible person, using an audited override if needed, then revalidate.

Scenarios never change the live roster unless the manager explicitly persists one as a DRAFT roster.

---

## Assumptions

The brief says not every detail is provided, so these assumptions are made and are all configurable in the UI:

1. **Day-level scheduling.** There are no shifts. An employee is either assigned to one process on a day or not, so same-day cross-process work counts as double-booking.
2. **Coverage is per process per day** via a configurable `minEmployees`, with optional day-specific minimums.
3. **Operating calendar is separate from employee schedule.** Process working rules define when coverage is needed, while weekly offs, leaves and comp-offs define when a person can work.
4. **Approved leave is a hard constraint** unless a manager explicitly overrides it with a reason, which is audited.
5. **One active primary pod per employee**, enforced in the application.
6. **Public holidays** are managed as data and apply per the process's rules.
7. **Process operating hours** are stored and validated, but only the operating *day* is used by the scheduler.
8. **Brand health is structural.** It reflects configured staffing and requirements, not a date-specific simulation. Date-specific impact surfaces through roster conflicts.

---

## Tech stack and architecture

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript |
| Database / ORM | PostgreSQL / Prisma 6 |
| Styling | Tailwind CSS 4 |
| Validation | Zod |
| Unit tests | Vitest + Testing Library |
| E2E tests | Playwright |
| Dates | date-fns |
| CI | GitHub Actions |

```
src/app                 routes/pages (dashboard, employees, brands, pods, rosters, scenarios, health API)
src/components          shared UI components
src/lib/actions         server actions (Prisma + Zod + audit)
src/lib/scheduling      pure deterministic scheduling engine
src/lib/scenarios       pure what-if clone/mutation/delta logic
src/lib/validators.ts   Zod schemas
prisma                  schema, migrations, seed
e2e                     Playwright tests
docs                    detailed documentation
```

Detailed docs: [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`DATA_MODEL.md`](docs/DATA_MODEL.md) · [`SCHEDULING_LOGIC.md`](docs/SCHEDULING_LOGIC.md) · [`APPROACH.md`](docs/APPROACH.md) · [`DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) · [`DATASTRAW_COMPLIANCE.md`](docs/DATASTRAW_COMPLIANCE.md)

### Data model

Entities: Employee, Brand, Process, Pod, EmployeePod, EmployeeBrandAssignment, EmployeeProcessAssignment, WorkingRule, EmployeeAvailability, WeeklyOff, PublicHoliday, LeaveRequest, CompOff, Roster, RosterAssignment, CoverageRequirement, RosterConflict, AuditLog.

---

## Testing

```bash
npm run typecheck
npm run lint
npm test                  # unit + integration (scheduling, seed invariants, what-if, validators)
npm run test:e2e:general  # smoke suite on a disposable seeded DB
npm run test:e2e:enforced # enforced-auth/RBAC suite on a separate disposable DB
npm run test:e2e:all
```

Latest local run (2026-11-27): 15 test files, 81 tests passing. See [`docs/E2E_TESTING.md`](docs/E2E_TESTING.md) for e2e prerequisites.

---

## Deployment status

> **Deployed on Vercel:** <https://podwise-9q7nqyhdr-anjali-cde8ca18.vercel.app/>
> Hosted on Vercel with a managed PostgreSQL database seeded with the sample data. See [`docs/DEPLOYMENT_READINESS.md`](docs/DEPLOYMENT_READINESS.md) for the readiness audit.

The deployment procedure is documented in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md):

1. Create Supabase (Postgres) and Vercel projects.
2. Set env vars in Vercel: `DATABASE_URL` (pooler), `DIRECT_URL`, `AUTH_SECRET`, `AUTH_URL`, `AUTH_TRUST_HOST=true`, `PODWISE_AUTH_MODE=enforced`.
3. Use an isolated DB for Preview. Never point Preview at production.
4. Run `npx prisma migrate deploy` only. Never run `migrate dev`, `db push`, `migrate reset` or seed against production.
5. Verify Preview (auth, core flows, `/api/health`) before promoting to production.

Local production-like check:

```bash
docker compose up -d && cp .env.example .env   # set DATABASE_URL, DIRECT_URL, AUTH_SECRET, PODWISE_AUTH_MODE
npm run db:generate && npm run db:deploy && npm run db:seed
npm run build && npm run start
```

---

## Known limitations

- Full approval workflow and fine-grained role management are not implemented. Roster status is basic (Needs review / Publish).
- Minimum rest hours (e.g. 11h) are not modeled or enforced.
- Hourly overlap, shifts and overnight schedules are not supported (day-level engine). Overnight schedules are rejected at configuration time.
- Brand health and coverage are structural, not date-specific simulations.
- No separate persisted "Validated" roster status (Draft / Generated / Needs Review / Published / Invalid).
- No dedicated emergency-leave workflow. Managers can override with a reason and audit trail.
- Pod-wise view groups by active pod membership. Generated assignments do not auto-set `podId`.
- Audit-log write failures are non-blocking, which favors availability but can rarely miss a record.
- Playwright tests are configured, but were not run locally in the last session (CI runs them).

---

## Tell us how you think

**1. How did you model employees, brands, processes, pods and their relationships?**
Employee, Brand, Process and Pod are separate entities linked by explicit join tables: `EmployeePod` (membership), `EmployeeBrandAssignment` and `EmployeeProcessAssignment` (cross-brand/process work), plus `Pod.leadEmployeeId` for the pod lead. A Process belongs to a Brand, and working rules and coverage requirements are scoped per process. Brand ownership, assignment and pod membership are deliberately independent concepts. The app enforces one active primary pod per employee.

**2. How does your system generate a roster and check constraints?**
`generateRoster()` walks each date and active process in a fixed order. It filters candidates by the mandatory constraints (status, assignments, calendar/holiday, weekly off, leave, comp-off, availability, no double-booking), then ranks them by load, preference and ID. Unmet coverage becomes a conflict, and any unresolved conflict makes the roster INVALID. `revalidateRoster()` re-runs the checks after edits.

**3. How did you handle single-resource vs. multi-employee brands?**
The engine has no special case. Coverage is `requiredCount` vs. eligible available people per process per day. A single-resource brand (NovaCare) gets a gap the moment its one person is unavailable, while a multi-employee brand (OrbitMart) stays covered if others are eligible. Both outcomes are covered by tests and shown in the what-if scenarios.

**4. What happens when someone who manages all of a brand's processes is unavailable on a required day?**
The engine raises CRITICAL, UNRESOLVED conflicts for every affected process/date with reason, required/available counts and suggestions, and marks the roster INVALID. Publish is blocked. In the NovaCare preset (Avery unavailable 2026-12-10), the scenario view shows the baseline vs. the new conflicts.

**5. How are conflicting requirements or insufficient staffing handled?**
Mandatory constraints are enforced first, and preferences only break ties. Shortfalls produce explicit, persisted conflicts rather than a quietly bad roster. Manual edits trigger revalidation, and overriding an ineligible assignment needs an explicit flag and reason that are recorded in notes and the audit log.

**6. What is automated and what stays under human control?**
Automated: candidate filtering and selection, coverage evaluation, conflict detection, status determination, revalidation, audit logging and what-if simulation. Human-controlled: brand/process/rule/assignment configuration, manual assignment and removal, override decisions, conflict resolution, publishing, and whether to persist a scenario. Constraints are consistent enough to automate, but staffing trade-offs need a manager's judgment and accountability.

**7. If the company doubled its team and brand count, what would change?**
Scope scheduler queries by date range and active IDs rather than loading broad tables, run generation as background jobs with progress and idempotency, persist diffs instead of delete/recreate, paginate and aggregate roster views server-side, and precompute eligibility indexes per process-date.

**8. With one more week, what would you improve first?**
Production deployment confidence: deploy to Vercel + managed Postgres, run migrations and seed there, and run the Playwright suite against it in CI. Next, role-based access control and a stronger audit review/export for overrides, publishes and scenario persists. After that, background generation and diff-based persistence.

---

## Future improvements

- Full approval workflow with pod lead / operations manager roles
- Coverage request workflow and notifications for conflicts and published-roster changes
- Shift-level scheduling, minimum rest hours and finer time modeling
- Background jobs for large roster generation
- Richer audit explorer with immutable event export

---
