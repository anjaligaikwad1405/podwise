export { getCurrentActor, getCurrentActorSafe, requirePermission, requireUser } from "./session";
export { roleHasAnyPermission, roleHasPermission, listPermissionsForRole } from "./permissions";
export { AuthenticationError, AuthorizationError, PERMISSIONS, ROLES } from "./types";
export type { Actor, Permission, Role } from "./types";

export async function requireRole(role: import("./types").Role | import("./types").Role[]) {
  const { getCurrentActor } = await import("./session");
  const { AuthorizationError } = await import("./types");
  const actor = await getCurrentActor();
  const roles = Array.isArray(role) ? role : [role];
  if (!roles.includes(actor.role)) {
    throw new AuthorizationError(roles.map((r) => `role:${r}`));
  }
  return actor;
}

export function actionErrorFromAuth(error: unknown): { ok: false; error: string } | null {
  if (error instanceof Error && error.name === "AuthenticationError") {
    return { ok: false, error: "Authentication required." };
  }
  if (error instanceof Error && error.name === "AuthorizationError") {
    return { ok: false, error: "You do not have permission to perform this action." };
  }
  return null;
}
