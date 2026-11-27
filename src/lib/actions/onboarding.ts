"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { onboardingSchema, type OnboardingInput } from "@/lib/validators";
import { actionErrorFromAuth, requirePermission } from "@/lib/access";

export type ActionResult = { ok: true; brandId: string } | { ok: false; error: string };

export async function createBrandOnboarding(input: OnboardingInput): Promise<ActionResult> {
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const data = parsed.data;

  try {
    await requirePermission("brands:manage");
    const brandId = await prisma.$transaction(async (tx) => {
      const brand = await tx.brand.create({
        data: {
          name: data.brand.name,
          slug: data.brand.slug,
          description: data.brand.description || null,
          isActive: true,
        },
      });

      const processes = [] as { id: string; index: number }[];
      for (let i = 0; i < data.processes.length; i++) {
        const p = data.processes[i];
        const created = await tx.process.create({
          data: {
            brandId: brand.id,
            name: p.name,
            description: p.description || null,
            isActive: true,
          },
        });
        processes.push({ id: created.id, index: i });
      }

      // Assignments
      for (const assignment of data.assignments) {
        const processIds = assignment.processIndexes
          .map((idx) => processes.find((p) => p.index === idx)?.id)
          .filter((id): id is string => !!id);
        if (processIds.length === 0) continue;

        await tx.employeeBrandAssignment.upsert({
          where: { employeeId_brandId: { employeeId: assignment.employeeId, brandId: brand.id } },
          update: { status: "ACTIVE" },
          create: { employeeId: assignment.employeeId, brandId: brand.id, status: "ACTIVE" },
        });

        for (const processId of processIds) {
          await tx.employeeProcessAssignment.upsert({
            where: { employeeId_processId: { employeeId: assignment.employeeId, processId } },
            update: { status: "ACTIVE" },
            create: { employeeId: assignment.employeeId, processId, status: "ACTIVE" },
          });
        }
      }

      // Operating rules + coverage
      for (const rule of data.operatingRules) {
        const processId = processes.find((p) => p.index === rule.processIndex)?.id;
        if (!processId) continue;
        for (const day of rule.days) {
          await tx.workingRule.create({
            data: {
              processId,
              dayOfWeek: day.dayOfWeek,
              isWorkingDay: day.isWorkingDay,
            },
          });
        }
        await tx.coverageRequirement.create({
          data: {
            brandId: brand.id,
            processId,
            minEmployees: rule.minEmployees,
            isActive: true,
          },
        });
      }

      return brand.id;
    });

    revalidatePath("/brands");
    revalidatePath("/employees");
    return { ok: true, brandId };
  } catch (e: unknown) {
    const authErr = actionErrorFromAuth(e);
    if (authErr) return authErr;
    const err = e as { code?: string };
    if (err?.code === "P2002") return { ok: false, error: "Brand name/slug or process name already exists" };
    return { ok: false, error: "Failed to create brand onboarding" };
  }
}
