# Podwise Submission Checklist (DataStraw)

**Status:** Prepared 2026-11-27. External items require human action/approval. Do not claim completion for unchecked/blocked items.

## Required submission items

- [ ] **Public application URL** — Vercel Production/Preview URL verified and accessible to reviewers. *Blocked: Supabase/Vercel not connected in workspace; no live deployment performed.*
- [ ] **GitHub repository** — Public/accessible repo with latest code, README, docs, `.env.example`, migrations, tests. *Blocked: no remote configured in this workspace.*
- [ ] **README** — Includes setup, architecture/behavior, and "How We Approached the Problem" with all 8 reasoning answers. *In progress/updated locally; verify before submission.*
- [ ] **`.env.example`** — Present with safe placeholders only. *Present.*
- [ ] **3–5 minute demo video** — Recorded from actual working app; demonstrates required workflows. *Missing: script prepared at `docs/DEMO_SCRIPT.md`; user must record.*
- [ ] **Short approach note** — `docs/APPROACH.md` prepared/updated. *Present; verify accuracy before submission.*
- [ ] **Accessible LinkedIn profile link** — User-provided. *Blocked: do not invent.*
- [ ] **Submission email** — Draft prepared below; send only with explicit user authorization.

## Technical readiness checklist

- [ ] `npm run typecheck` passes.
- [ ] `npm run lint` passes.
- [ ] `npm test` passes.
- [ ] `npm run build` passes.
- [ ] `npm run test:e2e` passes against disposable local/staging DB.
- [ ] Prisma migrations reviewed; no destructive migration; `prisma migrate deploy` used for staging/prod.
- [ ] `PODWISE_AUTH_MODE=enforced` in Preview/Production.
- [ ] No secrets committed; `.env.example` contains placeholders only.
- [ ] Demo data is synthetic, idempotent, non-destructive, and separate from dev seed.
- [ ] Reviewer access path documented and safe (no admin credential exposure, no anonymous sensitive mutations).
- [ ] Public health endpoint safe; logs do not leak secrets.

## Deployment checklist

- [ ] Supabase staging project configured.
- [ ] Supabase production project configured (separate from staging/preview).
- [ ] Vercel project linked to correct repo/root.
- [ ] Preview env vars set (staging DB, enforced auth, strong secrets).
- [ ] Production env vars set (production DB, enforced auth, strong secrets).
- [ ] Reviewed migrations applied to staging with human approval.
- [ ] Preview deployment smoke-tested.
- [ ] Production migration/deployment approved and executed by human.
- [ ] Public URL verified; reviewer login works.

## Submission email draft

> **Do not send without explicit user authorization. Verify recipients, subject, CC domain, and links before sending.**

**To:** `careers@datastraw.in` (verify against final assessment instructions)  
**CC:** `talent@datastraw` — **verify domain/completeness; supplied value appears incomplete**  
**Subject:** `Smart Roster Management System - <Your Name>` (verify exact required format)

**Body draft:**

Hello DataStraw Team,

Please find my submission for the Smart Roster Management System technical assessment (Podwise).

- **Public application URL:** <VERIFIED_PUBLIC_URL>
- **GitHub repository:** <GITHUB_REPO_URL>
- **Demo video:** <DEMO_VIDEO_URL>
- **Approach note:** <LINK_TO_docs/APPROACH.md_or_DOC>
- **LinkedIn profile:** <USER_LINKEDIN_URL>

Podwise focuses on reliable scheduling, accurate staffing coverage, and clear conflict detection. The README includes setup instructions and the "How We Approached the Problem" section with the eight assessment reasoning answers.

Thank you for the opportunity.

Regards,  
<Your Name>  
<Contact details>

## Notes / blockers

- No Supabase/Vercel access or credentials available in workspace.
- No live deployment/migration performed.
- No LinkedIn URL provided.
- No recorded demo video artifact.
- Complete original assessment document not found in repo; supplied requirements treated as authoritative for provided sections.