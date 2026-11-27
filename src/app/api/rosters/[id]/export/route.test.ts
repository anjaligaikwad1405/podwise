import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: {
    roster: { findUnique: vi.fn() },
    rosterAssignment: { findMany: vi.fn() },
    rosterConflict: { findMany: vi.fn() },
  },
}));

vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { GET } from "@/app/api/rosters/[id]/export/route";

describe("GET /api/rosters/[id]/export", () => {
  beforeEach(() => {
    authMock.mockReset();
    prismaMock.roster.findUnique.mockReset();
  });

  it("returns 401 when unauthenticated", async () => {
    authMock.mockResolvedValue(null);
    const res = await GET(new Request("http://localhost/api/rosters/r1/export"), { params: Promise.resolve({ id: "r1" }) });
    expect(res.status).toBe(401);
  });

  it("returns 401 when session is disabled", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", role: "ADMIN", isActive: false, disabled: true } });
    const res = await GET(new Request("http://localhost/api/rosters/r1/export"), { params: Promise.resolve({ id: "r1" }) });
    expect(res.status).toBe(401);
  });
});
