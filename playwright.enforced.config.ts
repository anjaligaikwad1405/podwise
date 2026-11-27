import { defineConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const port = 3002;
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${port}`;
const metaPath = path.join(process.cwd(), ".e2e-enforced-db.json");

function loadMeta() {
  if (!fs.existsSync(metaPath)) {
    throw new Error("Missing .e2e-enforced-db.json. Run `npm run test:e2e:enforced` or `node scripts/setup-e2e-enforced.mjs` first.");
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  if (!meta?.dbName || !/^podwise_e2e_[a-z0-9]+$/.test(meta.dbName)) {
    throw new Error("Invalid e2e DB metadata: dbName missing or not a podwise_e2e_ disposable database.");
  }
  if (!meta.databaseUrl || !meta.directUrl) {
    throw new Error("Invalid e2e DB metadata: databaseUrl/directUrl missing.");
  }
  // Ensure URLs point at the declared disposable DB name
  for (const key of ["databaseUrl", "directUrl"]) {
    const u = new URL(meta[key]);
    const db = u.pathname.replace(/^\//, "").split("?")[0];
    if (db !== meta.dbName) {
      throw new Error(`Invalid e2e DB metadata: ${key} does not target ${meta.dbName}.`);
    }
  }
  return meta;
}

const meta = loadMeta();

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
      DATABASE_URL: meta.databaseUrl,
      DIRECT_URL: meta.directUrl,
      NEXT_PUBLIC_APP_URL: baseURL,
    },
  },
});
