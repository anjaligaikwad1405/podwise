# DataStraw Assessment Compliance Matrix

**Date:** 2026-11-27  
**Workspace:** `C:\Users\ANJALI\Desktop\Podwise`  
**Basis:** Code/docs inspection in repo + local checks previously run in this workspace state (`typecheck`, `lint`, `test`, `build` passed on 2026-11-27; see `docs/DEPLOYMENT_READINESS.md`). This matrix is evidence-based, not a claim of full assessment completion.

## Evidence sources inspected

- Docs: `README.md`, `docs/BACKEND_AUDIT.md`, `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT_READINESS.md`, `docs/SCHEDULING_LOGIC.md`, `docs/APPROACH.md`, `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`.
- Schema/migrations: `prisma/schema.prisma`, `prisma/migrations/*`.
- Scheduling: `src/lib/scheduling/{types,constraints,generator,date-utils}.ts` and tests.
- Actions/API: `src/lib/actions/{rosters,scenarios,brands,employees,pods,onboarding}.ts`, `src/app/api/health/route.ts`, `src/app/api/rosters/[id]/export/route.ts`.
- Auth/RBAC: `src/auth.ts`, `src/middleware.ts`, `src/lib/access/*`.
- Tests: Vitest and Playwright files under `src/**/*.test.ts` and `e2e/`.

## Mandatory / core requirements

| Requirement | Existing implementation | Status | Evidence | Required action |
|---|---|---|---|---|
| Reliable scheduling | Deterministic day-level engine (`generateRoster`, `revalidateRoster`) with mandatory constraint checks, coverage checks, invalid status on unresolved conflicts. | Partially complete | `src/lib/scheduling/generator.ts`, `constraints.ts`, `generator.test.ts`, `seed-integration.test.ts`, roster actions/UI. | Add/verify missing time-aware constraints if required by assessment; strengthen lifecycle/versioning/concurrency and integration coverage. |
| Accurate staffing coverage | Coverage evaluated per process/date against `CoverageRequirement.minEmployees`; conflicts include required/available counts; revalidation recalculates coverage. | Partially complete | `constraints.ts#getCoverageRequirementForDate`, `generator.ts`, roster conflicts UI/actions. | Ensure coverage is computed from real requirements/assignments in all views/exports; add date-specific operational coverage reporting where needed. |
| Clear conflict detection | Conflicts include date/brand/process/employee/reason/severity/status/required/available/suggestions; invalid roster on unresolved conflicts. | Complete (core) | `SchedulingConflict` in `types.ts`, `generator.ts`, `revalidateRoster`, roster UI/conflicts tab. | Improve explainability for exclusion reasons/backup recommendations and lifecycle states. |
| Employee/Brand/Process/Pod relationships modeled | Prisma models and assignment tables exist: Brand, Process, Pod, Employee, EmployeeBrandAssignment, EmployeeProcessAssignment, EmployeePod, Pod.leadEmployeeId. | Complete (core model) | `prisma/schema.prisma`. | Confirm DB constraints/policies for primary pod and any missing relationship invariants; validate all relationships server-side everywhere. |
| Brand has multiple Processes/Pods | Supported by schema and UI/actions. | Complete | `Process.brandId`, `Pod.brandId`, brand/profile actions. | Keep validation and UX clear. |
| Pod belongs to one Brand | Supported by schema (`Pod.brandId`). | Complete | `prisma/schema.prisma`. | Ensure all actions enforce brand consistency. |
| Each employee has one primary Pod at a time | App-enforced in actions/UI; schema allows historical/multiple rows, no active-primary DB unique constraint. | Partially complete | `docs/BACKEND_AUDIT.md`, pod/employee actions (inspect needed for full guarantee). | Add stronger DB/invariant enforcement or explicit documented constraint; add tests. |
| Pod can support multiple Processes belonging to its Brand | Not modeled as explicit PodProcess support table; process eligibility is assignment-based. | Partially complete | Schema lacks PodProcess support relation; scheduling uses brand/process assignments. | Clarify/implement explicit Pod-Process support model if required by assessment; avoid conflating pod membership with process eligibility. |
| Process eligibility independent of Pod membership | Process eligibility modeled via `EmployeeProcessAssignment`; pod membership separate. | Complete | `schema.prisma`, `constraints.ts`. | Add explicit tests and UI clarity. |
| Eligibility different from availability; availability different from allocation | Modeled separately: assignments, availability/weekly off/leave/comp-off, roster assignments. | Complete | Schema + scheduling constraints. | Keep terminology clear in UI/docs. |
| Server-side validation of relationships | Zod used in validators/actions in many places; server actions enforce checks. Coverage not uniform across every action. | Partially complete | `src/lib/validators.ts`, action files. | Audit all server actions/routes for Zod + invariant validation. |
| Different Brand/Process operating schedules | WorkingRule supports day-of-week, start/end time fields, effective dates; process operating days enforced at day level. | Partially complete | `WorkingRule` in schema; `isProcessOperatingOnDate` checks day/holiday only. | Enforce operating hours/time windows/overnight if required; reject invalid schedules; add tests. |
| Non-operating days do not require staffing | Generator skips non-operating processes/dates. | Complete (day-level) | `generator.ts`, `constraints.ts`. | Add time-window-aware behavior if time model adopted. |
| Staffing requirements configurable per operating day | CoverageRequirement supports dayOfWeek/date/process/brand min/max/isActive. | Complete | `schema.prisma`, `constraints.ts`, brand/process actions. | Verify UI exposes all needed cases and validates inputs. |
| Invalid schedules rejected | Some validation exists; full schedule validation (overlaps, overnight, start/end) not fully audited. | Partially complete | Validators/actions; schema has start/end but engine ignores. | Add comprehensive schedule validation and tests. |
| Single-resource brand handling | Engine is generic by coverage/eligibility; seed/tests/scenarios cover NovaCare single-resource unavailability. | Complete (core day-level) | `generator.test.ts`, `whatif.test.ts`, `seed-integration.test.ts`, scenario presets. | Add explicit automated case for "one employee manages all processes for brand, unavailable on required day" with affected-process reporting. |
| Multi-resource brand handling | Supported; OrbitMart covered scenario/tests exist. | Complete (core day-level) | Tests/scenarios. | Add workload/fairness/balancing assertions. |
| Scheduler expands period into operating-day requirements | Month date keys iterated; operating day check per process/date. | Complete (day-level) | `getMonthDateKeys`, `generator.ts`. | Extend for time slots only if model supports. |
| Mandatory constraint checks in scheduler | Checks active employee, brand/process assignment, working day/holiday, weekly off, approved leave, comp-off, availability, same-day double booking, coverage. | Partially complete | `constraints.ts`, `generator.ts`. | Add minimum rest, operating hours/time overlap, inactive/eligibility edge cases, explicit pending-leave rule tests. |
| Conflict handling policy (detect, explain, prevent silent conflicts, override with reason/audit) | Conflicts detected; manual override requires explicit flag/reason and logs audit/notes; unresolved conflicts make roster invalid. | Partially complete | `rosters.ts`, `generator.ts`, audit logs. | Standardize override records, visibility of acknowledged exceptions in validation results, and override eligibility rules. |
| Minimum rest (default 11h, configurable, validate consecutive assignments) | Not implemented in day-level model/engine. | Missing | `docs/SCHEDULING_LOGIC.md` known limitations; no min-rest fields/checks in scheduling code. | Design minimal schema/config change if implementing; otherwise document clearly as unsupported and do not claim. |
| Insufficient staffing reported honestly | Required/available counts and unresolved conflicts reported; status INVALID. | Complete (core) | `generator.ts`, conflicts. | Add "why excluded" detail and backup recommendations in UI/reporting. |
| Roster validation/coverage workflow | `revalidateRoster` checks assignments and coverage; publish/status controls exist. | Partially complete | `generator.ts`, `rosters.ts`. | Add explicit validation result model/states, publish guards, acknowledged-exception separation, and tests. |
| Errors/warnings/acknowledged exceptions separation | Conflict severity/status exist (CRITICAL/WARNING, UNRESOLVED/RESOLVED/ACKNOWLEDGED); not fully surfaced as validation workflow. | Partially complete | Schema/types/UI partially. | Make separation explicit in validation API/UI and publish rules. |
| Employee unavailability/regeneration after roster generated | Manual revalidation/regeneration exists; scenarios can simulate. No controlled automatic regeneration workflow preserving published history. | Partially complete | `rosters.ts`, `scenarios.ts`. | Implement safe impact detection/proposed draft revision workflow; never silently overwrite published roster. |

## Optional features (assessment-listed)

| Requirement | Existing implementation | Status | Evidence | Required action |
|---|---|---|---|---|
| Fair distribution of weekly offs | Weekly offs modeled; no fairness optimization across periods. | Missing / Optional and deferred | Schema has WeeklyOff; generator has no fairness objective. | Only implement if core cases pass; keep explainable and non-overriding. |
| Preference-based scheduling | Preference weight used as soft tie-breaker in generator. | Partially complete | `preferenceScore` in `generator.ts`, `EmployeeProcessAssignment.preferenceWeight`. | Expose/verify in UI and add tests proving hard constraints win. |
| Automatic roster regeneration after approved leave/availability changes | No automatic detection/regeneration workflow; manual regenerate/revalidate exists. | Missing / Optional and deferred | Actions lack trigger/workflow. | Implement as controlled draft revision proposal with manager review. |
| Backup resource recommendations | Conflict suggestions are generic strings; no ranked backup candidate engine. | Missing / Optional and deferred | `generator.ts` suggestions. | Add explainable candidate ranking based on eligibility/availability/conflicts/load. |
| Comparison of alternative roster plans | Scenario engine compares baseline vs scenario; UI exists. | Partially complete | `src/lib/scenarios/whatif.ts`, `scenarios.ts`, scenario pages. | Improve comparison metrics/history/isolation evidence. |
| Approval workflows for Pod Leads and Operations Managers | Basic roster status controls; no full approval workflow. | Missing / Optional and deferred | README limitations. | Defer unless core complete; otherwise document. |
| Notifications when published rosters change | Not implemented. | Missing / Optional and deferred | No notification system. | Defer. |
| CSV, Excel, or Google Sheets exports | CSV export exists; Excel/Sheets not implemented. | Partially complete | `src/app/api/rosters/[id]/export/route.ts`, README. | Keep CSV reliable; label others unsupported. |
| AI-assisted conflict explanations | Not implemented. | Missing / Optional and deferred | None. | Defer; avoid unnecessary AI. |
| Dynamic addition of Brands, Pods, and Processes | Supported through management/onboarding actions/UI. | Complete | Brand/pod/process actions and pages. | Verify server validation and permissions. |

## Deployment / submission requirements

| Requirement | Existing implementation | Status | Evidence | Required action |
|---|---|---|---|---|
| Publicly accessible application URL | Not deployed. | Blocked by external configuration | `docs/DEPLOYMENT_READINESS.md`. | Setup Supabase+Vercel Preview/Prod with human approval; verify URL. |
| GitHub repository | Local git repo exists; no remote configured. | Partially complete | `git remote -v` empty; workspace has git history/state. | Create/push to GitHub remote when user provides/approves. |
| 3â€“5 minute demo video | No video artifact in repo. | Missing | No video file; docs can provide script. | Create `docs/DEMO_SCRIPT.md`; user records actual video. |
| Short approach note | `docs/APPROACH.md` exists but needs assessment-specific update. | Partially complete | `docs/APPROACH.md`. | Update for DataStraw submission with trade-offs/limitations. |
| Accessible LinkedIn profile link | Not present; user-specific. | Blocked by external configuration | Not in repo. | User must provide; do not invent. |
| Eight reasoning questions answered in README | README has section 19 "Assessment Reasoning Questions" with 8 answers. | Partially complete | `README.md`. | Rename/align to requested "How We Approached the Problem" and ensure evidence-based accuracy. |
| Submission email with app/repo/LinkedIn links | Not prepared. | Missing | None. | Draft email; do not send without explicit authorization. |
| `.env.example` | Present and updated for deployment/auth vars. | Complete | `.env.example`. | Keep placeholders safe. |

## High-priority gaps (engineering)

1. **Time-aware scheduling gap**: schema stores start/end times but engine is day-level; operating-hour/overnight/min-rest/overlap-by-time not enforced.
2. **Minimum rest**: not implemented/configurable; cannot claim compliance.
3. **Primary pod DB invariant**: app-enforced only.
4. **Validation lifecycle**: no explicit Validated/Archived states or validation result model; publish guards limited.
5. **Controlled regeneration workflow**: no automatic impact detection + draft revision + manager review flow.
6. **Backup recommendations**: generic suggestions only.
7. **Test matrix gaps**: missing many required cases listed by assessment prompt (time overlap, min rest, pending leave, inactive exclusion assertions in integration, regeneration, scenario comparison, published roster protection, etc., depending on supported model).
8. **Deployment verification**: Supabase/Vercel not connected; no public URL.

## External blockers

- No Supabase project/credentials/CLI access.
- No Vercel project/credentials/CLI access.
- No explicit human approval for live migrations or production deployment.
- No public GitHub remote confirmed.
- No LinkedIn URL provided.
- No recorded demo video.
- Original/complete DataStraw assessment document not found in repo; supplied prompt requirements treated as authoritative for provided sections.
## Phase 2 update (2026-11-27) — Core Scheduling Reliability and Correctness

### Tests added
- src/lib/scheduling/compliance.test.ts (18 tests): covers single-resource available/unavailable, multi-resource adequate staffing, different operating schedules across brands/processes, multi-process eligibility without double-booking, unavailability, approved leave, pending leave not treated as approved, inactive exclusion, weekly-off restriction, same-day double-booking prevention, revalidation conflicts, insufficient workforce/unfilled requirements, backup suggestion explanations, scenario delta isolation smoke, eligible-candidate exclusion reasons.
- src/lib/actions/rosters.safeguards.test.ts (7 tests): published roster protection (regenerate/revalidate/add/delete blocked), override reason required, publish revalidation blocks unresolved conflicts, override creates OVERRIDE audit record.

### Defects fixed / safeguards added
- **Generator understaffing suggestions improved**: conflicts now include explainable exclusion summaries and explicitly label "potential if reassigned" candidates as not currently eligible; no fabricated assignments.
- **Published roster mutation protection**: egenerateRoster, evalidateRosterAction, ddManualAssignment, deleteAssignment now block when roster status is PUBLISHED.
- **Publish safeguard strengthened**: setRosterStatus(PUBLISHED) now revalidates against current scheduler input and blocks publish when revalidation returns INVALID/unresolved conflicts.
- **Regression fixed during Phase 2**: an initial suggestion refactor accidentally omitted easonsByEmployee in generator; caught by new tests and fixed before final verification.

### Verification (actual)
- 
pm run typecheck — PASS
- 
pm run lint — PASS (0 errors, 0 warnings after cleanup)
- 
pm test — PASS (14 files, 75 tests)
- 
pm run build — PASS (middleware deprecation warning remains)

### Remaining unsupported / incomplete
- Time-aware hourly/overnight scheduling and minimum-rest enforcement remain unsupported (day-level engine).
- Safe regeneration as "proposed draft revision workflow" is only partially addressed by publish/mutation guards and manual regenerate; no full impact-detection + draft revision proposal UI/workflow.
- Backup recommendations are explainable conflict suggestions/candidate exclusion reasons, not a dedicated ranked backup recommendation UI/workflow.
- Scenario comparison UI/metrics exist but were not expanded in this phase; engine-level delta smoke covered.
- Some requested 20-case coverage is at engine/safeguard unit level, not full DB/integration/E2E workflow coverage.

## Phase 2.5 update (2026-11-27) — Integration and End-to-End Verification (partial)

### Workspace reconciliation
- Git: master branch, no commits yet, no remote configured, all files currently untracked (git ls-files count 0). .gitignore excludes .env* (except .env.example), .vercel, 
ode_modules, .next, test artifacts - appropriate; but repository still needs initial commit/remote setup with careful secret review.
- Proxy/middleware: src/proxy.ts present; src/middleware.ts absent. Next.js build reports ƒ Proxy (Middleware). Route protection/public exclusions preserved in proxy.
- Prisma: 5 migrations present including 20261127000000_rate_limit; local docker Postgres (podwise-postgres, postgres:16, localhost:5432) was running. prisma migrate deploy applied pending ate_limit migration successfully. DB contained seeded December 2026 roster.
- Auth config: Auth.js v5 Credentials + JWT sessions; PODWISE_AUTH_MODE defaults to open unless enforced.

### Verification executed (local)
- 
px prisma migrate deploy — PASS (applied 20261127000000_rate_limit to local dev DB).
- 
pm run db:generate — PASS (previous run in session; no schema change since).
- 
pm run typecheck — PASS.
- 
pm run lint — PASS.
- 
pm test — PASS (14 files, 75 tests).
- 
pm run build — PASS.
- 
pm run test:e2e / 
px playwright test — PASS (5 tests passed, 18.9s, local dev server, existing local Postgres with seeded data).

### Not fully completed (Phase 2.5 gaps)
- Disposable isolated DB created specifically for test run: used existing local docker Postgres (podwise-postgres) with seeded dev data; no destructive reset performed. E2E ran read-mostly smoke tests.
- DB-backed scheduling integration tests covering all 20 requested cases against real DB: not added in this pass (engine/safeguard unit coverage exists; DB integration coverage still limited).
- Auth/RBAC E2E in PODWISE_AUTH_MODE=enforced: not executed (requires test accounts/credentials/setup). Existing smoke E2E ran in default/open dev mode.
- Concurrency/stale publish/duplicate submission tests: not implemented.
- Full browser-level verification beyond existing 5 smoke tests: not expanded.

### Deployment/readiness impact
- Local verification baseline improved (E2E smoke passes). Still **Blocked** for public production deployment: no Supabase/Vercel access, no staging/preview deployment, no enforced-auth deployment verification, no public URL, no human approval for live migration/deploy.

## Phase 2.5 verification update (2026-11-27, continued)

### Additional verification completed
- **Disposable DB integration tests**: added src/lib/scheduling/db-integration.test.ts using src/lib/test-utils/disposable-db.ts. Each run creates a unique Postgres database on local docker Postgres, applies Prisma migrations via prisma migrate deploy, runs real DB-backed scheduling/persistence checks, and drops the database. Covered (real DB): single-resource available/unavailable, multi-resource/different brand & process schedules, eligibility, approved/pending leave, inactive exclusion, weekly-off, insufficient staffing, conflicting assignments, override/audit persistence, backup coverage, regeneration manual-preservation simulation, publish-time revalidation against current data (INVALID after leave change), published status state, scenario isolation smoke.
- **Enforced-auth Playwright E2E**: added playwright.enforced.config.ts, scripts/setup-e2e-enforced.mjs, scripts/cleanup-e2e-enforced.mjs, e2e/enforced-auth.spec.ts. Ran against disposable DB with PODWISE_AUTH_MODE=enforced. PASS (6 tests): unauthenticated redirect to login, unauthenticated protected API 401 (health remains public), inactive user rejected, admin login/dashboard/logout, viewer login/read-only smoke, manager login/core page access.
- **Full Vitest suite**: PASS (**15 files, 81 tests**), including disposable DB integration test.
- **Playwright smoke (default dev mode)**: PASS (5 tests) - previously verified.
- **Playwright enforced-auth**: PASS (6 tests) - verified this pass.

### Still not fully complete
- Not all 20 requested Phase 2.5 cases are separate DB-backed action-level integration tests; coverage is grouped and engine/persistence-focused, with action safeguards covered by mock tests.
- No concurrency/stale-publish/duplicate-submission stress tests were added; publish revalidation is present but full transactional race hardening is not proven under concurrent load.
- E2E does not yet cover every RBAC mutation (unauthorized publish/override/export rejection as enforced browser flows) beyond API 401/role smoke; server-side guards exist and unit-tested.
- Disposable DB tests depend on local Postgres availability; they create/drop temp DBs and should not run against production.

### Verdict impact
- Local code/test confidence improved. Public production submission remains **Blocked** by missing Supabase/Vercel access, no staging/production deploy verification, no public URL, and missing human approval for live migration/deploy.
