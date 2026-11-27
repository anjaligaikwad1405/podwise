import type { Permission, Role } from "./types";

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: [
    "dashboard:view",
    "employees:view",
    "employees:manage",
    "brands:view",
    "brands:manage",
    "pods:view",
    "pods:manage",
    "processes:manage",
    "staffing:configure",
    "rosters:view",
    "rosters:generate",
    "rosters:edit",
    "rosters:override",
    "rosters:validate",
    "rosters:publish",
    "scenarios:view",
    "scenarios:manage",
    "scenarios:apply",
    "users:manage",
    "audit:view",
  ],
  MANAGER: [
    "dashboard:view",
    "employees:view",
    "employees:manage",
    "brands:view",
    "brands:manage",
    "pods:view",
    "pods:manage",
    "processes:manage",
    "staffing:configure",
    "rosters:view",
    "rosters:generate",
    "rosters:edit",
    "rosters:override",
    "rosters:validate",
    "rosters:publish",
    "scenarios:view",
    "scenarios:manage",
    "scenarios:apply",
    "audit:view",
  ],
  VIEWER: [
    "dashboard:view",
    "employees:view",
    "brands:view",
    "pods:view",
    "rosters:view",
    "scenarios:view",
    "audit:view",
  ],
};

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function roleHasAnyPermission(role: Role, permissions: Permission[]): boolean {
  return permissions.some((p) => roleHasPermission(role, p));
}

export function listPermissionsForRole(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}
