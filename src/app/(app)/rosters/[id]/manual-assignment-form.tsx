"use client";

import { useActionState } from "react";
import { addManualAssignment, type ActionResult } from "@/lib/actions/rosters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

const initial: ActionResult | null = null;

export function ManualAssignmentForm({ rosterId, employees, processes }: { rosterId: string; employees: { id: string; name: string }[]; processes: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(async (_: ActionResult | null, fd: FormData) => addManualAssignment(fd), initial);

  return (
    <form action={action} className="grid gap-3 md:grid-cols-4">
      <input type="hidden" name="rosterId" value={rosterId} />
      <div className="space-y-1">
        <Label>Employee</Label>
        <Select name="employeeId" required defaultValue="">
          <option value="">Select employee</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </Select>
      </div>
      <div className="space-y-1 md:col-span-2">
        <Label>Process</Label>
        <Select name="processId" required defaultValue="">
          <option value="">Select brand / process</option>
          {processes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </div>
      <div className="space-y-1">
        <Label>Date</Label>
        <Input name="date" type="date" required />
      </div>
      {state && !state.ok && <p className="text-sm text-red-600 md:col-span-4">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-600 md:col-span-4">Assignment added and roster revalidated.</p>}
      <div className="md:col-span-4">
        <Button type="submit" disabled={pending}>{pending ? "Adding..." : "Add manual assignment"}</Button>
      </div>
    </form>
  );
}
