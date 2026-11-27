import { describe, expect, it, vi } from "vitest";

describe("development seed production guard", () => {
  it("refuses production execution before database work", async () => {
    vi.resetModules();
    const { assertDevelopmentSeedAllowed } = await import("../../prisma/seed");
    expect(() => assertDevelopmentSeedAllowed("production")).toThrow(
      /Refusing to run the destructive development seed in production/,
    );
  });

  it("allows development execution", async () => {
    vi.resetModules();
    const { assertDevelopmentSeedAllowed } = await import("../../prisma/seed");
    expect(() => assertDevelopmentSeedAllowed("development")).not.toThrow();
  });
});
