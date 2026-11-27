import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { PodsDirectory } from "./pods-directory";

export const instant = false;

export default async function PodsPage() {
  await connection();

  const [pods, brands, employees] = await Promise.all([
    prisma.pod.findMany({
      orderBy: { name: "asc" },
      include: {
        brand: { select: { id: true, name: true } },
        leadEmployee: { select: { id: true, firstName: true, lastName: true } },
        memberships: {
          include: {
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                status: true,
                brandAssignments: { where: { status: "ACTIVE" }, select: { brandId: true } },
                processAssignments: { where: { status: "ACTIVE" }, select: { process: { select: { id: true, brandId: true } } } },
              },
            },
          },
        },
      },
    }),
    prisma.brand.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        isActive: true,
        processes: { select: { id: true, name: true, isActive: true } },
      },
    }),
    prisma.employee.findMany({ where: { status: "ACTIVE" }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }], select: { id: true, firstName: true, lastName: true, employeeCode: true, brandAssignments: { where: { status: "ACTIVE" }, select: { brandId: true } }, podMemberships: { where: { isActive: true }, select: { pod: { select: { name: true } } } } } }),
  ]);

  const mapped = pods.map((p) => {
    const activeMembers = p.memberships.filter((m) => m.isActive);
    const activeEmployeeMembers = activeMembers.filter((m) => m.employee.status === "ACTIVE");
    const brandProcessIds = new Set((p.brand?.id ? brands.find((b) => b.id === p.brand?.id)?.processes.filter((pr) => pr.isActive).map((pr) => pr.id) ?? [] : []));
    const brandProcessCount = brandProcessIds.size;

    const eligibleForAnyBrandProcess = activeEmployeeMembers.filter((m) =>
      m.employee.processAssignments.some((pa) => brandProcessIds.has(pa.process.id)),
    ).length;
    const missingBrandAssignment = activeEmployeeMembers.filter((m) =>
      p.brandId ? !m.employee.brandAssignments.some((ba) => ba.brandId === p.brandId) : false,
    ).length;
    const noProcessEligibility = activeEmployeeMembers.filter((m) =>
      brandProcessCount > 0 && !m.employee.processAssignments.some((pa) => brandProcessIds.has(pa.process.id)),
    ).length;

    // Factual operational health: structural signals only.
    let health: "HEALTHY" | "AT_RISK" | "CRITICAL" = "HEALTHY";
    const reasons: string[] = [];
    if (!p.isActive) reasons.push("Pod is inactive; operational health is informational only.");
    if (activeEmployeeMembers.length === 0) { health = "CRITICAL"; reasons.push("No active employees in pod."); }
    if (p.brandId && brandProcessCount > 0 && eligibleForAnyBrandProcess === 0 && activeEmployeeMembers.length > 0) {
      health = "CRITICAL";
      reasons.push("No active pod employees are eligible for any active brand process.");
    }
    if (missingBrandAssignment > 0) {
      if (health !== "CRITICAL") health = "AT_RISK";
      reasons.push(`${missingBrandAssignment} active member(s) lack active assignment to the pod brand.`);
    }
    if (noProcessEligibility > 0 && activeEmployeeMembers.length > 0 && eligibleForAnyBrandProcess > 0) {
      if (health !== "CRITICAL") health = "AT_RISK";
      reasons.push(`${noProcessEligibility} active member(s) have no eligibility for active brand processes.`);
    }
    if (activeEmployeeMembers.length === 1 && brandProcessCount > 0) {
      if (health === "HEALTHY") health = "AT_RISK";
      reasons.push("Single-resource pod (only 1 active employee).");
    }
    if (reasons.length === 0) reasons.push("No structural staffing signals detected.");

    return {
      id: p.id,
      name: p.name,
      description: p.description,
      brandId: p.brandId,
      brandName: p.brand?.name ?? null,
      leadEmployeeId: p.leadEmployeeId,
      leadName: p.leadEmployee ? `${p.leadEmployee.firstName} ${p.leadEmployee.lastName}` : null,
      isActive: p.isActive,
      createdAt: p.createdAt.toISOString(),
      memberCount: activeMembers.length,
      activeMemberCount: activeEmployeeMembers.length,
      processCount: brandProcessCount,
      processNames: (p.brand?.id ? brands.find((b) => b.id === p.brand?.id)?.processes.filter((pr) => pr.isActive).map((pr) => pr.name) ?? [] : []),
      memberNames: activeMembers.map((m) => m.employee.firstName + " " + m.employee.lastName),
      eligibleForAnyBrandProcess,
      health,
      healthReasons: reasons,
    };
  });

  return <PodsDirectory pods={mapped} brands={brands.map((b) => ({ id: b.id, name: b.name, isActive: b.isActive, processes: b.processes.filter((p) => p.isActive).map((p) => ({ id: p.id, name: p.name })) }))} employees={employees.map((e) => ({ id: e.id, name: e.firstName + " " + e.lastName, employeeCode: e.employeeCode, brandIds: e.brandAssignments.map((ba) => ba.brandId), currentPodName: e.podMemberships[0]?.pod.name ?? null }))} />;
}