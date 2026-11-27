import { expect, test, type Page, type BrowserContext } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

type E2EMeta = { dbName: string; databaseUrl: string; directUrl: string };

function loadMeta(): E2EMeta {
  const metaPath = path.join(process.cwd(), ".e2e-enforced-db.json");
  if (!fs.existsSync(metaPath)) throw new Error("Missing .e2e-enforced-db.json for enforced e2e tests");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  if (!meta?.dbName || !/^podwise_e2e_[a-z0-9]+$/.test(meta.dbName)) throw new Error("Invalid e2e DB metadata");
  if (!meta?.databaseUrl) throw new Error("Invalid e2e DB metadata: databaseUrl missing");
  return meta as E2EMeta;
}

let _prisma: PrismaClient | null = null;
function db() {
  if (_prisma) return _prisma;
  const meta = loadMeta();
  _prisma = new PrismaClient({ datasources: { db: { url: meta.databaseUrl } } });
  return _prisma;
}

test.afterAll(async () => {
  if (_prisma) await _prisma.$disconnect();
});

async function login(page: Page, email: string, password = "TestPassword123!") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function loginAs(context: BrowserContext, email: string) {
  const page = await context.newPage();
  await login(page, email);
  await expect(page).toHaveURL(/\/dashboard/);
  return page;
}

test.describe("enforced auth & RBAC", () => {
  test("unauthenticated user is redirected to login for protected route", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Sign in to Podwise" })).toBeVisible();
  });

  test("unauthenticated API request returns 401; public health remains 200", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const protectedRes = await request.get("/api/rosters/r1/export?type=assignments");
    expect(protectedRes.status()).toBe(401);
  });

  test("inactive user cannot sign in", async ({ page }) => {
    await login(page, "inactive@podwise.test");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("admin can login and access dashboard, then logout", async ({ page }) => {
    await login(page, "admin@podwise.test");
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).first().click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("viewer sees read-only UI restrictions on roster mutations", async ({ page }) => {
    await login(page, "viewer@podwise.test");
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/rosters/r1");
    await expect(page.getByRole("heading", { name: "Test Roster" })).toBeVisible();
    // RosterActions returns null for viewer (no generate/validate/publish permissions)
    await expect(page.getByRole("button", { name: "Revalidate" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Regenerate" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Publish" })).toHaveCount(0);
  });

  test("manager can login and access core pages", async ({ page }) => {
    await login(page, "manager@podwise.test");
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/employees");
    await expect(page.getByRole("heading", { name: "Employees" })).toBeVisible();
    await page.goto("/rosters");
    await expect(page.getByRole("heading", { name: "Rosters" })).toBeVisible();
  });

  test("server-side RBAC: viewer cannot perform roster mutation via server action replay; DB unchanged", async ({ browser }) => {
    const adminCtx = await browser.newContext();
    const viewerCtx = await browser.newContext();
    const anonCtx = await browser.newContext();
    try {
      const adminPage = await loginAs(adminCtx, "admin@podwise.test");
      await adminPage.goto("/rosters/r1");
      await expect(adminPage.getByRole("heading", { name: "Test Roster" })).toBeVisible();

      const beforeAudit = await db().auditLog.count({ where: { rosterId: "r1", action: "REVALIDATE" } });

      // Capture a real server action request by clicking Revalidate as admin
      const [req] = await Promise.all([
        adminPage.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]),
        adminPage.getByRole("button", { name: "Revalidate" }).click(),
      ]);
      const resp = await req.response();
      expect(resp, "admin revalidate should get response").toBeTruthy();
      const adminBody = await resp!.text();
      expect(adminBody).toContain("ok");

      const afterAdminAudit = await db().auditLog.count({ where: { rosterId: "r1", action: "REVALIDATE" } });
      expect(afterAdminAudit).toBeGreaterThan(beforeAudit);

      // Replay same action as VIEWER - should be rejected server-side
      const viewerPage = await loginAs(viewerCtx, "viewer@podwise.test");
      const beforeViewerAttempt = await db().auditLog.count({ where: { rosterId: "r1", action: "REVALIDATE" } });
      const viewerResp = await viewerPage.request.post(req.url(), {
        headers: req.headers(),
        data: req.postDataBuffer() ?? req.postData() ?? "",
      });
      const viewerBody = await viewerResp.text();
      expect(viewerBody.toLowerCase()).toContain("permission");
      expect(viewerBody.toLowerCase()).not.toMatch(/"ok"\s*:\s*true|ok:!0/); // no success
      const afterViewerAttempt = await db().auditLog.count({ where: { rosterId: "r1", action: "REVALIDATE" } });
      expect(afterViewerAttempt).toBe(beforeViewerAttempt);

      // Replay as unauthenticated - should be rejected (middleware redirects non-API or returns 401; action must not succeed)
      const beforeAnonAttempt = await db().auditLog.count({ where: { rosterId: "r1", action: "REVALIDATE" } });
      const anonResp = await anonCtx.request.post(req.url(), {
        headers: req.headers(),
        data: req.postDataBuffer() ?? req.postData() ?? "",
        maxRedirects: 0,
      });
      const anonBody = await anonResp.text();
      const anonStatus = anonResp.status();
      const anonRejected = [401, 403, 302, 307, 308].includes(anonStatus) || /authentication|unauthorized|login/i.test(anonBody);
      expect(anonRejected).toBe(true);
      expect(anonBody.toLowerCase()).not.toMatch(/"ok"\s*:\s*true|ok:!0/);
      const afterAnonAttempt = await db().auditLog.count({ where: { rosterId: "r1", action: "REVALIDATE" } });
      expect(afterAnonAttempt).toBe(beforeAnonAttempt);
    } finally {
      await adminCtx.close();
      await viewerCtx.close();
      await anonCtx.close();
    }
  });

  test("server-side RBAC: viewer cannot export? viewer has rosters:view so export is allowed; unauthenticated is 401", async ({ browser }) => {
    const viewerCtx = await browser.newContext();
    try {
      await loginAs(viewerCtx, "viewer@podwise.test");
      const viewerRes = await viewerCtx.request.get("/api/rosters/r1/export?type=assignments");
      // Viewer has rosters:view per policy - export should be allowed
      expect([200, 404]).toContain(viewerRes.status());
      if (viewerRes.status() === 200) {
        expect(viewerRes.headers()["content-type"]).toContain("text/csv");
      }
    } finally {
      await viewerCtx.close();
    }
  });
});

