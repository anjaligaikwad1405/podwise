export const ROLES = ["ADMIN", "MANAGER", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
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
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type Actor = {
  id: string;
  name: string;
  email?: string | null;
  role: Role;
};

export class AuthorizationError extends Error {
  code = "FORBIDDEN" as const;
  permission: Permission | Permission[] | string | string[];
  constructor(permission: Permission | Permission[] | string | string[]) {
    const list = Array.isArray(permission) ? permission.join(", ") : permission;
    super(`Missing permission: ${list}`);
    this.name = "AuthorizationError";
    this.permission = permission;
  }
}

export class AuthenticationError extends Error {
  code = "UNAUTHORIZED" as const;
  constructor(message = "Authentication required") {
    super(message);
    this.name = "AuthenticationError";
  }
}
