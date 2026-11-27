# Podwise E2E testing

## Prerequisites

- Node.js 20 or newer and installed npm dependencies (`npm ci`).
- A local PostgreSQL server reachable through `DATABASE_URL` in `.env` or the environment. `DIRECT_URL` may be set separately for migrations.
- The PostgreSQL user must be able to connect to the local `postgres` maintenance database and create databases.
- Playwright Chromium installed (`npx playwright install chromium`).

E2E database URLs must use a loopback host (`localhost`, `127.0.0.1`, or `::1`). Remote PostgreSQL is rejected. The source URLs are used only to connect to the local maintenance database; migrations, seeding, and the app use a newly created `podwise_e2e_<20 lowercase hex characters>` database.

## Commands

```bash
npm run test:e2e:general       # general smoke suite; own database and deterministic demo seed
npm run test:e2e:enforced      # authentication and server-side RBAC suite; separate database
npm run test:e2e:all           # general, then enforced; fail-fast on setup errors
npm run test:e2e:safety        # database setup/metadata guard unit tests (also run by E2E commands)
npm run test:e2e               # alias for the general suite only
npm run test:e2e:ui            # Playwright UI for the general suite
npm run test:e2e:general:cleanup
npm run test:e2e:enforced:cleanup
npm run test:e2e:cleanup       # cleanup both tracked E2E databases
```

The runner creates each database before starting Playwright and does not run tests if setup fails. A passing suite is cleaned up automatically unless `--keep-db` is supplied:

```bash
npm run test:e2e:enforced -- --keep-db
npm run test:e2e:all -- --keep-db
```

On a test failure, the database and `.e2e-<suite>-db.json` metadata are deliberately retained for investigation. Setup failures also retain tracked metadata if a database was created. Inspect the failure first; when ready, run that suite's explicit cleanup command. A later run refuses to overwrite existing metadata rather than deleting prior test data.

Cleanup validates the strict database name, local connection URL, setup format, and a per-run PostgreSQL database comment ownership token before dropping anything. It drops only the matching database tracked by this setup. Missing or mismatched ownership data causes cleanup to stop without dropping the database. Metadata contains local database URLs, is excluded by `.gitignore`, and is not printed to logs.

## Server isolation and conflicts

The general suite binds only to `127.0.0.1:3000`; enforced-auth binds only to `127.0.0.1:3002`. Both configurations disable server reuse, reject `PLAYWRIGHT_BASE_URL` overrides, and use distinct `.next-e2e-general` / `.next-e2e-enforced` output directories so a developer's `.next/dev` lock is not reused.

If a port is occupied, the run stops with a port-specific message. Stop or reconfigure only the process you have identified as yours; the E2E runner never kills arbitrary processes. If Next.js reports a test-output lock conflict, inspect which Podwise process owns that suite's dedicated output directory. Stop that specific process, or remove only a confirmed stale lock after verifying that no server is using it. Do not remove `.next` or an entire build directory to work around a lock.

## Coverage boundaries

The general suite exercises the public health endpoint, seeded dashboard and roster views, what-if scenario results, and a real CSV export. Enforced-auth tests use actual Auth.js credentials and middleware, validate login/logout and inactive/invalid credentials, check role-specific controls, verify ADMIN/MANAGER successful roster mutations, replay a real Server Action without the captured administrator cookie as VIEWER and anonymously, and confirm rejected requests leave roster and audit records unchanged.

All authenticated roles currently have `rosters:view`; there is no ADMIN-only or MANAGER-only page/API route in the application. Role-restricted server actions are therefore tested directly rather than inventing a restricted route. The roster export API is intentionally readable by VIEWER and is asserted as a successful CSV response.
