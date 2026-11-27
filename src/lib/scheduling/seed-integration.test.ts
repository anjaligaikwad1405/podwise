import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDisposableDb } from "@/lib/test-utils/disposable-db";
import { runScenarioDemos } from "../scenarios/demo";

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)("seed roster integration (requires local PostgreSQL)", () => {
  it("isolated seeded December 2026 roster matches in-memory engine counts", async () => {
    const db = await createDisposableDb();
    try {
      const tsxCli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
      const seed = spawnSync(process.execPath, [tsxCli, path.join(process.cwd(), "prisma", "seed.ts")], {
        cwd: process.cwd(),
        encoding: "utf8",
        env: {
          ...process.env,
          NODE_ENV: "test",
          DATABASE_URL: db.databaseUrl,
          DIRECT_URL: db.directUrl,
        },
      });
      if (seed.error || seed.status !== 0) {
        const output = `${seed.stdout || ""}\n${seed.stderr || ""}`.replace(
          /(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s/]+@/gi,
          "$1[redacted]@",
        );
        throw new Error(`Isolated development fixture seed failed: ${output.slice(-4000)}`);
      }

      const roster = await db.prisma.roster.findUnique({
        where: { id: "roster_2026_12" },
        include: { _count: { select: { assignments: true, conflicts: true } } },
      });
      expect(roster).not.toBeNull();
      const { baseline } = runScenarioDemos();
      expect(roster!.status).toBe(baseline.status);
      expect(roster!._count.assignments).toBe(baseline.summary.totalAssignments);
      expect(roster!._count.conflicts).toBe(baseline.summary.totalConflicts);
    } finally {
      await db.cleanup();
    }
  }, 180_000);
});
