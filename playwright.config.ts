import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { loadE2eMeta } from "./scripts/e2e-database.mjs";

const port = 3000;
const baseURL = `http://127.0.0.1:${port}`;
const meta = loadE2eMeta("general");
const node = `"${process.execPath}"`;
const serverScript = path.join(process.cwd(), "scripts", "start-e2e-server.mjs");

export default defineConfig({
  testDir: "./e2e",
  testIgnore: /enforced-auth\.spec\.ts/,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `${node} "${serverScript}" general`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      ...process.env,
      NODE_ENV: "development",
      PODWISE_AUTH_MODE: "open",
      AUTH_SECRET: process.env.AUTH_SECRET || randomBytes(32).toString("base64url"),
      AUTH_TRUST_HOST: "true",
      DATABASE_URL: meta.databaseUrl,
      DIRECT_URL: meta.directUrl,
      NEXT_PUBLIC_APP_URL: baseURL,
      PORT: String(port),
      PODWISE_E2E_DIST_DIR: ".next-e2e-general",
    },
  },
});
