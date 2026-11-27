# Podwise Deployment Readiness Report

**Date:** 2026-11-27  
**Workspace:** `C:\Users\ANJALI\Desktop\Podwise`  
**Scope:** Supabase PostgreSQL + Vercel deployment readiness audit (no live deployment/migration performed)

## Executive verdict

**Final Deployment Verdict: Blocked**

Podwise is **not production-ready for a public live deployment** in this environment. Local code/config readiness improved (Prisma `directUrl`, serverless Prisma singleton, env templates, CI env alignment, deployment docs), and local quality checks pass. However, Supabase and Vercel are not linked/configured, no staging/preview deployment was executed, no live migration was reviewed/applied, and authentication must be explicitly enforced with production secrets before any public exposure. A protected preview deployment is the appropriate next step after manual infrastructure setup and human approval.

## Readiness matrix

| Area | Status | Evidence / Notes | Required action |
|---|---|---|---|
| Existing project inspection | Ready | Inspected `package.json`, `next.config.ts`, Prisma schema/migrations, env usage, Docker, auth, actions, API routes, health, CI, docs. | Keep docs updated as changes land. |
| Authentication implementation | Partially ready | Auth.js/NextAuth v5 Credentials + Prisma adapter + JWT sessions in `src/auth.ts`; login/logout/bootstrap flows exist. | Verify production secret/session behavior in deployed env; address limitations (rate limit/MFA/reset). |
| Server-side authorization | Partially ready | RBAC/permissions in `src/lib/access/*`; middleware protects pages/APIs; actions/routes guarded in inspected modules. | Confirm all sensitive routes/actions covered; set `PODWISE_AUTH_MODE=enforced` in preview/prod. |
| Database integrity | Partially ready | Prisma schema/migrations present; additive migration history; no destructive SQL found in existing migrations. No live Supabase schema/drift inspection possible. | Before any live migration: inspect target DB, migration history, drift, backups; use `prisma migrate deploy` only. |
| Prisma migration consistency | Partially ready | 4 migrations + lock present; CI uses `prisma migrate deploy`. No Supabase migration status checked. | Run `npx prisma migrate status` against staging target with approval. |
| Environment variable completeness | Partially ready | `.env.example` includes `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, optional `AUTH_URL`, `AUTH_TRUST_HOST`, `PODWISE_AUTH_MODE`, `NEXT_PUBLIC_APP_URL`. Code refs: `DATABASE_URL`, `DIRECT_URL` (schema), `NODE_ENV`, `PODWISE_AUTH_MODE`. Auth.js reads `AUTH_SECRET`/`AUTH_URL`/`AUTH_TRUST_HOST` by convention. | Configure real values in Vercel Preview/Production; never commit secrets. |
| Server-side secret handling | Ready (code/config) | No secrets committed; `.env*` ignored except `.env.example`; `.gitignore` ignores `.vercel`. Health endpoint returns generic error. | Verify Vercel env scopes and no secret logging in deployed runtime. |
| API error handling | Partially ready | Health endpoint sanitized; auth errors mapped in actions; not all APIs audited end-to-end. | Review API routes for consistent safe errors and logging. |
| Protected operations security | Partially ready | Middleware + action guards; export requires auth+permission. Open mode allows local fallback when not enforced. | Enforce auth in all non-local deployments; add rate limiting/abuse protection. |
| Production build | Ready (local) | `npm run build` passed locally after config changes. `next.config.ts` has `cacheComponents: true`; DB-backed pages expected to use `connection()` pattern. | Verify Vercel build with production env vars; confirm no build-time DB dependency. |
| Scheduling functionality | Ready (local tests) | Deterministic engine tests pass; no deployment changes to scheduling logic. | Smoke test in preview with staging DB. |
| Scenario functionality | Ready (local tests) | Scenario tests pass; persist semantics previously hardened. | Smoke test in preview. |
| Health checks | Partially ready | `/api/health` checks DB with `SELECT 1`, returns 503 on failure, generic error, logs server-side. | Verify in deployed environment; consider distinguishing degraded states if needed. |
| Logging | Partially ready | Console/server logs exist; audit logging present in key flows. No external monitoring configured. | Inspect Vercel runtime logs after preview deploy. |
| Performance / serverless safety | Partially ready | Prisma client singleton cached globally; `directUrl` added; no background job system. Long scheduling runs may hit request limits at scale. | Use Supabase pooler for `DATABASE_URL`; load-test/smoke test; document limits. |
| Deployment configuration | Partially ready | `.env.example`, `docs/DEPLOYMENT.md`, CI updated. No `.vercel`, `vercel.json`, Supabase config, or linked projects. | Manual Supabase/Vercel setup required. |

## Supabase PostgreSQL integration status

| Item | Status | Details |
|---|---|---|
| Supabase project | Blocked by missing external configuration | No Supabase project/credentials/CLI access in workspace. |
| Prisma datasource | Ready (code) | `prisma/schema.prisma` uses PostgreSQL with `url = env("DATABASE_URL")` and `directUrl = env("DIRECT_URL")`. |
| Connection pooling strategy | Partially ready | Documented: pooled `DATABASE_URL` for runtime, direct/session `DIRECT_URL` for migrations. Not verified against actual Supabase project. |
| Prisma Client serverless behavior | Ready (code) | `src/lib/prisma.ts` caches Prisma client in `globalThis` in all environments. |
| Migration history | Partially ready | Existing migrations: `20261125000000_init`, `20261125101218_employee_preference_weight`, `20261125105139_audit_log`, `20261126184610_auth_rbac`. No destructive SQL detected by pattern scan. Live history/drift unknown. |
| Migration safety procedure | Ready (docs/process) | `docs/DEPLOYMENT.md` requires human approval, backup, `prisma migrate status`, review, and `prisma migrate deploy` only. No dev/reset/push/db seed in prod. |
| Seed data safety | Not ready for production use | `prisma/seed.ts` cleans/deletes data and inserts demo records; it is appropriate for local/dev/staging only. No production guard. `package.json` exposes `db:seed`. |
| Live DB inspection/migration | Blocked | No credentials/access and no explicit human approval. |

## Vercel integration status

| Item | Status | Details |
|---|---|---|
| Vercel project link | Blocked by missing external configuration | No `.vercel` directory; `vercel` CLI not detected. |
| Build configuration | Ready (local/default) | Next.js auto-detect compatible; `postinstall`/`db:generate` runs `prisma generate`; build command `next build`. No custom `vercel.json` needed. |
| Env vars in Vercel | Blocked | Cannot inspect/configure without Vercel access. |
| Preview deployment | Blocked | No Vercel project/environment configured. |
| Production deployment | Blocked | No approval, no linked project, no verified preview, security/env blockers remain. |
| Runtime compatibility | Partially ready | Prisma singleton added; Auth.js JWT strategy; middleware present. Next.js 16.4.6 reports middleware deprecation warning ("use proxy instead") during build - non-blocking but should be tracked. |

## Security status

| Item | Status | Notes |
|---|---|---|
| Auth | Partially ready | Auth.js credentials provider, bcrypt hashes, JWT sessions (8h), DB role/active refresh in JWT callback. |
| Server-side authorization | Partially ready | Middleware route protection; RBAC permission checks in server actions; export route checks `rosters:view`. |
| Public exposure blocker | **Blocked for public production** | `PODWISE_AUTH_MODE=open` fallback must not be used in preview/production. Production secrets/envs must be set and verified. |
| Secret handling | Ready (repo) | `.env*` ignored; `.env.example` placeholders only; no secret values printed by audit. |
| DB credentials exposure | Ready (code) | Prisma used server-side only; no client DB access. |
| Rate limiting / abuse protection | Not ready | No rate limiting on login or sensitive endpoints/actions. |
| Session invalidation | Partially ready | JWT maxAge 8h; DB role/active refresh on token callback; no full server-side session revocation list. |
| Audit identity | Partially ready | Audit logging captures actor metadata in key flows; not exhaustive. |

## Quality checks (local, this workspace state)

| Check | Result | Notes |
|---|---|---|
| `npm run db:generate` | PASS | Prisma Client generated. |
| `npm run typecheck` | PASS | `tsc --noEmit`. |
| `npm run lint` | PASS | ESLint. |
| `npm test` | PASS | Vitest: 12 files, 50 tests passed. |
| `npm run build` | PASS | Next.js production build completed. Non-blocking warning: middleware convention deprecated in favor of `proxy`. |
| `npm run test:e2e` | PASS | 5/5 smoke tests passed against a disposable local PostgreSQL 16 database on port 5434; database container removed after the run. |
| Preview deployment smoke test | Blocked | No preview deployment. |
| Production smoke test | Blocked | No production deployment. |

## Outstanding blockers / issues

| Issue | Area | Why it matters | Required action |
|---|---|---|---|
| No Supabase project/credentials/CLI access | Database | Cannot verify connectivity, schema, drift, pooling, or run migrations. | Human provides access via secure dashboard/CLI; do not share secrets in chat. |
| No Vercel project/CLI/linkage | Hosting | Cannot configure env vars, preview, or production deployment. | Human links/creates Vercel project and grants CLI/dashboard access. |
| No explicit human approval for live migration/deploy | Process/safety | Production DB/app changes are high risk and explicitly restricted. | Obtain explicit approval before any `migrate deploy` or production deploy. |
| `PODWISE_AUTH_MODE` must be enforced outside local dev | Security | Open mode can bypass real auth expectations in misconfigured environments. | Set `PODWISE_AUTH_MODE=enforced` in Preview/Production and verify login-required behavior. |
| No rate limiting/MFA/password reset | Security | Credential endpoints and sensitive actions have limited abuse protection. | Add rate limiting before public production; consider MFA/reset flows. |
| Seed script destructive/no prod guard | Data safety | `prisma/seed.ts` deletes data; accidental run against prod would be catastrophic. | Never run in production; add explicit environment guard if desired in separate change. |
| No staging/preview verification | Deployment | Build pass does not prove deployed runtime, env, DB, auth, or serverless behavior. | Create isolated staging Supabase + Vercel Preview, run smoke tests. |
| Middleware deprecation warning | Maintainability | Next.js 16.4.6 warns middleware convention is deprecated for `proxy`. | Track separately; migrate carefully with tests. |
| DataStraw assessment doc missing | Compliance | Exact assessment compliance cannot be certified. | Provide assessment document or confirm acceptance criteria source. |

## Recommended next steps (safe order)

1. **Human setup (no secrets in chat)**: create/select Supabase project; create/link Vercel project; prepare staging and production env vars.
2. **Configure Preview/staging**: set `DATABASE_URL` (pooler), `DIRECT_URL` (direct/session), `AUTH_SECRET`, `AUTH_URL`/`AUTH_TRUST_HOST`, `PODWISE_AUTH_MODE=enforced`, `NEXT_PUBLIC_APP_URL`.
3. **Pre-migration review**: obtain explicit approval; run `npx prisma migrate status` against staging; inspect schema/drift/backups.
4. **Staging migration**: `npx prisma migrate deploy` only after review/approval.
5. **Preview deploy**: deploy Vercel Preview, run smoke tests (auth, RBAC, roster/scenario, export, health, logs).
6. **Production**: only after preview passes, security review, backup confirmation, and explicit human approval. Never run dev seed/reset/push.

## Final deployment verdict

## Phase 2B repository hardening status

- **Seed safety:** `prisma/seed.ts` now refuses `NODE_ENV=production` before constructing Prisma or executing database operations. The seed is dev/test-only. `db:seed` and `db:seed:local` are not deploy/build commands. Administrator provisioning is separate via `npm run bootstrap:admin`.
- **Persistent rate limiting:** PostgreSQL `RateLimitRecord` with atomic `INSERT ... ON CONFLICT` updates is implemented for login IP and account keys plus roster publication, conflict overrides, and scenario application. Identifier keys are SHA-256 hashed. Expired rows are cleaned on use; proxy trust is disabled unless `RATE_LIMIT_TRUST_PROXY=true`.
- **Auth/RBAC:** Server actions and protected API routes independently enforce sessions and permissions. Open-mode fallback is restricted to `NODE_ENV=development`; non-development runtime requires `PODWISE_AUTH_MODE=enforced` and `AUTH_SECRET`.
- **Proxy migration:** The Next.js 16 `src/middleware.ts` convention was migrated to `src/proxy.ts`, preserving the public/auth route and static/matcher behavior.
- **Bootstrap:** `scripts/bootstrap-admin.ts` requires explicit environment credentials, is idempotent for an existing active administrator, and never resets or hardcodes an existing administrator password.
- **MFA/password reset:** Not implemented in this closed-user phase. This remains a manual security decision for public deployment.

### Remaining manual blockers

Supabase/Vercel infrastructure, live migrations, browser/E2E environment provisioning, and actual Preview/Production env verification remain outside this workspace. No live credentials or external services were contacted.

### Updated verdict

The repository-level implementation is ready for an isolated Preview/staging configuration, but **Production Ready** cannot be claimed until real infrastructure and browser smoke verification exist.

**Blocked** â€” required external infrastructure access/configuration, live staging verification, and explicit human approval are missing. The repository has deployment groundwork but is not verified as a working Supabase+Vercel deployment.

