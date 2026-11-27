import { createE2eDatabase, redactConnectionSecrets } from "./e2e-database.mjs";

const suite = process.argv[2];

try {
  await createE2eDatabase(suite);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`E2E ${suite || "setup"} failed: ${redactConnectionSecrets(message)}`);
  console.error("Playwright was not started. A tracked database, if created, was preserved for inspection.");
  process.exitCode = 1;
}
