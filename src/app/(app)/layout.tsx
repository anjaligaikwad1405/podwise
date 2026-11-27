import { AppShell } from "@/components/app-shell";
import { getCurrentActorSafe } from "@/lib/access";
import { connection } from "next/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const actor = await getCurrentActorSafe();
  return <AppShell user={actor ? { name: actor.name, email: actor.email ?? null, role: actor.role } : null}>{children}</AppShell>;
}
