import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

type E2EMeta = {
  formatVersion: number;
  createdBy: string;
  suite: "enforced";
  dbName: string;
  databaseUrl: string;
  directUrl: string;
  ownerToken: string;
};

function loadMeta(): E2EMeta {
  const metaPath = path.join(process.cwd(), ".e2e-enforced-db.json");
  if (!fs.existsSync(metaPath)) throw new Error("Missing .e2e-enforced-db.json for enforced E2E tests.");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8").replace(/^\uFEFF/, "")) as E2EMeta;
  if (
    meta.formatVersion !== 1 ||
    meta.createdBy !== "podwise-e2e" ||
    meta.suite !== "enforced" ||
    !/^podwise_e2e_[a-f0-9]{20}$/.test(meta.dbName) ||
    !/^[a-f0-9]{32}$/.test(meta.ownerToken || "")
  ) {
    throw new Error("Invalid enforced E2E database ownership metadata.");
  }
  for (const key of ["databaseUrl", "directUrl"] as const) {
    const url = new URL(meta[key]);
    if (decodeURIComponent(url.pathname.replace(/^\//, "")) !== meta.dbName) {
      throw new Error(`Invalid enforced E2E metadata: ${key} does not target the tracked test database.`);
    }
  }
  return meta;
}

let prisma: PrismaClient | null = null;
function db() {
  if (!prisma) {
    const meta = loadMeta();
    prisma = new PrismaClient({ datasources: { db: { url: meta.databaseUrl } } });
  }
  return prisma;
}

test.afterAll(async () => {
  if (prisma) await prisma.$disconnect();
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

async function captureAction(page: Page, buttonName: string): Promise<Request> {
  const [request] = await Promise.all([
    page.waitForRequest((request) => request.method() === "POST" && !!request.headers()["next-action"]),
    page.getByRole("button", { name: buttonName }).click(),
  ]);
  const response = await request.response();
  expect(response, `${buttonName} server action should receive a response`).toBeTruthy();
  expect(response?.status()).toBe(200);
  return request;
}

function replayHeaders(request: Request) {
  const ignored = new Set(["cookie", "host", "content-length", "connection", "accept-encoding"]);
  return Object.fromEntries(
    Object.entries(request.headers()).filter(([name]) => !ignored.has(name.toLowerCase())),
  );
}

async function rosterSnapshot(rosterId: string) {
  const [roster, assignments, conflicts, audits] = await Promise.all([
    db().roster.findUnique({ where: { id: rosterId }, select: { status: true } }),
    db().rosterAssignment.count({ where: { rosterId } }),
    db().rosterConflict.count({ where: { rosterId } }),
    db().auditLog.count({ where: { rosterId } }),
  ]);
  return { status: roster?.status, assignments, conflicts, audits };
}

test.describe("enforced authentication and RBAC", () => {
  test("unauthenticated users are redirected from protected pages", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fdashboard/);
    await expect(page.getByRole("heading", { name: "Sign in to Podwise" })).toBeVisible();
  });

  test("unauthenticated API requests receive 401 while the public health endpoint is available", async ({ request }) => {
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ ok: true, db: "ok" });

    const protectedResponse = await request.get("/api/rosters/roster_2026_12/export?type=assignments");
    expect(protectedResponse.status()).toBe(401);
    expect(await protectedResponse.json()).toEqual({ error: "Authentication required" });
  });

  test("invalid credentials are rejected with the login error", async ({ page }) => {
    await login(page, "admin@podwise.test", "wrong-password");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("form [role=alert]")).toHaveText("Invalid email or password.");
  });

  test("inactive users cannot authenticate", async ({ page }) => {
    await login(page, "inactive@podwise.test");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("form [role=alert]")).toHaveText("Invalid email or password.");
  });

  test("ADMIN can log in, perform a roster validation, and loses access after logout", async ({ page }) => {
    await login(page, "admin@podwise.test");
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await page.goto("/rosters/r_admin");
    await expect(page.getByRole("button", { name: "Revalidate" })).toBeVisible();

    await captureAction(page, "Revalidate");
    await expect.poll(async () => db().auditLog.count({ where: { rosterId: "r_admin", action: "REVALIDATE", userRole: "ADMIN" } })).toBe(1);

    await page.getByRole("button", { name: "Sign out" }).first().click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    const afterLogoutApi = await page.context().request.get("/api/rosters/roster_2026_12/export?type=assignments");
    expect(afterLogoutApi.status()).toBe(401);
  });

  test("MANAGER can perform permitted status changes; VIEWER direct action replay is rejected without database changes", async ({ browser }) => {
    const managerContext = await browser.newContext();
    const viewerContext = await browser.newContext();
    const anonymousContext = await browser.newContext();
    try {
      const managerPage = await loginAs(managerContext, "manager@podwise.test");
      await managerPage.goto("/rosters/r_manager");
      await expect(managerPage.getByRole("button", { name: "Needs review" })).toBeVisible();
      const managerAction = await captureAction(managerPage, "Needs review");
      await expect(managerPage.getByText("Roster marked needs review")).toBeVisible();
      expect(await db().roster.findUnique({ where: { id: "r_manager" }, select: { status: true } })).toMatchObject({ status: "NEEDS_REVIEW" });
      expect(await db().auditLog.count({ where: { rosterId: "r_manager", action: "STATUS_CHANGE", userRole: "MANAGER" } })).toBe(1);

      const viewerPage = await loginAs(viewerContext, "viewer@podwise.test");
      await viewerPage.goto("/rosters/r_manager");
      await expect(viewerPage.getByRole("heading", { name: "Manager E2E Roster" })).toBeVisible();
      for (const buttonName of ["Revalidate", "Regenerate", "Needs review", "Publish"]) {
        await expect(viewerPage.getByRole("button", { name: buttonName })).toHaveCount(0);
      }

      const beforeViewerAttempt = await rosterSnapshot("r_manager");
      const viewerResponse = await viewerContext.request.post(managerAction.url(), {
        headers: replayHeaders(managerAction),
        data: managerAction.postDataBuffer() ?? "",
      });
      expect(viewerResponse.status()).toBe(200);
      expect(await viewerResponse.text()).toContain("You do not have permission");
      expect(await rosterSnapshot("r_manager")).toEqual(beforeViewerAttempt);

      const beforeAnonymousAttempt = await rosterSnapshot("r_manager");
      const anonymousResponse = await anonymousContext.request.post(managerAction.url(), {
        headers: replayHeaders(managerAction),
        data: managerAction.postDataBuffer() ?? "",
        maxRedirects: 0,
      });
      expect([401, 403, 302, 307, 308]).toContain(anonymousResponse.status());
      expect(anonymousResponse.headers().location).toMatch(/\/login/);
      expect(await rosterSnapshot("r_manager")).toEqual(beforeAnonymousAttempt);
    } finally {
      await managerContext.close();
      await viewerContext.close();
      await anonymousContext.close();
    }
  });

  test("VIEWER may read and export roster data permitted by policy", async ({ browser }) => {
    const viewerContext = await browser.newContext();
    try {
      await loginAs(viewerContext, "viewer@podwise.test");
      const response = await viewerContext.request.get("/api/rosters/roster_2026_12/export?type=assignments");
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("text/csv");
      const csv = await response.text();
      expect(csv).toMatch(/^date,employeeCode,employeeName,brand,process,pod,source,notes/);
      expect(csv).toContain("PW-");
    } finally {
      await viewerContext.close();
    }
  });
});
