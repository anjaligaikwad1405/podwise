import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";
import { getCurrentActorSafe } from "@/lib/access";
import { roleHasPermission } from "@/lib/access/permissions";

function csvEscape(value: unknown) {
  const s = String(value ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActorSafe();
  if (!actor) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!roleHasPermission(actor.role, "rosters:view")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const type = new URL(request.url).searchParams.get("type") || "assignments";
  const roster = await prisma.roster.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!roster) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (type === "conflicts") {
    const conflicts = await prisma.rosterConflict.findMany({
      where: { rosterId: id },
      include: { brand: true, process: true, employee: true },
      orderBy: [{ date: "asc" }, { severity: "asc" }],
    });
    const header = ["date", "severity", "status", "brand", "process", "employee", "requiredCount", "availableCount", "reason", "suggestions"];
    const rows = conflicts.map((c) => [
      toDateKeyUTC(c.date), c.severity, c.status, c.brand?.name ?? "", c.process?.name ?? "",
      c.employee ? `${c.employee.firstName} ${c.employee.lastName}` : "", c.requiredCount ?? "", c.availableCount ?? "",
      c.reason, c.suggestions.join(" | "),
    ]);
    const csv = [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${roster.name}-conflicts.csv"` } });
  }

  const assignments = await prisma.rosterAssignment.findMany({
    where: { rosterId: id },
    include: { employee: true, brand: true, process: true, pod: true },
    orderBy: [{ date: "asc" }, { brand: { name: "asc" } }, { process: { name: "asc" } }],
  });
  const header = ["date", "employeeCode", "employeeName", "brand", "process", "pod", "source", "notes"];
  const rows = assignments.map((a) => [
    toDateKeyUTC(a.date), a.employee.employeeCode, `${a.employee.firstName} ${a.employee.lastName}`,
    a.brand.name, a.process.name, a.pod?.name ?? "", a.source, a.notes ?? "",
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${roster.name}-assignments.csv"` } });
}
