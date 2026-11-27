import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDateKeyUTC } from "@/lib/scheduling/date-utils";
import { computeBrandHealth } from "@/lib/brands/health";
import { BrandsDirectory } from "./brands-directory";

export const instant = false;

export default async function BrandsPage() {
  await connection();
  const now = new Date();
  const refMonth = now.getUTCMonth() + 1;
  const refYear = now.getUTCFullYear();

  const [brands, conflicts] = await Promise.all([
    prisma.brand.findMany({
      orderBy: { name: "asc" },
      include: {
        processes: {
          orderBy: { name: "asc" },
          include: {
            workingRules: { select: { dayOfWeek: true, isWorkingDay: true } },
            coverageRequirements: { select: { dayOfWeek: true, date: true, minEmployees: true, isActive: true } },
            processAssignments: {
              where: { status: "ACTIVE", employee: { status: "ACTIVE" } },
              select: { employeeId: true, employee: { select: { brandAssignments: { where: { status: "ACTIVE" }, select: { brandId: true } } } } },
            },
          },
        },
        brandAssignments: { where: { status: "ACTIVE" }, select: { employeeId: true } },
        _count: { select: { processes: true, brandAssignments: true } },
      },
    }),
    prisma.rosterConflict.findMany({
      where: { status: "UNRESOLVED" },
      select: { brandId: true, processId: true, date: true, severity: true, reason: true },
    }),
  ]);

  const mapped = brands.map((b) => {
    const processes = b.processes.map((p) => {
      const activeEligibleEmployeeIds = Array.from(new Set(
        p.processAssignments
          .filter((a) => a.employee.brandAssignments.some((ba) => ba.brandId === b.id))
          .map((a) => a.employeeId),
      ));
      return {
        id: p.id,
        name: p.name,
        isActive: p.isActive,
        workingRules: p.workingRules.map((r) => ({ dayOfWeek: r.dayOfWeek, isWorkingDay: r.isWorkingDay })),
        coverageRequirements: p.coverageRequirements.map((c) => ({ dayOfWeek: c.dayOfWeek, date: c.date ? toDateKeyUTC(c.date) : null, minEmployees: c.minEmployees, isActive: c.isActive })),
        activeEligibleEmployeeIds,
      };
    });

    const brandConflicts = conflicts
      .filter((c) => c.brandId === b.id)
      .map((c) => ({ severity: c.severity as "CRITICAL" | "WARNING", reason: c.reason, processId: c.processId, date: toDateKeyUTC(c.date) }));

    const health = computeBrandHealth({
      id: b.id,
      isActive: b.isActive,
      processes,
      unresolvedConflicts: brandConflicts,
      referenceMonth: refMonth,
      referenceYear: refYear,
    });

    const totalActiveProcesses = processes.filter((p) => p.isActive).length;
    const coveredActiveProcesses = processes.filter((p) => p.isActive && p.activeEligibleEmployeeIds.length > 0).length;

    return {
      id: b.id,
      name: b.name,
      slug: b.slug,
      description: b.description,
      isActive: b.isActive,
      createdAt: b.createdAt.toISOString(),
      processCount: b._count.processes,
      activeProcessCount: totalActiveProcesses,
      employeeCount: b._count.brandAssignments,
      activeEmployeeCount: b.brandAssignments.length,
      coveredActiveProcesses,
      totalActiveProcesses,
      processNames: processes.map((p) => p.name),
      health: health.level,
      healthReasons: health.reasons,
      healthMetrics: health.metrics,
    };
  });

  return <BrandsDirectory brands={mapped} referenceMonth={refMonth} referenceYear={refYear} />;
}