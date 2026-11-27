import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { OnboardingWizard } from "./onboarding-wizard";

export const instant = false;

export default async function NewBrandPage() {
  await connection();
  const employees = await prisma.employee.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    select: { id: true, firstName: true, lastName: true, email: true },
  });

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Brands", href: "/brands" }, { label: "New brand" }]} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">Brand Onboarding</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Guided setup: brand, processes, assignments, operating days, and coverage.</p>
      </div>
      <OnboardingWizard employees={employees} />
    </div>
  );
}
