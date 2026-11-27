import { describe, expect, it } from "vitest";
import { listPermissionsForRole, roleHasAnyPermission, roleHasPermission } from "./permissions";
import { ROLES } from "./types";

describe("RBAC permissions", () => {
  it("defines exactly ADMIN, MANAGER, VIEWER roles", () => {
    expect([...ROLES].sort()).toEqual(["ADMIN", "MANAGER", "VIEWER"].sort());
  });

  it("ADMIN has full administrative permissions", () => {
    expect(roleHasPermission("ADMIN", "users:manage")).toBe(true);
    expect(roleHasPermission("ADMIN", "rosters:publish")).toBe(true);
    expect(roleHasPermission("ADMIN", "rosters:override")).toBe(true);
    expect(roleHasPermission("ADMIN", "scenarios:apply")).toBe(true);
    expect(roleHasPermission("ADMIN", "employees:manage")).toBe(true);
  });

  it("MANAGER can manage operations but cannot manage users", () => {
    expect(roleHasPermission("MANAGER", "users:manage")).toBe(false);
    expect(roleHasPermission("MANAGER", "employees:manage")).toBe(true);
    expect(roleHasPermission("MANAGER", "brands:manage")).toBe(true);
    expect(roleHasPermission("MANAGER", "pods:manage")).toBe(true);
    expect(roleHasPermission("MANAGER", "rosters:generate")).toBe(true);
    expect(roleHasPermission("MANAGER", "rosters:edit")).toBe(true);
    expect(roleHasPermission("MANAGER", "rosters:validate")).toBe(true);
    expect(roleHasPermission("MANAGER", "rosters:publish")).toBe(true);
    expect(roleHasPermission("MANAGER", "rosters:override")).toBe(true);
    expect(roleHasPermission("MANAGER", "scenarios:manage")).toBe(true);
    expect(roleHasPermission("MANAGER", "scenarios:apply")).toBe(true);
  });

  it("VIEWER is read-only", () => {
    const perms = listPermissionsForRole("VIEWER");
    expect(perms.every((p) => p.endsWith(":view"))).toBe(true);
    expect(roleHasPermission("VIEWER", "employees:manage")).toBe(false);
    expect(roleHasPermission("VIEWER", "rosters:generate")).toBe(false);
    expect(roleHasPermission("VIEWER", "rosters:edit")).toBe(false);
    expect(roleHasPermission("VIEWER", "rosters:publish")).toBe(false);
    expect(roleHasPermission("VIEWER", "rosters:override")).toBe(false);
    expect(roleHasPermission("VIEWER", "scenarios:manage")).toBe(false);
    expect(roleHasPermission("VIEWER", "scenarios:apply")).toBe(false);
  });

  it("roleHasAnyPermission works", () => {
    expect(roleHasAnyPermission("VIEWER", ["rosters:edit", "rosters:view"])).toBe(true);
    expect(roleHasAnyPermission("VIEWER", ["rosters:edit", "rosters:publish"])).toBe(false);
  });

  it.each([
    ["ADMIN", [
      "dashboard:view", "employees:view", "employees:manage", "brands:view", "brands:manage",
      "pods:view", "pods:manage", "processes:manage", "staffing:configure", "rosters:view",
      "rosters:generate", "rosters:edit", "rosters:override", "rosters:validate", "rosters:publish",
      "scenarios:view", "scenarios:manage", "scenarios:apply", "users:manage", "audit:view",
    ]],
    ["MANAGER", [
      "dashboard:view", "employees:view", "employees:manage", "brands:view", "brands:manage",
      "pods:view", "pods:manage", "processes:manage", "staffing:configure", "rosters:view",
      "rosters:generate", "rosters:edit", "rosters:override", "rosters:validate", "rosters:publish",
      "scenarios:view", "scenarios:manage", "scenarios:apply", "audit:view",
    ]],
    ["VIEWER", [
      "dashboard:view", "employees:view", "brands:view", "pods:view", "rosters:view",
      "scenarios:view", "audit:view",
    ]],
  ] as const)("matches the complete %s permission policy", (role, expectedPermissions) => {
    expect([...listPermissionsForRole(role)].sort()).toEqual([...expectedPermissions].sort());
  });
});
