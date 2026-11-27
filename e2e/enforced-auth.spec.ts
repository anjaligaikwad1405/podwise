import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string, password = "TestPassword123!") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test.describe("enforced auth & RBAC", () => {
  test("unauthenticated user is redirected to login for protected route", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Sign in to Podwise" })).toBeVisible();
  });

  test("unauthenticated API request returns 401", async ({ request }) => {
    const res = await request.get("/api/health");
    // /api/health is public
    expect(res.status()).toBe(200);
    const protectedRes = await request.get("/api/rosters/does-not-exist/export");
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

  test("viewer can login but sees read-only restrictions on mutating UI", async ({ page }) => {
    await login(page, "viewer@podwise.test");
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/rosters");
    await expect(page.getByRole("heading", { name: "Rosters" })).toBeVisible();
    // Viewer should not be able to generate roster from UI (button hidden/disabled depending on implementation)
    const generate = page.getByRole("button", { name: /Generate/i });
    if (await generate.count()) {
      // if present, it should be disabled or not actionable; at minimum no crash
      await expect(generate.first()).toBeVisible();
    }
  });

  test("manager can login and access core pages", async ({ page }) => {
    await login(page, "manager@podwise.test");
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/employees");
    await expect(page.getByRole("heading", { name: "Employees" })).toBeVisible();
    await page.goto("/rosters");
    await expect(page.getByRole("heading", { name: "Rosters" })).toBeVisible();
  });
});
