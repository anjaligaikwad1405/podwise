# Podwise Backend Audit

**Date:** 2026-11-26  
**Workspace:** `C:\Users\ANJALI\Desktop\Podwise`  
**Auditor:** OpenCode (Big Pickle)

## Executive Summary

Podwise has a working Next.js/TypeScript/Prisma/PostgreSQL foundation with a deterministic day-level scheduling engine, server actions, roster/scenario flows, audit logging, and tests. The backend is **not yet a complete assessment-compliant operational scheduling system**. The largest gaps are: no authentication/authorization enforcement, no DataStraw assessment document in-repo for traceability, missing scheduling constraints required by the prompt (configurable minimum rest, hour-aware/overnight/time-range validation in engine, explicit emergency-leave workflow), incomplete roster lifecycle/versioning/validation semantics, scenario domain modeled as in-memory runs rather than persisted scenario entities/simulation history, and several data-integrity/transaction/concurrency gaps.

This audit was performed by static inspection of code, schema, migrations, tests, docs, and local command results. No destructive DB commands were run.

## 1. Project Inspection

### Stack (verified)
- **Framework:** Next.js 16.4.6 App Router, React 19.3.0, TypeScript 5 (`package.json`)
- **DB/ORM:** PostgreSQL + Prisma 6 (`prisma/schema.prisma`, `prisma/migrations/*`)
- **Validation:** Zod
- **Testing:** Vitest, Testing Library, Playwright configured
- **Styling/UI:** Tailwind 4, lucide-react
- **Date utils:** date-fns
- **Docker:** `docker-compose.yml` provides local Postgres 16
- **CI:** `.github/workflows/ci.yml` installs, Prisma generate/deploy/seed, typecheck, lint, test, build, Playwright e2e

### Structure (verified)
- `src/app` - App Router pages, layouts, health API, roster export API
- `src/lib/actions` - server actions: `employees.ts`, `brands.ts`, `pods.ts`, `rosters.ts`, `scenarios.ts`, `onboarding.ts`
- `src/lib/scheduling` - pure deterministic engine (`generator.ts`, `constraints.ts`, `date-utils.ts`, `types.ts`)
- `src/lib/scenarios` - in-memory what-if clone/mutate/diff/run
- `src/lib/validators.ts` - Zod schemas
- `prisma` - schema, 3 migrations, deterministic seed
- `e2e` - Playwright smoke tests
- `docs` - README-adjacent docs, assumptions, approach, data model

### Existing interfaces
- **API routes:** `GET /api/health`, `GET /api/rosters/[id]/export`
- **Server actions:** all mutations/queries in `src/lib/actions/*` (`"use server"`). No REST CRUD API layer for most domains.
- **Auth:** none found. No middleware, no auth provider, no user/role/session model in Prisma schema.

### Commands run (this audit)
- `npm run typecheck` - PASS
- `npm run lint` - PASS
- `npm test` - PASS (7 files, 30 tests)
- `npm run build` - not run in this audit pass (CI configured; previous local claims not reverified here)
- Playwright e2e - not run

## 2. DataStraw Assessment Requirements Inspection

### Assessment document status
**No DataStraw technical assessment document/brief/requirements file was found in the repository.** Searches for `*assessment*`, `*datastraw*`, `*brief*`, `*requirement*`, and PDF/DOCX files returned no assessment artifact (only node_modules icon filenames matched "briefcase").

**Impact:** Exact requirement-by-requirement compliance against the original assessment cannot be certified. The compliance matrix below maps the requirements explicitly stated in this task prompt and observable repo/docs claims; items requiring the original assessment text are marked **Unknown / Assessment doc missing**.

## 3. Compliance Matrix (Prompt Requirements)

| Requirement | Existing implementation | Status | Required action |
|---|---|---|---|
| Inspect project/stack/schema/actions/scheduling/scenarios/validation/audit/tests/seed/docker/env | Inspected codebase, schema, migrations, actions, engine, tests, docs, docker, env example | Complete (for audit pass) | Keep audit artifact updated as fixes land |
| Inspect original DataStraw assessment document and extract backend requirements | No assessment doc found in repo | Missing | Obtain/add assessment document; re-run compliance mapping against exact text |
| Users and roles / authN | No user/session/role model, no auth middleware, no server-side identity checks | Missing | Add minimal auth foundation or integrate existing provider; enforce authenticated identity server-side; do not add second system |
| RBAC / least-privilege authorization on server | No permission checks in server actions/API routes | Missing | Define permission map; enforce in server actions, route handlers, and sensitive UI flows |
| Validate all request inputs | Zod used in many actions; roster/scenario actions have manual parsing and inconsistent validation; export route lacks authz | Partial | Add Zod schemas for all action inputs; centralize parsing/validation; validate route params/query |
| Prevent unauthorized cross-brand/user data access | No authz; actions accept raw IDs | Missing | Add authz + ownership/scope checks once identity model exists |
| Prevent mass assignment of protected fields | Prisma data objects mostly explicit; no role-based field protection | Partial | Add DTO/allowlists per role; reject protected fields |
| Safe DB queries / no secrets in client | Prisma parameterized queries used; health endpoint leaks internal error message | Partial | Sanitize health/error responses; review logs/errors; keep secrets server-only |
| Protect important operations against duplicate submissions | Some unique DB constraints exist; no idempotency keys/request dedupe for mutations | Partial | Add idempotency/concurrency guards for generate/publish/apply/transfer/bulk ops |
| Rate limiting for sensitive endpoints | None observed | Missing | Add rate limiting/middleware for sensitive routes/actions where deployment supports it |
| Employee CRUD/profile/activation/search/filter/sort/pagination/detail | Implemented in actions/UI; server-side pagination/filtering present in directory pages (needs verification for all) | Partial | Verify all query paths are server-side and authorized; add API coverage if required |
| Employee bulk ops with transaction handling and partial failures | Bulk deactivate/assign implemented; loops with per-item writes, partial failure reporting limited | Partial | Use transactions/batch strategies where appropriate; return per-item success/failure consistently |
| Employee CSV export | Implemented (UI/export paths present; verify) | Partial | Verify server-side CSV export, escaping, authorization, filters |
| Employee Brand assignments / primary pod / process eligibility / availability / leave mgmt | Implemented; process eligibility in brands/actions enforces active brand assignment in key paths | Partial | Ensure all paths enforce rules (employees actions also upsert brand assignment on process assign); add leave approval workflow and audit |
| Employee deactivation excludes from normal roster generation | `Employee.status` checked in scheduling constraints | Complete | Add integration coverage and ensure future-roster impact surfaced consistently |
| Historical assignments preserved on transfer | EmployeePod memberships deactivated, not deleted; roster assignments preserved | Partial | Verify all transfer/remove flows never delete historical roster records; add tests |
| Single primary pod at a time | Enforced in app/server actions; no DB unique active constraint | Partial | Add DB-level enforcement (partial unique index/constraint strategy) via migration; keep app checks |
| Brand CRUD/activation/directory/details/assignments/process mgmt/pods/metrics | Implemented in brands module | Partial | Verify metrics are real-time/invalidated; add authorization and transactional safeguards |
| Brand health uses actual data and transparent consistent calculation | `src/lib/brands/health.ts` computes structural health from real data; not persisted as authoritative stale field | Partial | Document formula; ensure invalidation on relevant mutations; include date-specific availability caveats clearly |
| Process supports basic details/status/brand/operating days/hours/eligibility/daily staffing | Schema/UI/actions support; working rules and coverage requirements exist | Partial | Add API/service coverage, validation, overnight handling decision, timezone-aware operating day evaluation |
| Process operating schedules validated; non-operating days require no staffing | WorkingRule validation rejects overnight and invalid same-time; scheduling checks operating day | Partial | Add effectiveFrom/effectiveTo overlap prevention; timezone/business-day semantics; overnight support or explicit rejection everywhere |
| Daily staffing requirements per operating day, dynamic in scheduler | CoverageRequirement used dynamically by generator | Complete | Add validation ensuring requirements align with operating days/process/brand |
| Two-stage process eligibility (brand then process) | Enforced in brands process assignment/toggle and bulk process assign in employees | Complete | Audit all assignment code paths and UI; add tests for bypass attempts |
| Pod CRUD/details/membership/transfer/supported process mgmt/operational info | Implemented; supported processes derived, not persisted | Partial | Add persisted PodProcess if required; enforce transfer constraints transactionally; add audit/history |
| Pod mandatory rules (one brand, many employees, one primary pod, supports multiple processes, membership != eligibility) | Mostly enforced by app; schema allows nullable brandId; no PodProcess relation | Partial | Migration for non-null brandId where safe; add PodProcess or explicit supported-process model; DB constraint for primary pod |
| Pod transfer transaction: validate dest, brand compatibility, no duplicate primary, consistent update, preserve history, audit | `transferPodMember` in pods actions appears to handle; needs transaction/locking review | Partial | Wrap in serializable/transactional flow; add audit event details and tests |
| Availability and leave management | Availability/weekly off/leave/comp-off CRUD exists; leave approval/rejection workflow incomplete | Partial | Add leave approve/reject transitions, actor, timestamps, audit; distinguish pending vs approved in UI/actions |
| Pending leave must not be treated as approved leave | Scheduling constraints count `APPROVED` only (`constraints.ts`) | Complete | Add tests and ensure UI labels/metrics separate pending/approved |
| Approved leave/unavailable/inactive/not brand-assigned/not eligible excluded from scheduling | Enforced in `constraints.ts`/generator | Complete | Add rest-hours/operating-hours/time-window constraints as required |
| Emergency leave exception workflow | Manual override exists for manual assignment with reason/audit; no dedicated emergency leave exception entity/workflow | Partial | Implement explicit controlled exception workflow with affected assignment linkage and audit; do not silently schedule on approved leave |
| Scheduling engine as central domain service, no frontend dependency | `src/lib/scheduling` is pure; server actions call it | Complete | Maintain boundary; add service-layer wrappers for validation/persistence |
| Scheduling inputs validated before generation | Month/year validated in actions; deeper domain validation limited | Partial | Add domain input validation (date ranges, process belongs to brand, rule completeness, coverage sanity) |
| Operating hours assignments must fall within process operating hours | Not enforced at day-level assignment engine; hours stored/validated in config only | Missing/Partial | Introduce time-aware assignment model or explicitly document unsupported; enforce if schema supports |
| Daily staffing satisfies process-specific minimum staffing where possible | Generator checks coverage requirements | Complete | Add understaffing reporting quality and tests across edge cases |
| Cross-process conflicts never silently ignored | Generator/revalidate detect same-day double-booking; manual override can bypass but conflict becomes visible after revalidation | Partial | Prevent silent overlap creation at commit time; require explicit override workflow and persist acknowledged exception records |
| Minimum rest configurable, default 11 hours, checked across processes/brands/roster boundaries | Not implemented | Missing | Add rest configuration model, time-aware assignment/shift data, enforcement in generator/revalidate/manual assignment APIs |
| Time handling: date boundaries, timezone, UTC, DST, consecutive assignments, overnight | Day-level UTC date keys only; overnight rejected in working rule validation | Partial | Define timezone policy; use proper datetime comparisons if time model added; document day-level limitation otherwise |
| Generation strategy explainable/deterministic | Deterministic sort/load/preference; no randomization | Complete | Preserve and document; add tests for determinism |
| Generation results structured (assignments, unfilled, coverage, excluded reasons, conflicts, rest violations, warnings, metadata) | Has assignments/conflicts/summary; lacks explicit unfilled requirements structure, rest violations, warnings/metadata richness | Partial | Extend result schema and persistence/API |
| Roster CRUD/lifecycle: create/retrieve/update/duplicate/generate/edit/validate/publish/history/archive/export | Many present; no explicit validate operation/state, no archive, no duplicate/versioning workflow, no publish-time validation snapshot enforcement | Partial | Add validate/archive/duplicate endpoints/actions; enforce lifecycle transitions and validation freshness |
| Manual assignment service validates status/brand/process/availability/leave/hours/overlap/rest/coverage impact | Partial: eligibility checked via candidates; override allows bypass; no hours/rest checks; no explicit coverage impact return | Partial | Centralize assignment validation service; return impact/conflicts; transactionally commit |
| Roster validation service reusable and classifies errors/warnings/acknowledged exceptions | Revalidate exists but no separate validation entity/state classification model; no acknowledged-exception persistence separate from conflict notes | Partial | Build validation service/result model; persist validation runs; distinguish errors/warnings/acknowledged exceptions |
| Publishing controlled; validate before publish; prevent stale validation; preserve published version; no silent mutation | Publish blocks unresolved conflicts/INVALID; no validation freshness token/version; no roster versioning; edits/revalidate can mutate published roster state | Missing/Partial | Add publish checks, validation snapshot/version, immutable published versions/revision workflow |
| Concurrency/transaction safety for simultaneous operations | Some transactions used; many multi-step flows not fully transactional; no optimistic concurrency/version checks | Partial | Add transactions, row/version checks, unique constraints, idempotency; revalidate before commit |
| Scenario data model: entities, config, simulation runs, results, baseline comparisons, review, apply | Scenario is in-memory mutation/run only; persist-as-draft creates roster; no Scenario/ScenarioRun entities | Missing | Add scenario models/migrations/services; persist configs/runs/results |
| Scenario isolation never mutates live operational data | In-memory clone/mutation avoids live mutation; persist creates draft roster explicitly | Complete (for current limited model) | Maintain isolation when adding persisted scenario entities |
| Scenario configuration supports workforce/staffing/operations changes scoped to scenario | Supports extra unavailability and inactive employees only | Partial | Extend config schema for staffing/hours/operating days/allocations within domain limits |
| Scenario simulation reuses authoritative scheduling engine | Uses `generateRoster` from same engine | Complete | Keep single engine; avoid divergent simulation logic |
| Scenario simulation persists each execution and result history; rerun preserves history | No persisted runs/history | Missing | Add ScenarioSimulationRun records and immutable result snapshots |
| Scenario comparison baseline vs simulated with deltas/improvements/regressions | In-memory delta implemented | Partial | Persist comparisons, add percent changes/risk classification where meaningful |
| Applying scenario controlled; never modify published directly; show changes; require auth; revalidate; create/update draft via explicit workflow; preserve history; transaction | Persist-as-draft exists but no apply-to-draft-from-existing workflow with diff preview/authorization/transactional versioning | Partial | Implement apply workflow with explicit target draft, preview, authz, revalidation, audit, transaction |
| Central audit infrastructure for required events; actor/action/entity/timestamp/before/after/reason/metadata | `AuditLog` exists and many actions log; actor is mostly `system`; no reason/metadata standard; roster-scoped only; not all required events covered | Partial | Expand audit schema/service conventions; capture actor identity from auth; add reason/metadata; log all required domain events |
| Audit records not silently editable through normal app operations | No update/delete actions exposed; DB-level immutability not enforced | Partial | Restrict DB access patterns; consider DB trigger/policy or append-only service discipline |
| Error handling/logging: structured errors, meaningful validation, proper HTTP status, no stack traces | Actions return `{ok:false,error}`; routes return JSON; health leaks error message; no structured error codes everywhere | Partial | Standardize error shape/codes; sanitize client errors; log server diagnostics |
| Frontend-backend integration for required modules | Most modules exist via server actions/pages; some required backend capabilities absent | Partial | Add missing backend services/endpoints and connect UI |
| Efficient queries, pagination, no N+1, indexes, no whole-table browser pagination | Some indexes exist; `buildSchedulerInput` loads whole tables; some pages may over-fetch | Partial | Scope scheduler queries, add pagination/filters/index review, optimize hot paths |
| Caching with invalidation on mutations | `revalidatePath` used; no explicit data cache strategy beyond Next defaults | Partial | Define cache/invalidation strategy; ensure metrics reflect mutations |
| Data consistency across modules after mutations | Many revalidatePath calls; some cross-module effects may be stale/missing | Partial | Audit mutation side effects; centralize invalidation/domain events |
| Tests: unit/integration/edge cases/quality checks | 30 Vitest tests pass; limited integration/edge-case coverage for required scenarios | Partial | Add required domain/integration/edge-case tests; run build/e2e where possible |
| No fake data/metrics/success; preserve working functionality | Mostly real DB data; some derived/limited metrics documented; health exposes raw error | Partial | Remove raw error leakage; keep limitations explicit |

## 4. Architectural Problems (Prioritized)

### Critical
1. **No authentication and no RBAC enforcement.** All server actions and routes are callable without identity/permission checks.
2. **No DataStraw assessment artifact in repo.** Compliance cannot be proven against the source assessment.
3. **Roster lifecycle incomplete for prompt requirements.** No persisted `VALIDATED`/`ARCHIVED` states, no validation-run model, publish does not enforce fresh validation snapshot/versioning.
4. **Published roster mutability/versioning gap.** Manual edits/revalidation can mutate assignments/conflicts and status for published rosters; no immutable published version/history model.
5. **Scenario domain incomplete.** No persisted Scenario/ScenarioRun/ScenarioResult entities, no simulation history, limited config surface.
6. **Scheduling constraints missing required capabilities.** Minimum rest (default 11h, configurable), hour-aware operating window enforcement, overnight/cross-day/time overlap checks, cross-roster-boundary rest checks not implemented.

### High
7. **Regenerate loses manual assignments.** `generateRoster()` builds fresh assignments; `persistSchedulerResult()` replaces all assignments with generated result. Manual assignments not regenerated were previously dropped. **Fixed in this pass:** regenerate now merges/preserves existing manual assignments and revalidates.
8. **Concurrency/race conditions.** Manual add/delete/revalidate/publish flows are multi-step and vulnerable to concurrent writes; no optimistic locking/version checks.
9. **Audit actor is mostly `system`.** No real user identity; audit events cannot satisfy accountability requirements.
10. **Scenario persist status mismatch.** `persistScenarioAsDraftRoster` previously created `DRAFT` then overwrote status with generated result status. **Fixed in this pass:** persisted roster remains `DRAFT`; computed status is recorded in audit metadata.
11. **Health endpoint leaks internal error messages.** Returns raw error string to client.

### Medium
12. **Whole-table scheduler input loading.** `buildSchedulerInput()` loads all employees/brands/processes/rules/assignments/availability/leaves/comp-offs; will not scale.
13. **Duplicate/inconsistent audit logging implementations.** `logAudit` duplicated in multiple action files with slightly different shapes.
14. **Insufficient server-side validation in roster actions.** Many roster actions parse FormData manually instead of Zod schemas.
15. **No rate limiting / abuse protection.** Sensitive endpoints/actions unprotected.
16. **Coverage/health are structural, not date-specific.** Documented, but prompt expects date-specific availability/leave consideration in operational calculations; needs careful product/technical boundary.

### Low
17. **UI/docs contain stale/overstated claims.** README claims some items complete that are partial against prompt.
18. **E2E not executed locally; build not rerun in this audit pass.** CI configured but local confidence incomplete.

## 5. Database/Domain Model Review

### Present and aligned
- Core entities exist: Employee, Brand, Process, Pod, EmployeePod, EmployeeBrandAssignment, EmployeeProcessAssignment, WorkingRule, EmployeeAvailability, WeeklyOff, PublicHoliday, LeaveRequest, CompOff, Roster, RosterAssignment, CoverageRequirement, RosterConflict, AuditLog.
- Useful constraints/indexes exist for many natural keys and lookups.
- Soft historical patterns used in some places (`INACTIVE`, `endDate`).

### Gaps vs prompt
- **Users/roles/permissions/sessions:** missing.
- **PodProcess/support relationship:** missing (derived from brand processes).
- **Operating schedules entity:** represented by `WorkingRule` day rows; acceptable if extended carefully.
- **Roster periods separate from rosters:** month/year on `Roster`; acceptable but limited for custom periods.
- **Roster validation results:** missing persisted model.
- **Override records:** only encoded in assignment notes + audit JSON; no structured override entity.
- **Scenarios/config/runs/results:** missing persisted models.
- **Roster archived/validated status:** missing from enum.
- **Employee primary pod DB constraint:** missing; app-enforced only.
- **Time-aware assignment model/rest config:** missing.

## 6. Security & Validation Findings

- No authentication/authorization. **Critical.**
- Server actions trust caller-provided IDs and perform privileged operations.
- No CSRF/rate-limit/idempotency strategy documented beyond Next server actions defaults.
- Health endpoint exposes internal error message.
- Roster export API has no authz and no audit.
- Zod coverage is decent in validators but not consistently used in all actions.
- Audit logs are best-effort and actor identity is not trustworthy.

## 7. Scheduling/Scenario Findings

- Deterministic day-level engine is clear and tested for core constraints.
- Enforces: active status, brand/process active assignment, working day, holiday, weekly off, approved leave, comp-off blocking, date-specific unavailability, same-day double booking, coverage minimums.
- Missing: minimum rest (11h default configurable), operating hour window enforcement during assignment, overnight support, time overlap by clock time, rest across roster boundaries, explicit unfilled requirement objects, warning/metadata richness.
- Manual override allows ineligible assignment with reason and audit - good direction, but override semantics need structured records and post-override validation classification.
- Revalidation rechecks assignments and coverage; does not check rest/time windows because model lacks them.
- Scenarios reuse same engine - good. Isolation by cloning - good. Persistence limited to draft roster; no scenario entities/history/rerun history.

## 8. Test/Quality Status

- `npm run typecheck`: PASS
- `npm run lint`: PASS
- `npm test`: PASS (7 files, 30 tests)
- Missing required tests from prompt: minimum rest, operating hours, overnight/cross-midnight (if supported), overlap by time, roster state transition validation/publish guards, scenario isolation persistence model, scenario rerun history, concurrency/conflicting updates, transaction failures, unauthorized override/publication, integration workflow #1-#20 as stated.

## 9. Prioritized Implementation Plan

### Stage A - Safety & integrity (immediate)
1. Add/repair audit report and explicit limitation documentation.
2. Fix scenario persist draft-status behavior or make semantics explicit.
3. Fix regenerate/manual-assignment preservation or require explicit confirmation; at minimum prevent silent data loss.
4. Sanitize health endpoint errors.
5. Add Zod validation to roster/scenario/server actions lacking it.
6. Add structured validation/publish guards and stale-validation checks where possible.

### Stage B - Domain model & migrations (careful, minimal)
1. Add `User`, `Role`/permission mapping, session/account or integrate existing auth.
2. Add roster lifecycle states needed (`VALIDATED`, `ARCHIVED`) and validation snapshot model.
3. Add scenario entities (`Scenario`, `ScenarioConfig`, `ScenarioRun`, `ScenarioResult`) and override/exception records.
4. Add minimum-rest config and time-aware assignment fields only if product/model supports; otherwise implement explicit unsupported guardrails.

### Stage C - Scheduling/roster correctness
1. Centralize assignment validation service.
2. Implement minimum rest checks where representable; otherwise block unsupported claims and add failing TODOs with clear errors.
3. Enforce publish/versioning/concurrency.
4. Improve generation result structure.

### Stage D - APIs/integration/tests
1. Add/normalize backend interfaces for required modules.
2. Add unit/integration/edge-case tests required by prompt.
3. Run typecheck/lint/tests/build/e2e and report honestly.

## 10. Immediate Fixes Applied in This Audit Pass

- Created this audit report (`docs/BACKEND_AUDIT.md`).
- Sanitized health endpoint error leakage: `src/app/api/health/route.ts` now logs server-side and returns generic DB unavailable message.
- Fixed scenario persist semantics: `src/lib/actions/scenarios.ts` `persistScenarioAsDraftRoster` now keeps persisted roster status as `DRAFT` (instead of overwriting with computed result status) and records `computedStatus` in audit.
- Fixed regenerate data-loss risk: `src/lib/actions/rosters.ts` `regenerateRoster` now preserves existing manual assignments, merges them with generated assignments, revalidates the merged set, and records `preservedManualAssignments` in audit.

## 11. Stage 2 Progress (Auth/RBAC foundation - partial)

### Implemented
- Added server-side RBAC foundation: `src/lib/auth/{types,permissions,session,index}.ts`.
  - Roles: `ADMIN`, `MANAGER`, `PLANNER`, `VIEWER`.
  - Permission map covers dashboard/employees/brands/pods/processes/staffing/rosters/scenarios/users/audit operations.
  - `getCurrentActor()` / `requirePermission()` provide a single server-side authorization choke point.
  - Default mode is backward-compatible local admin (`PODWISE_AUTH_MODE=open`/unset); `PODWISE_AUTH_MODE=enforced` requires actor cookie (`podwise_actor_role`) until real identity/session integration.
- Wired RBAC + auth error handling into **all roster actions** (`src/lib/actions/rosters.ts`) and **all scenario actions** (`src/lib/actions/scenarios.ts`).
- Added actor-aware audit metadata to roster/scenario audit logs; updated audit helper patterns in employees/brands/pods for backward-compatible actor capture.
- Added `.env.example` auth mode documentation.

### Not yet complete
- No real identity provider/login/session persistence/User DB model/migration yet.
- Not all server actions/routes have permission guards (brands/employees/pods/onboarding/export/health still need full coverage).
- No route/middleware-level auth enforcement; no UI role-aware controls tied to real sessions.
- No roster validation/versioning lifecycle migration, no persisted scenario entities/run history, no minimum-rest/time-aware scheduling model.

### Verification after Stage 2 changes
- `npm run typecheck` - PASS
- `npm run lint` - PASS
- `npm test` - PASS (7 files, 30 tests)

## 12. Known Limitations / Blockers

- Original DataStraw assessment document is missing from repo; exact compliance cannot be certified.
- No real auth identity provider/session model yet; RBAC foundation exists but enforced production auth integration is still required.
- Current schema is day-level; minimum rest/overnight/hourly overlap requirements from prompt are not fully representable without schema/product changes.
- Workspace has many uncommitted changes; care required to avoid regressions.

## 13. Recommendation

Do **not** do a blind rewrite. Implement in staged, reviewable slices: first integrity/security/validation fixes, then minimal schema migrations for lifecycle/scenario/audit/auth needs, then scheduling/validation/versioning hardening, then tests and frontend integration. Every remaining gap should be tracked in this report with file-level ownership.

## 14. Deployment Readiness Audit (Supabase + Vercel, 2026-11-27)

### Scope
- Inspected deployment-relevant code/config: `package.json`, `next.config.ts`, `prisma/schema.prisma`, migrations, `.env.example`, `.gitignore`, `docker-compose.yml`, `src/lib/prisma.ts`, `src/auth.ts`, `src/middleware.ts`, access controls, health route, CI workflow, seed/bootstrap scripts, and docs.
- No live Supabase/Vercel inspection, no live migration, and no deployment performed. No credentials were requested or exposed.

### Integration/config changes applied (local, safe)
- Added Prisma datasource `directUrl = env("DIRECT_URL")` for Supabase direct/session migrations while keeping pooled `DATABASE_URL` for runtime.
- Updated `src/lib/prisma.ts` to cache Prisma client in all environments for serverless connection safety.
- Updated `.env.example` with `DIRECT_URL`, Auth.js/Vercel env guidance, and `PODWISE_AUTH_MODE` notes.
- Updated `.github/workflows/ci.yml` with `DIRECT_URL`, `AUTH_SECRET`, and `PODWISE_AUTH_MODE`.
- Added deployment docs: `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT_READINESS.md`; updated `README.md`.

### Quality checks (local)
- `npm run db:generate` PASS
- `npm run typecheck` PASS
- `npm run lint` PASS
- `npm test` PASS (15 files, 81 tests)
- `npm run build` PASS (non-blocking warning: Next.js middleware convention deprecated; migrate to `proxy` separately)

### Deployment readiness findings

| Area | Status | Notes |
|---|---|---|
| Supabase project/link | Blocked | No Supabase project, credentials, or CLI access available. |
| Vercel project/link | Blocked | No `.vercel` link; Vercel CLI not detected; no env/deployment verification possible. |
| Prisma config | Partially ready | `directUrl` configured; pooling strategy documented but not verified against real Supabase. |
| Migration safety | Partially ready | Migration files reviewed by pattern scan: no `DROP/TRUNCATE/DELETE FROM` found. Live `prisma migrate status`/drift/backup checks not possible. |
| Env vars | Partially ready | Names documented; runtime values not configured in Vercel. `PODWISE_AUTH_MODE` must be `enforced` outside local dev. |
| Auth/RBAC | Partially ready | Auth.js + RBAC guards exist; no rate limiting/MFA/password reset; public production exposure blocked until enforced and verified. |
| Build/runtime | Partially ready | Local build passes; serverless Prisma singleton added; preview runtime not verified. |
| Seed data | Not production-safe | `prisma/seed.ts` deletes demo data and reseeds; never run against production. |
| Health/logging | Partially ready | `/api/health` is safe/generic; no external monitoring configured. |

### Deployment blockers
- No Supabase/Vercel access or linked projects.
- No explicit human approval for live migration or production deployment.
- No staging/preview deployment smoke tests.
- Auth hardening gaps for public production: enforce `PODWISE_AUTH_MODE`, rate limiting/abuse protection, and operational secret management.

### Verdict
**Blocked**. Repository is closer to preview readiness from a config/docs perspective, but cannot be declared Preview Ready or Production Ready without real Supabase/Vercel setup, enforced auth env configuration, reviewed staging migration, and verified preview deployment.

## 15. Phase 2B Security Hardening (2026-11-27)

### Seed safety
- `prisma/seed.ts` checks `NODE_ENV=production` before constructing Prisma or issuing database operations and throws an explicit refusal.
- Development seed behavior remains intact for local/test use.
- `scripts/bootstrap-admin.ts` is the separate explicit administrator provisioning path. It is idempotent for an existing active administrator and refuses to alter an existing non-administrator or reset an existing administrator password.

### Persistent rate limiting
- Added `RateLimitRecord` to Prisma/PostgreSQL.
- Login account and trusted proxy IP limits use atomic PostgreSQL upserts; roster publish, roster override, and scenario application use the same mechanism.
- Stored identifiers are SHA-256 hashed. Expired records are deleted during use.
- Arbitrary forwarded headers are ignored unless `RATE_LIMIT_TRUST_PROXY=true`.
- No third-party or process-local-only production dependency was introduced.

### Authentication and RBAC
- Non-development runtime fails closed unless `PODWISE_AUTH_MODE=enforced` and `AUTH_SECRET` are configured.
- Open/default-admin fallback is limited to `NODE_ENV=development`.
- Server actions and protected API routes independently require server-side sessions and permissions.
- JWT callback refreshes role/active status from PostgreSQL; disabled/inactive users are rejected.
- MFA, email verification, and password recovery remain intentionally unimplemented and should be explicitly assessed for the intended deployment model.

### Middleware migration
- Migrated `src/middleware.ts` to Next.js 16's supported `src/proxy.ts` convention.
- Public `/login`, `/api/auth`, and `/api/health` behavior and the existing matcher exclusions remain unchanged.
- Build verification reports Proxy without the middleware deprecation warning.

### Verification status
- Unit tests, lint, typecheck, and production build pass locally.
- Disposable PostgreSQL migrations and seed executed locally.
- One health E2E API smoke passed. Browser E2E is not yet complete until Chromium is installed and rerun.
- No Supabase or Vercel account/configuration or live database/deployment operation was performed.

### Phase 2B verdict
Repository-level Preview readiness has improved. The current verdict remains **Blocked for public Preview/Production** until staging infrastructure, real enforced environment variables, browser E2E, and human-approved migration/Preview verification are available.
