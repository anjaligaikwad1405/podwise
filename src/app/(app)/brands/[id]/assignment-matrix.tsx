"use client";

import { useTransition } from "react";
import { toggleProcessAssignment } from "@/lib/actions/brands";
import { useToast } from "@/components/ui/toast";

type Props = {
  brandId: string;
  processes: { id: string; name: string }[];
  employees: { id: string; name: string }[];
  assigned: string[]; // `${employeeId}|${processId}`
};

export function AssignmentMatrix({ brandId, processes, employees, assigned }: Props) {
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const assignedSet = new Set(assigned);

  function toggle(employeeId: string, processId: string) {
    const fd = new FormData();
    fd.set("employeeId", employeeId);
    fd.set("processId", processId);
    fd.set("brandId", brandId);
    start(async () => {
      const res = await toggleProcessAssignment(fd);
      if (!res.ok) toast({ title: res.error, tone: "error" });
    });
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800">
            <th className="py-2 pr-3 sticky left-0 bg-white dark:bg-zinc-950">Employee</th>
            {processes.map((p) => <th key={p.id} className="py-2 px-2 text-center min-w-24">{p.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {employees.map((e) => (
            <tr key={e.id} className="border-b border-zinc-100 dark:border-zinc-900">
              <td className="py-2 pr-3 sticky left-0 bg-white dark:bg-zinc-950 font-medium">{e.name}</td>
              {processes.map((p) => {
                const on = assignedSet.has(`${e.id}|${p.id}`);
                return (
                  <td key={p.id} className="py-2 px-2 text-center">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => toggle(e.id, p.id)}
                      className={`h-7 w-7 rounded border text-xs font-medium ${on ? "bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-900/40 dark:border-emerald-700 dark:text-emerald-200" : "bg-zinc-50 border-zinc-200 text-zinc-400 dark:bg-zinc-900 dark:border-zinc-700"}`}
                      aria-label={`${on ? "Remove" : "Assign"} ${e.name} ${on ? "from" : "to"} ${p.name}`}
                    >
                      {on ? "✓" : "—"}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {employees.length === 0 && <p className="text-sm text-zinc-500 py-2">No active employees.</p>}
    </div>
  );
}
