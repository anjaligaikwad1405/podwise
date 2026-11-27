import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const keepDb = process.argv.includes("--keep-db");
const metaPath = path.join(root, ".e2e-enforced-db.json");

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", shell: process.platform === "win32", ...opts });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function cleanupIfSafe() {
  if (!fs.existsSync(metaPath)) return;
  const code = await run(process.execPath, [path.join(root, "scripts/cleanup-e2e-enforced.mjs")], { cwd: root });
  if (code !== 0) console.error("Warning: e2e DB cleanup failed. Run `npm run test:e2e:enforced:cleanup` manually.");
}

async function main() {
  // Always start from a clean disposable DB to avoid reusing stale metadata.
  if (fs.existsSync(metaPath)) {
    console.log("Existing .e2e-enforced-db.json found; cleaning up before setup...");
    await cleanupIfSafe();
  }

  console.log("Setting up disposable enforced e2e database...");
  const setupCode = await run(process.execPath, [path.join(root, "scripts/setup-e2e-enforced.mjs")], { cwd: root });
  if (setupCode !== 0) {
    console.error("E2E DB setup failed. Playwright will not run.");
    process.exit(setupCode);
  }

  if (!fs.existsSync(metaPath)) {
    console.error("Setup completed without .e2e-enforced-db.json; refusing to run Playwright.");
    process.exit(1);
  }

  console.log("Running enforced Playwright suite...");
  const testCode = await run("npx", ["playwright", "test", "--config=playwright.enforced.config.ts"], { cwd: root });

  if (testCode === 0 && !keepDb) {
    console.log("Tests passed; cleaning up disposable e2e database...");
    await cleanupIfSafe();
  } else if (testCode !== 0) {
    console.error("Tests failed; preserving disposable e2e database for investigation. Run `npm run test:e2e:enforced:cleanup` when done.");
  } else {
    console.log("Keeping disposable e2e database (--keep-db).");
  }

  process.exit(testCode);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
