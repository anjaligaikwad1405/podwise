"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { createAndGenerateRoster, type ActionResult } from "@/lib/actions/rosters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

type State = ActionResult<{ rosterId: string }> | null;
const initial: State = null;
const months = [
  "January","February","March","April","May","June","July","August","September","October","November","December",
];

export function GenerateRosterForm() {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (_: State, fd: FormData) => {
    const res = await createAndGenerateRoster(fd);
    if (res.ok) router.push(`/rosters/${res.data.rosterId}`);
    return res;
  }, initial);

  const now = new Date();
  return (
    <form action={action} className="grid gap-3 md:grid-cols-4">
      <div className="space-y-1 md:col-span-2">
        <Label htmlFor="name">Roster name</Label>
        <Input id="name" name="name" placeholder="e.g. April 2026 Operations" required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="month">Month</Label>
        <Select id="month" name="month" defaultValue={String(now.getMonth() + 1)}>
          {months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="year">Year</Label>
        <Input id="year" name="year" type="number" defaultValue={now.getFullYear()} min={2020} max={2100} required />
      </div>
      {state && !state.ok && <p className="text-sm text-red-600 md:col-span-4">{state.error}</p>}
      <div className="md:col-span-4">
        <Button type="submit" disabled={pending}>{pending ? "Generating..." : "Generate roster"}</Button>
      </div>
    </form>
  );
}
