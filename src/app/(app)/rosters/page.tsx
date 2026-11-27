import Link from "next/link";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GenerateRosterForm } from "./generate-roster-form";
import { getCurrentActorSafe } from "@/lib/access";
import { roleHasPermission } from "@/lib/access/permissions";

export const instant = false;

const statusTone = {
  DRAFT: "default",
  GENERATED: "green",
  NEEDS_REVIEW: "amber",
  PUBLISHED: "green",
  INVALID: "red",
} as const;

export default async function RostersPage() {
  await connection();
  const actor = await getCurrentActorSafe();
  const canGenerate = actor ? roleHasPermission(actor.role, "rosters:generate") : false;
  const rosters = await prisma.roster.findMany({
    orderBy: [{ year: "desc" }, { month: "desc" }, { createdAt: "desc" }],
    include: { _count: { select: { assignments: true, conflicts: true } } },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">Rosters</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Generate monthly rosters, review conflicts, edit assignments, and revalidate.</p>
      </div>

      {canGenerate && (
        <Card>
          <CardHeader><CardTitle>Generate roster</CardTitle></CardHeader>
          <CardContent><GenerateRosterForm /></CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Roster history ({rosters.length})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Period</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Assignments</th>
                <th className="py-2 pr-3">Conflicts</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rosters.map((r) => (
                <tr key={r.id} className="border-b border-zinc-100 dark:border-zinc-900">
                  <td className="py-2 pr-3 font-medium text-zinc-900 dark:text-zinc-100">{r.name}</td>
                  <td className="py-2 pr-3">{r.year}-{String(r.month).padStart(2, "0")}</td>
                  <td className="py-2 pr-3"><Badge tone={statusTone[r.status]}>{r.status}</Badge></td>
                  <td className="py-2 pr-3">{r._count.assignments}</td>
                  <td className="py-2 pr-3">{r._count.conflicts}</td>
                  <td className="py-2"><Link href={`/rosters/${r.id}`} className="underline">Open</Link></td>
                </tr>
              ))}
              {rosters.length === 0 && <tr><td colSpan={6} className="py-4 text-zinc-500">No rosters yet. Generate one above.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
