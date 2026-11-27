import { connection } from "next/server";
import { getScenarioContext } from "@/lib/actions/scenarios";
import { ScenarioWorkspace } from "./scenario-workspace";
import { getCurrentActorSafe } from "@/lib/access";

export const instant = false;

export default async function ScenariosPage() {
  await connection();
  const actor = await getCurrentActorSafe();
  const defaultMonth = 12;
  const defaultYear = 2026;
  const ctx = await getScenarioContext(defaultMonth, defaultYear);
  return (
    <ScenarioWorkspace
      initialMonth={defaultMonth}
      initialYear={defaultYear}
      initialContext={ctx.ok ? ctx.data : { employees: [], processes: [], brands: [] }}
      initialError={ctx.ok ? null : ctx.error}
      role={actor?.role}
    />
  );
}
