import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { EmployeesDirectory } from "./employees-directory";

export const instant = false;

export default async function EmployeesPage() {
  await connection();
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const [employees, brands, processes, pods, onLeaveCount] = await Promise.all([
    prisma.employee.findMany({
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      include: {
        brandAssignments: { include: { brand: true } },
        processAssignments: { include: { process: true } },
        podMemberships: { include: { pod: true } },
        leaveRequests: {
          where: { status: "APPROVED", startDate: { lte: today }, endDate: { gte: today } },
          select: { id: true },
          take: 1,
        },
      },
    }),
    prisma.brand.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, isActive: true } }),
    prisma.process.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, brandId: true, brand: { select: { name: true } } } }),
    prisma.pod.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, isActive: true } }),
    prisma.leaveRequest.findMany({
      where: { status: "APPROVED", startDate: { lte: today }, endDate: { gte: today }, employee: { status: "ACTIVE" } },
      distinct: ["employeeId"],
      select: { employeeId: true },
    }).then((rows) => rows.length),
  ]);

  const mapped = employees.map((e) => ({
    id: e.id,
    employeeCode: e.employeeCode,
    firstName: e.firstName,
    lastName: e.lastName,
    email: e.email,
    title: e.title,
    status: e.status as "ACTIVE" | "INACTIVE",
    brands: e.brandAssignments.filter((a) => a.status === "ACTIVE").map((a) => ({ id: a.brand.id, name: a.brand.name })),
    processes: e.processAssignments.filter((a) => a.status === "ACTIVE").map((a) => ({ id: a.process.id, name: a.process.name, brandId: a.process.brandId })),
    pods: e.podMemberships.filter((m) => m.isActive).map((m) => ({ id: m.pod.id, name: m.pod.name })),
    onLeaveToday: e.leaveRequests.length > 0,
  }));

  return (
    <EmployeesDirectory
      employees={mapped}
      brands={brands}
      processes={processes.map((p) => ({ id: p.id, name: p.name, brandId: p.brandId, brandName: p.brand.name }))}
      pods={pods}
      metrics={{
        total: employees.length,
        active: employees.filter((e) => e.status === "ACTIVE").length,
        inactive: employees.filter((e) => e.status === "INACTIVE").length,
        onLeave: onLeaveCount,
      }}
    />
  );
}