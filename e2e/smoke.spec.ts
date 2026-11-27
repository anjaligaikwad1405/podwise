import { expect, test } from "@playwright/test";

test("health endpoint reports database ok", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
  expect(body.db).toBe("ok");
});

test("dashboard loads with live KPI sections", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Roster Overview" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Brand Health" })).toBeVisible();
});

test("rosters page shows seeded clean baseline", async ({ page }) => {
  await page.goto("/rosters");
  await expect(page.getByRole("heading", { name: "Rosters" })).toBeVisible();
  await expect(page.getByText("December 2026 Master Roster", { exact: false })).toBeVisible();
});

test("NovaCare scenario creates critical conflicts and OrbitMart stays covered", async ({ page }) => {
  await page.goto("/scenarios");
  await expect(page.getByRole("heading", { name: "What-if scenarios", exact: false })).toBeVisible();

  await page.getByRole("button", { name: "NovaCare critical" }).click();
  await page.getByRole("button", { name: "Run scenario" }).click();
  await expect(page.getByText("Before (live baseline)", { exact: false })).toBeVisible();
  await expect(page.getByText("After (what-if scenario)", { exact: false })).toBeVisible();
  await expect(page.getByText("NovaCare:", { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/NovaCare:.*(Critical|Needs review)/).first()).toBeVisible();

  await page.getByRole("button", { name: "OrbitMart covered" }).click();
  await page.getByRole("button", { name: "Run scenario" }).click();
  await expect(page.getByText(/OrbitMart:.*Covered/).first()).toBeVisible();
});

test("roster detail shows heatmap/conflicts/history and export endpoint works", async ({ page, request }) => {
  await page.goto("/rosters");
  await page.getByRole("row").filter({ hasText: "December 2026 Master Roster" }).getByRole("link", { name: "Open" }).click();
  await expect(page.getByText("Coverage heatmap", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Conflicts" }).click();
  await expect(page.getByText("Conflicts", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "History" }).click();
  await expect(page.getByText("Audit history", { exact: false })).toBeVisible();

  const url = page.url();
  const id = url.split("/rosters/")[1]?.split(/[?#]/)[0];
  expect(id).toBeTruthy();
  const res = await request.get(`/api/rosters/${id}/export?type=assignments&format=csv`);
  expect(res.status()).toBe(200);
  expect((await res.headers())["content-type"]).toContain("text/csv");
  const csv = await res.text();
  expect(csv).toMatch(/^date,employeeCode,employeeName,brand,process,pod,source,notes/);
  expect(csv).toContain("PW-");
});