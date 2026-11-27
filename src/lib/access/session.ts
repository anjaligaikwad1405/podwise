import { auth } from "@/auth";
import { roleHasAnyPermission, roleHasPermission } from "./permissions";
import { AuthenticationError, AuthorizationError, type Actor, type Permission, type Role } from "./types";

const DEFAULT_ACTOR: Actor = {
  id: "local-system",
  name: "Local Admin",
  email: "admin@podwise.local",
  role: "ADMIN",
};

function isOpenMode(): boolean {
  // Open mode is permitted only for explicit local development.
  return process.env.NODE_ENV === "development" && process.env.PODWISE_AUTH_MODE !== "enforced";
}

async function actorFromAuthSession(): Promise<Actor | null> {
  try {
    const session = await auth();
    const user = session?.user;
    if (!user?.id || !user?.role) return null;
    if (user.disabled || user.isActive === false) return null;
    return {
      id: user.id,
      name: user.name ?? user.email ?? "User",
      email: user.email ?? null,
      role: user.role as Role,
    };
  } catch {
    return null;
  }
}

/**
 * Server-side actor resolution.
 * Prefers authenticated Auth.js session. Falls back to local admin only in open mode.
 */
export async function getCurrentActor(): Promise<Actor> {
  const sessionActor = await actorFromAuthSession();
  if (sessionActor) return sessionActor;
  if (isOpenMode()) return DEFAULT_ACTOR;
  throw new AuthenticationError();
}

export async function requirePermission(permission: Permission | Permission[]): Promise<Actor> {
  const actor = await getCurrentActor();
  const permissions = Array.isArray(permission) ? permission : [permission];
  const ok = Array.isArray(permission)
    ? roleHasAnyPermission(actor.role, permissions)
    : roleHasPermission(actor.role, permission);
  if (!ok) throw new AuthorizationError(permission);
  return actor;
}

export async function getCurrentActorSafe(): Promise<Actor | null> {
  try {
    return await getCurrentActor();
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<Actor> {
  const actor = await getCurrentActor();
  if (actor.id === DEFAULT_ACTOR.id && !isOpenMode()) throw new AuthenticationError();
  return actor;
}
