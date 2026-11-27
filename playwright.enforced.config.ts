import { defineConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const port = 3002;
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${port}`;
const metaPath = path.join(process.cwd(), ".e2e-enforced-db.json");
const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : null;

export default defineConfig({
  testDir: "./e2e",
  testMatch: /enforced-auth\.spec\.ts/,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 3002",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      ...process.env,
      NODE_ENV: "development", // allow dev server; auth mode is enforced below
      PODWISE_AUTH_MODE: "enforced",
      AUTH_SECRET: process.env.AUTH_SECRET || "e2e-test-secret-e2e-test-secret-123456",
      AUTH_TRUST_HOST: "true",
      DATABASE_URL: meta?.databaseUrl || process.env.DATABASE_URL,
      DIRECT_URL: meta?.directUrl || process.env.DIRECT_URL || process.env.DATABASE_URL,
      NEXT_PUBLIC_APP_URL: baseURL,
    },
  },
});
