import { cleanupE2eDatabase, redactConnectionSecrets } from "./e2e-database.mjs";

const requested = process.argv[2];
const suites = requested === "all" ? ["general", "enforced"] : [requested];
let failed = false;

for (const suite of suites) {
  try {
    await cleanupE2eDatabase(suite);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`E2E ${suite || "cleanup"} failed: ${redactConnectionSecrets(message)}`);
    failed = true;
  }
}

if (failed) process.exitCode = 1;
