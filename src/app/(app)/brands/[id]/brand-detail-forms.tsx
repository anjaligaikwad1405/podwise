"use client";

import { useActionState } from "react";
import { assignEmployeeToProcess, createProcess, upsertCoverageRequirement, upsertWorkingRule, type ActionResult } from "@/lib/actions/brands";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

type Employee = { id: string; firstName: string; lastName: string };
const initial: ActionResult | null = null;
const days = ["SUNDAY","MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY"] as const;

function Msg({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  if (!state.ok) return <p className="text-xs text-red-600">{state.error}</p>;
  return <p className="text-xs text-emerald-600">Saved.</p>;
}

export function ProcessCreateForm({ brandId }: { brandId: string }) {
  const [state, action, pending] = useActionState(async (_: ActionResult | null, fd: FormData) => createProcess(fd), initial);
  return (
    <form action={action} className="grid gap-3 md:grid-cols-2">
      <input type="hidden" name="brandId" value={brandId} />
      <div className="space-y-1"><Label>Process name</Label><Input name="name" required /></div>
      <div className="space-y-1"><Label>Description</Label><Input name="description" /></div>
      <div className="md:col-span-2"><Msg state={state} /></div>
      <div className="md:col-span-2"><Button type="submit" disabled={pending}>{pending ? "Adding..." : "Add process"}</Button></div>
    </form>
  );
}

export function AssignEmployeeForm({ processId, employees }: { processId: string; employees: Employee[] }) {
  const [state, action, pending] = useActionState(async (_: ActionResult | null, fd: FormData) => assignEmployeeToProcess(fd), initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="processId" value={processId} />
      <Label>Assign employee to process</Label>
      <Select name="employeeId" required defaultValue=""><option value="">Select employee</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}</Select>
      <Msg state={state} />
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>{pending ? "Saving..." : "Assign"}</Button>
    </form>
  );
}

export function WorkingRuleForm({ processId }: { processId: string }) {
  const [state, action, pending] = useActionState(async (_: ActionResult | null, fd: FormData) => upsertWorkingRule(fd), initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="processId" value={processId} />
      <Label>Working rule</Label>
      <Select name="dayOfWeek" defaultValue="MONDAY">{days.map((d) => <option key={d} value={d}>{d}</option>)}</Select>
      <Select name="isWorkingDay" defaultValue="true"><option value="true">Working day</option><option value="false">Off day</option></Select>
      <Msg state={state} />
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>{pending ? "Saving..." : "Save rule"}</Button>
    </form>
  );
}

export function CoverageForm({ brandId, processId }: { brandId: string; processId: string }) {
  const [state, action, pending] = useActionState(async (_: ActionResult | null, fd: FormData) => upsertCoverageRequirement(fd), initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="brandId" value={brandId} />
      <input type="hidden" name="processId" value={processId} />
      <Label>Coverage requirement</Label>
      <Input name="minEmployees" type="number" min={0} defaultValue={1} />
      <Msg state={state} />
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>{pending ? "Saving..." : "Save coverage"}</Button>
    </form>
  );
}
