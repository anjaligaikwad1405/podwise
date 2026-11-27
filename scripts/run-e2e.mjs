import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const suiteArg = process.argv[2];
const keepDb = process.argv.includes("--keep-db");
const uiMode = process.argv.includes("--ui");

function runCommand(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      resolve(code ?? (signal === "SIGINT" ? 130 : 1));
    });
  });
}

function runNodeScript(scriptPath, args, env = process.env) {
  return runCommand(process.execPath, [scriptPath, ...args], env);
}

async function runSuite(suite) {
  const metaPath = path.join(root, `.e2e-${suite}-db.json`);
  if (fs.existsSync(metaPath)) {
    console.error(
      `${path.basename(metaPath)} already exists. It is intentionally preserved; inspect it, then run \`npm run test:e2e:${suite}:cleanup\` before retrying.`,
    );
    return { setupFailed: true, code: 1 };
  }

  console.log(`\n=== Setting up ${suite} E2E database ===`);
  const setupCode = await runNodeScript(path.join(root, "scripts", "setup-e2e.mjs"), [suite]);
  if (setupCode !== 0) {
    console.error(`E2E ${suite} setup failed (exit ${setupCode}); Playwright will not run.`);
    console.error(`If metadata was created, inspect it and clean up explicitly with \`npm run test:e2e:${suite}:cleanup\`.`);
    return { setupFailed: true, code: setupCode };
  }

  const config = suite === "enforced" ? "playwright.enforced.config.ts" : "playwright.config.ts";
  const playwrightCli = path.join(root, "node_modules", "@playwright", "test", "cli.js");
  const args = [playwrightCli, "test", `--config=${config}`];
  if (uiMode) args.push("--ui");

  console.log(`\n=== Running ${suite} Playwright suite ===`);
  const testCode = await runNodeScript(playwrightCli, args.slice(1), {
    ...process.env,
    AUTH_SECRET: randomBytes(32).toString("base64url"),
  });

  if (testCode !== 0) {
    console.error(`E2E ${suite} tests failed (exit ${testCode}); database retained for investigation.`);
    console.error(`When finished, run \`npm run test:e2e:${suite}:cleanup\` to remove only this tracked disposable database.`);
    return { setupFailed: false, code: testCode };
  }

  if (keepDb) {
    console.log(`E2E ${suite} tests passed; database retained by explicit --keep-db request.`);
    return { setupFailed: false, code: 0 };
  }

  const cleanupCode = await runNodeScript(path.join(root, "scripts", "cleanup-e2e.mjs"), [suite]);
  if (cleanupCode !== 0) {
    console.error(`E2E ${suite} tests passed, but tracked database cleanup failed (exit ${cleanupCode}).`);
    console.error(`Inspect the metadata, then retry with \`npm run test:e2e:${suite}:cleanup\`.`);
    return { setupFailed: false, code: cleanupCode };
  }
  return { setupFailed: false, code: 0 };
}

async function main() {
  if (!["general", "enforced", "all"].includes(suiteArg)) {
    console.error("Usage: node scripts/run-e2e.mjs <general|enforced|all> [--keep-db] [--ui]");
    return 2;
  }
  if (uiMode && suiteArg !== "general") {
    console.error("Playwright UI mode is supported only for the general suite.");
    return 2;
  }

  const safetyCode = await runCommand(process.execPath, ["--test", "scripts/e2e-database.test.mjs"]);
  if (safetyCode !== 0) {
    console.error("E2E database safety tests failed; no database setup or browser tests were started.");
    return safetyCode;
  }

  const suites = suiteArg === "all" ? ["general", "enforced"] : [suiteArg];
  let firstFailure = 0;
  for (const suite of suites) {
    const result = await runSuite(suite);
    if (result.setupFailed) return result.code || 1;
    if (result.code !== 0 && firstFailure === 0) firstFailure = result.code;
  }
  return firstFailure;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
