import { beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.fn();
vi.mock("@/auth", () => ({ auth: (...args: unknown[]) => authMock(...args) }));

import { actionErrorFromAuth, getCurrentActor, requirePermission, requireRole, requireUser } from "./index";
import { AuthenticationError, AuthorizationError } from "./types";

describe("access session guards", () => {
  beforeEach(() => {
    authMock.mockReset();
    process.env.PODWISE_AUTH_MODE = "enforced";
  });

  it("throws AuthenticationError when unauthenticated in enforced mode", async () => {
    authMock.mockResolvedValue(null);
    await expect(getCurrentActor()).rejects.toBeInstanceOf(AuthenticationError);
    await expect(requireUser()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it("throws AuthenticationError when session user is disabled", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", role: "ADMIN", isActive: true, disabled: true } });
    await expect(getCurrentActor()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it("returns actor for valid session", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", name: "A", email: "a@b.com", role: "MANAGER", isActive: true } });
    const actor = await requireUser();
    expect(actor).toMatchObject({ id: "u1", role: "MANAGER" });
  });

  it("requirePermission allows ADMIN and denies VIEWER for mutations", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", name: "A", email: "a@b.com", role: "VIEWER", isActive: true } });
    await expect(requirePermission("employees:manage")).rejects.toBeInstanceOf(AuthorizationError);

    authMock.mockResolvedValue({ user: { id: "u2", name: "B", email: "b@b.com", role: "ADMIN", isActive: true } });
    await expect(requirePermission("employees:manage")).resolves.toMatchObject({ role: "ADMIN" });
  });

  it("MANAGER cannot manage users", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", name: "M", email: "m@b.com", role: "MANAGER", isActive: true } });
    await expect(requirePermission("users:manage")).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("VIEWER can view but cannot mutate/publish/override/apply", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", name: "V", email: "v@b.com", role: "VIEWER", isActive: true } });
    await expect(requirePermission("rosters:view")).resolves.toBeTruthy();
    await expect(requirePermission("rosters:generate")).rejects.toBeInstanceOf(AuthorizationError);
    await expect(requirePermission("rosters:publish")).rejects.toBeInstanceOf(AuthorizationError);
    await expect(requirePermission("rosters:override")).rejects.toBeInstanceOf(AuthorizationError);
    await expect(requirePermission("scenarios:apply")).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("requireRole enforces role", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", name: "M", email: "m@b.com", role: "MANAGER", isActive: true } });
    await expect(requireRole("ADMIN")).rejects.toBeInstanceOf(AuthorizationError);
    await expect(requireRole(["ADMIN", "MANAGER"])).resolves.toMatchObject({ role: "MANAGER" });
  });

  it("actionErrorFromAuth maps errors to safe messages", () => {
    expect(actionErrorFromAuth(new AuthenticationError())).toEqual({ ok: false, error: "Authentication required." });
    expect(actionErrorFromAuth(new AuthorizationError("employees:manage"))).toEqual({ ok: false, error: "You do not have permission to perform this action." });
    expect(actionErrorFromAuth(new Error("boom"))).toBeNull();
  });
});
