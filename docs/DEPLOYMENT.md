# Podwise Deployment Guide (Supabase + Vercel)

## Architecture overview

- **App**: Next.js 16.4.6 (App Router), TypeScript, React 19.
- **ORM**: Prisma 6.x with PostgreSQL.
- **Database**: Supabase PostgreSQL (managed Postgres) for staging/production.
- **Hosting**: Vercel (Preview + Production environments).
- **Auth**: Auth.js / NextAuth v5 (Credentials, JWT sessions), Prisma Adapter models in schema.
- **Scheduling**: Deterministic in-process engine in `src/lib/scheduling` (no external queue/worker).

> Do not deploy production or run live migrations without explicit human approval. Do not connect preview deployments to the production database by default.

## Pre-deployment checklist

- [ ] Authentication and server-side authorization verified (see `docs/BACKEND_AUDIT.md`).
- [ ] Local checks pass: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
- [ ] Prisma migration history reviewed; no destructive/unreviewed migration.
- [ ] Supabase project identified/created and backup/recovery plan confirmed.
- [ ] Vercel project linked to correct repo/root.
- [ ] Environment variables configured per environment (no secrets committed).
- [ ] Preview deployment verified before production.
- [ ] Human approval obtained for any live migration or production deployment.

## Supabase project setup

1. Create or select a Supabase project in the intended organization/region (choose region close to Vercel function region where possible).
2. In Supabase Dashboard, open **Project Settings > Database**.
3. Copy connection strings; keep them secret. Do not paste secrets into chat or commit them.
4. Confirm PostgreSQL version compatibility with Prisma 6 and your dependencies.
5. Configure database backups/PITR as appropriate for your plan before production migration.

### Connection strings (Prisma 6 + Vercel serverless)

Use two connection strings:

| Variable | Purpose | Supabase connection type | Notes |
|---|---|---|---|
| `DATABASE_URL` | Runtime Prisma Client connection | **Transaction pooler** (recommended for serverless) or Session pooler where appropriate | Use pooling for Vercel serverless to avoid exhausting connections. Include SSL as required by Supabase (`sslmode=require` typically present in Supabase strings). |
| `DIRECT_URL` | Prisma migrations/admin/schema operations | **Direct** or **Session** connection (not transaction pooler) | Required for `prisma migrate deploy`. Use direct connection string from Supabase dashboard. |

**Important**: Verify the exact connection string format in the current Supabase dashboard and Prisma 6 docs. Supabase UI/connection modes can change; do not copy outdated tutorial strings blindly.

### Password special characters

If the database password contains special characters, URL-encode it in the connection string. Do not log or expose the encoded value.

### RLS / security note

This app uses Prisma with a server-side Postgres connection string. Do not blindly enable restrictive RLS policies that would break legitimate Prisma server-side operations. If you add Supabase client/PostgREST access, evaluate RLS separately and test thoroughly. RLS is not a substitute for app-level server-side authorization already implemented in server actions/routes.

## Vercel project setup

1. Import/link the existing Git repository to a Vercel project (avoid duplicate projects).
2. Framework preset: **Next.js** (auto-detected).
3. Root directory: repository root (where `package.json` is).
4. Node.js version: use a Vercel-supported Node 20.x compatible with project dependencies.
5. Install command: `npm ci` (or default). Postinstall runs `prisma generate`.
6. Build command: `npm run build`.
7. Output: Next.js default.
8. Do **not** connect Preview to Production database by default. Use a separate staging Supabase project/database/branch where possible.

### Vercel CLI (if available)

If Vercel CLI is installed and authenticated, verify with read-only checks before changing anything:

```bash
vercel --version
vercel whoami
vercel project ls
vercel env ls
```

This workspace currently has no `.vercel` link and Vercel CLI was not detected during the audit.

## Environment variables

Configure in Vercel Project Settings > Environment Variables for the appropriate environments (Development/Preview/Production). Never commit secrets.

| Name | Required | Scope | Secret | Notes |
|---|---:|---|---:|---|
| `DATABASE_URL` | Yes | Server | Yes | Supabase pooled runtime connection. |
| `DIRECT_URL` | Yes | Server | Yes | Supabase direct/session connection for Prisma migrations. |
| `AUTH_SECRET` | Yes | Server | Yes | Long random secret for Auth.js/JWT. Generate securely; rotate if compromised. |
| `AUTH_URL` | Recommended | Server | No/depends | Canonical app URL (e.g. `https://your-app.vercel.app`). Auth.js v5 can infer in some setups; set explicitly when needed. |
| `AUTH_TRUST_HOST` | Recommended | Server | No | Set `true` on Vercel/proxy deployments. |
| `PODWISE_AUTH_MODE` | Yes (prod) | Server | No | Use `enforced` for staging/production. `open` is local-dev compatibility only. |
| `NEXT_PUBLIC_APP_URL` | Optional | Client+Server | No | Public app URL; only if used by app. Currently referenced in env example/CI; keep consistent. |

**Never set**: Supabase service-role keys in client-exposed vars. Do not add `NEXT_PUBLIC_` to secrets.

## Local development

```bash
cp .env.example .env
# set DATABASE_URL, DIRECT_URL, AUTH_SECRET, PODWISE_AUTH_MODE as needed
docker compose up -d
npm install
npm run db:generate
npm run db:deploy
npm run db:seed        # LOCAL/DEV ONLY - never run against production
npm run dev
```

## Prisma migration procedure

### Local/dev

```bash
npm run db:migrate      # prisma migrate dev - development only
```

### Staging/Production (safe)

1. **Human approval required** before touching live DB.
2. Confirm target database/project and environment.
3. Back up / confirm PITR/recovery point.
4. Inspect migration status:

```bash
npx prisma migrate status
```

5. Review pending migrations in `prisma/migrations/` for destructive SQL.
6. Apply committed migrations only:

```bash
npx prisma migrate deploy
```

7. Verify app connectivity and smoke tests.

### Never do this on production

- `prisma migrate dev`
- `prisma db push`
- `prisma migrate reset`
- dropping/truncating tables to "fix" drift
- running `npm run db:seed` / development seed
- manual ad-hoc SQL without review/backup

## Database backup / recovery

- Enable Supabase backups/PITR appropriate to plan before production go-live.
- Before migrations, confirm restore point and rollback owner.
- For schema rollback, prefer forward-fix migrations; restoring DB snapshot is last resort and may lose data.
- Document migration window and verify post-migration.

## Build and deployment process

### Local pre-deploy checks

```bash
npm run db:generate
npm run typecheck
npm run lint
npm test
npm run build
```

### Preview deployment

1. Configure Preview env vars pointing to **staging** Supabase (not production).
2. Push branch / open PR; Vercel creates Preview deployment.
3. Run preview smoke tests (see below).
4. Inspect Vercel function/runtime logs.

### Production deployment

1. Obtain explicit human approval.
2. Confirm production env vars and `PODWISE_AUTH_MODE=enforced`.
3. Apply reviewed migrations with `prisma migrate deploy` against production `DIRECT_URL`.
4. Promote/deploy to production.
5. Verify production URL, health, auth, and critical workflows.
6. Monitor logs.

## Post-deployment smoke tests

### Infrastructure
- [ ] Deployment URL loads over HTTPS.
- [ ] `/api/health` returns safe status; DB connectivity OK.
- [ ] Vercel logs show no startup/auth/prisma connection errors.

### Auth/RBAC
- [ ] Unauthenticated user redirected to `/login` for app pages.
- [ ] Login/logout works.
- [ ] VIEWER cannot mutate (UI hidden + server action denied).
- [ ] MANAGER cannot access admin-only operations (if present).
- [ ] Protected API routes return 401/403 appropriately.

### Core workflows (staging/non-critical data)
- [ ] Dashboard loads.
- [ ] Employees/Brands/Pods/Processes pages load.
- [ ] Roster generation/validation/publish safeguards work.
- [ ] Scenario simulation runs and does not mutate live data unless explicitly persisted as draft.
- [ ] Export endpoint requires auth.

## Troubleshooting

| Symptom | Likely cause | Action |
|---|---|---|
| `P1001`/DB cannot be reached | Wrong DATABASE_URL/DIRECT_URL, SSL, network, Supabase paused | Verify connection strings, SSL params, Supabase project status. Do not expose secrets. |
| Too many connections | Serverless using direct DB or missing pooling | Use Supabase transaction pooler for `DATABASE_URL`; keep `DIRECT_URL` for migrations; ensure Prisma singleton. |
| Auth callback/redirect issues on Vercel | Missing `AUTH_URL`/`AUTH_TRUST_HOST`/`AUTH_SECRET` | Set `AUTH_TRUST_HOST=true`, verify `AUTH_SECRET`, set `AUTH_URL` if needed. |
| Migration fails on deploy | Using pooler for DIRECT_URL, drift, destructive migration | Use direct/session for `DIRECT_URL`; run `prisma migrate status`; stop on drift/destructive SQL. |
| Build fails due to DB access | Page/component queries DB during prerender/build | Ensure DB-backed pages use `await connection()` and `export const instant = false` where needed. |
| Middleware deprecation warning | Next.js 16.4.6 middleware convention | Non-blocking warning; plan migration to `proxy` convention in a separate tested change. |

## Rollback procedure

- **App rollback**: redeploy previous known-good Vercel deployment after human approval.
- **Config rollback**: revert env var changes; rotate secrets if exposed.
- **DB rollback**: prefer forward-fix migration. If restore required, use Supabase backup/PITR with explicit approval and data-loss assessment.
- Never run `migrate reset` in production.

## Secret rotation guidance

- Rotate `AUTH_SECRET`, database passwords, and any leaked credentials immediately if exposure suspected.
- Update Vercel env vars in affected environments and redeploy.
- After DB password rotation, update `DATABASE_URL` and `DIRECT_URL` together.
- Invalidate sessions by rotating `AUTH_SECRET` (JWT sessions will become invalid) and/or deactivating users.
- Never store rotated secrets in git, logs, or chat.

## Seed and administrator provisioning

- `npm run db:seed` executes the destructive development dataset only. Set `NODE_ENV=development` explicitly for local/test use; `prisma/seed.ts` rejects `NODE_ENV=production` before any Prisma/database operation.
- Seed scripts must never be added to CI deployment, migration, build, or Vercel lifecycle commands.
- Use `npm run bootstrap:admin` only for explicit initial administrator provisioning. Supply `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, and optional `BOOTSTRAP_ADMIN_NAME` through a secure shell or secret manager.
- The bootstrap script refuses to alter an existing non-admin user and does not reset an existing active administrator password.

## Persistent abuse protection

Sensitive authentication and mutation operations use PostgreSQL-backed atomic rate-limit records. No process-local counter is used for the serverless production solution.

Set the following only as deployment policy:

- `RATE_LIMIT_TRUST_PROXY=true` only behind Vercel/trusted proxy infrastructure.
- `PODWISE_LOGIN_IP_LIMIT`, `PODWISE_LOGIN_ACCOUNT_LIMIT`, and `PODWISE_LOGIN_WINDOW_MS`.
- The defaults are 30 IP attempts / 10 account attempts per 15 minutes.

Stored keys are SHA-256 hashed. Expired records are cleaned during use. Preview/Production database connectivity must be tested before relying on this protection.
