import { notFound } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";

export const instant = false;

export default async function RosterPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const roster = await prisma.roster.findUnique({
    where: { id },
    include: { assignments: { include: { employee: true, brand: true, process: true }, orderBy: [{ date: "asc" }, { employee: { lastName: "asc" } }] } },
  });
  if (!roster) notFound();

  const byDate = new Map<string, typeof roster.assignments>();
  const byEmployee = new Map<string, { name: string; rows: typeof roster.assignments }>();
  for (const a of roster.assignments) {
    const d = toDateKeyUTC(a.date);
    const arr = byDate.get(d) ?? []; arr.push(a); byDate.set(d, arr);
    const key = a.employeeId;
    const g = byEmployee.get(key) ?? { name: `${a.employee.firstName} ${a.employee.lastName}`, rows: [] };
    g.rows.push(a); byEmployee.set(key, g);
  }

  return (
    <div className="space-y-8 print:space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{roster.name} — Print view</h1>
        <p className="text-sm text-zinc-500">{roster.month}/{roster.year} · Status: {roster.status} · Assignments: {roster.assignments.length}</p>
        <p className="text-xs text-zinc-500 no-print mt-1">Use browser print (Ctrl/Cmd+P). Navigation is hidden in print mode.</p>
      </div>

      <section>
        <h2 className="text-lg font-semibold mb-2">Company-wide view</h2>
        <table className="w-full text-sm border-collapse">
          <thead><tr className="border-b border-zinc-300"><th className="text-left py-1 pr-2">Date</th><th className="text-left py-1 pr-2">Employee</th><th className="text-left py-1 pr-2">Brand</th><th className="text-left py-1 pr-2">Process</th><th className="text-left py-1">Source</th></tr></thead>
          <tbody>
            {Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0])).flatMap(([d, rows]) => rows.map((a, i) => (
              <tr key={a.id} className="border-b border-zinc-100">
                <td className="py-1 pr-2">{i === 0 ? d : ""}</td>
                <td className="py-1 pr-2">{a.employee.firstName} {a.employee.lastName}</td>
                <td className="py-1 pr-2">{a.brand.name}</td>
                <td className="py-1 pr-2">{a.process.name}</td>
                <td className="py-1">{a.source}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-2">Employee-wise view</h2>
        {Array.from(byEmployee.values()).sort((a, b) => a.name.localeCompare(b.name)).map((g) => (
          <div key={g.name} className="mb-4 break-inside-avoid">
            <h3 className="font-medium">{g.name} <span className="text-zinc-500">({g.rows.length} days)</span></h3>
            <table className="w-full text-sm border-collapse">
              <thead><tr className="border-b border-zinc-300"><th className="text-left py-1 pr-2">Date</th><th className="text-left py-1 pr-2">Brand</th><th className="text-left py-1 pr-2">Process</th><th className="text-left py-1">Source</th></tr></thead>
              <tbody>{g.rows.map((a) => <tr key={a.id} className="border-b border-zinc-100"><td className="py-1 pr-2">{toDateKeyUTC(a.date)}</td><td className="py-1 pr-2">{a.brand.name}</td><td className="py-1 pr-2">{a.process.name}</td><td className="py-1">{a.source}</td></tr>)}</tbody>
            </table>
          </div>
        ))}
      </section>
    </div>
  );
}
