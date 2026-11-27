import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { runScenarioDemos } from "../scenarios/demo";

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)("seed roster integration (requires DATABASE_URL)", () => {
  it("DB-generated December 2026 roster matches in-memory engine counts", async () => {
    const prisma = new PrismaClient();
    try {
      const roster = await prisma.roster.findUnique({
        where: { id: "roster_2026_12" },
        include: { _count: { select: { assignments: true, conflicts: true } } },
      });
      expect(roster).not.toBeNull();
      const { baseline } = runScenarioDemos();
      expect(roster!.status).toBe(baseline.status);
      expect(roster!._count.assignments).toBe(baseline.summary.totalAssignments);
      expect(roster!._count.conflicts).toBe(baseline.summary.totalConflicts);
    } finally {
      await prisma.$disconnect();
    }
  });
});
