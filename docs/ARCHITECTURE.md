# Architecture

## Status

Phase 0-8 core implemented. App includes deterministic scheduling engine, DB-backed management/roster flows, audit history, DB-backed what-if scenarios, health endpoint, Docker/CI/e2e scaffolding. Public deployment not executed in this environment.

## Overview

Podwise is a full-stack Next.js App Router application. It separates UI, server actions/data access, and pure deterministic domain logic.

## Structure

```text
src/
  app/
    (app)/
      dashboard/
      employees/
      brands/
        new/
        [id]/
      pods/
      rosters/
        [id]/
      scenarios/
    api/
      health/route.ts
  components/
    ui/
    app-nav.tsx
  lib/
    actions/            # Server actions (Prisma + Zod + audit)
      rosters.ts
      scenarios.ts
      ...
    scheduling/         # Pure deterministic scheduling engine
      generator.ts
      constraints.ts
      date-utils.ts
      types.ts
    scenarios/          # Pure what-if clone/mutation/delta
      whatif.ts
    validators.ts
    prisma.ts
prisma/
  schema.prisma
  migrations/
  seed.ts
  seed-data.ts
e2e/
  smoke.spec.ts
docs/
.github/workflows/ci.yml
docker-compose.yml
playwright.config.ts
```

## Design Principles

- **Deterministic scheduling**: pure/testable domain logic; no LLM in final scheduling decisions.
- **Explicit constraints**: mandatory vs soft preferences separated.
- **No silent invalid rosters**: conflicts/status returned explicitly and persisted.
- **Auditability**: roster mutations/status/scenario persist actions logged to `AuditLog`.
- **Safe scenarios**: what-if runs on live DB input cloned in memory; live data mutated only by explicit persist action.
- **Server-side validation**: Zod schemas in actions; Prisma constraints in DB.

## Key Flows

### Roster generation/editing
1. Server action loads scheduler input from Prisma (`buildSchedulerInput`).
2. Pure engine generates/revalidates assignments and conflicts.
3. Action persists `Roster`, `RosterAssignment`, `RosterConflict`, updates status.
4. Audit log records action before/after summary.
5. UI revalidates paths and displays heatmap/views/conflicts/history.

### Manual assignment override
- `getEligibleCandidates()` evaluates eligibility through the same engine constraints.
- Ineligible manual add requires explicit override flag; action stores `MANAGER_OVERRIDE` note and logs `OVERRIDE`.

### What-if scenarios
- `getScenarioContext` / `runWhatIfScenario` load live DB input.
- `src/lib/scenarios/whatif.ts` clones input, applies mutation, runs engine, computes delta.
- `persistScenarioAsDraftRoster` explicitly creates a DRAFT roster from scenario result; logs `SCENARIO_PERSIST`.

## Operational Hardening

- `/api/health` performs DB `SELECT 1`.
- Docker Compose provides local Postgres.
- GitHub Actions CI runs Prisma deploy/seed, typecheck, lint, unit tests, build, Playwright e2e.
- Playwright smoke tests cover health, dashboard, employees, rosters, scenarios.