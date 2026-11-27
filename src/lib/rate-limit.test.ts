import { beforeEach, describe, expect, it, vi } from "vitest";

const queryRaw = vi.fn();
const deleteMany = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => queryRaw(...args),
    rateLimitRecord: { deleteMany: (...args: unknown[]) => deleteMany(...args) },
  },
}));

import { consumeRateLimit, hashRateLimitIdentifier } from "./rate-limit";

describe("persistent rate limiting", () => {
  beforeEach(() => {
    queryRaw.mockReset();
    deleteMany.mockReset();
    deleteMany.mockResolvedValue({ count: 0 });
  });

  it("rejects repeated attempts over the limit", async () => {
    queryRaw.mockResolvedValue([{ count: 11, expiresAt: new Date(Date.now() + 60_000) }]);
    const result = await consumeRateLimit("login-account", "person@example.com", 10, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.limit).toBe(10);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("allows concurrent attempts within the limit", async () => {
    queryRaw
      .mockResolvedValueOnce([{ count: 1, expiresAt: new Date(Date.now() + 60_000) }])
      .mockResolvedValueOnce([{ count: 2, expiresAt: new Date(Date.now() + 60_000) }]);
    const [first, second] = await Promise.all([
      consumeRateLimit("login-ip", "203.0.113.10", 10, 60_000),
      consumeRateLimit("login-ip", "203.0.113.10", 10, 60_000),
    ]);
    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
  });

  it("stores only hashed identifiers", () => {
    expect(hashRateLimitIdentifier(" Person@Example.com ")).not.toContain("person");
    expect(hashRateLimitIdentifier("Person@Example.com")).toHaveLength(64);
  });
});
