"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteAssignment } from "@/lib/actions/rosters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Assignment = {
  id: string;
  date: string;
  employeeId: string;
  employeeName: string;
  brandId: string;
  brandName: string;
  processId: string;
  processName: string;
  podId: string | null;
  podName: string | null;
  source: "GENERATED" | "MANUAL";
};

type Pod = { id: string; name: string; memberIds: string[] };

const VIEWS = ["company", "pod", "brand", "process", "employee"] as const;
type View = (typeof VIEWS)[number];
const labels: Record<View, string> = {
  company: "Company-wide",
  pod: "Pod-wise",
  brand: "Brand-wise",
  process: "Process-wise",
  employee: "Employee-wise",
};

function DeleteButton({ rosterId, assignmentId }: { rosterId: string; assignmentId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => start(async () => { await deleteAssignment(new FormDataBuilder(rosterId, assignmentId).build()); })}
    >
      {pending ? "..." : "Remove"}
    </Button>
  );
}

class FormDataBuilder {
  constructor(private rosterId: string, private assignmentId: string) {}
  build() {
    const fd = new FormData();
    fd.set("rosterId", this.rosterId);
    fd.set("assignmentId", this.assignmentId);
    return fd;
  }
}

function AssignmentTable({ rosterId, rows }: { rosterId: string; rows: Assignment[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800">
            <th className="py-2 pr-3">Date</th>
            <th className="py-2 pr-3">Employee</th>
            <th className="py-2 pr-3">Brand</th>
            <th className="py-2 pr-3">Process</th>
            <th className="py-2 pr-3">Source</th>
            <th className="py-2">Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} className="border-b border-zinc-100 dark:border-zinc-900">
              <td className="py-2 pr-3 whitespace-nowrap">{a.date}</td>
              <td className="py-2 pr-3">{a.employeeName}</td>
              <td className="py-2 pr-3">{a.brandName}</td>
              <td className="py-2 pr-3">{a.processName}</td>
              <td className="py-2 pr-3"><Badge tone={a.source === "MANUAL" ? "amber" : "default"}>{a.source}</Badge></td>
              <td className="py-2"><DeleteButton rosterId={rosterId} assignmentId={a.id} /></td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="py-3 text-zinc-500">No assignments.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function GroupedSections({ rosterId, groups }: { rosterId: string; groups: { key: string; title: string; rows: Assignment[] }[] }) {
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.key} className="rounded-lg border border-zinc-200 dark:border-zinc-800">
          <div className="border-b border-zinc-200 px-4 py-2 text-sm font-medium dark:border-zinc-800">
            {g.title} <span className="text-zinc-500">({g.rows.length})</span>
          </div>
          <div className="px-4 py-2"><AssignmentTable rosterId={rosterId} rows={g.rows} /></div>
        </div>
      ))}
      {groups.length === 0 && <p className="text-sm text-zinc-500">No data for this view.</p>}
    </div>
  );
}

export function RosterViews({ rosterId, assignments, pods }: { rosterId: string; assignments: Assignment[]; pods: Pod[] }) {
  const [view, setView] = useState<View>("company");

  const groups = useMemo(() => {
    const byDate = (a: Assignment, b: Assignment) => a.date.localeCompare(b.date) || a.brandName.localeCompare(b.brandName) || a.processName.localeCompare(b.processName) || a.employeeName.localeCompare(b.employeeName);
    if (view === "company") {
      const dates = Array.from(new Set(assignments.map((a) => a.date))).sort();
      return dates.map((d) => ({ key: d, title: d, rows: assignments.filter((a) => a.date === d).sort(byDate) }));
    }
    if (view === "brand") {
      const map = new Map<string, { title: string; rows: Assignment[] }>();
      for (const a of assignments) {
        const g = map.get(a.brandId) ?? { title: a.brandName, rows: [] };
        g.rows.push(a);
        map.set(a.brandId, g);
      }
      return Array.from(map.entries()).sort((a, b) => a[1].title.localeCompare(b[1].title)).map(([key, g]) => ({ key, title: g.title, rows: g.rows.sort(byDate) }));
    }
    if (view === "process") {
      const map = new Map<string, { title: string; rows: Assignment[] }>();
      for (const a of assignments) {
        const key = a.processId;
        const g = map.get(key) ?? { title: `${a.brandName} / ${a.processName}`, rows: [] };
        g.rows.push(a);
        map.set(key, g);
      }
      return Array.from(map.entries()).sort((a, b) => a[1].title.localeCompare(b[1].title)).map(([key, g]) => ({ key, title: g.title, rows: g.rows.sort(byDate) }));
    }
    if (view === "employee") {
      const map = new Map<string, { title: string; rows: Assignment[] }>();
      for (const a of assignments) {
        const g = map.get(a.employeeId) ?? { title: a.employeeName, rows: [] };
        g.rows.push(a);
        map.set(a.employeeId, g);
      }
      return Array.from(map.entries()).sort((a, b) => a[1].title.localeCompare(b[1].title)).map(([key, g]) => ({ key, title: g.title, rows: g.rows.sort(byDate) }));
    }
    // pod view
    return pods.map((p) => {
      const memberSet = new Set(p.memberIds);
      const rows = assignments.filter((a) => memberSet.has(a.employeeId)).sort(byDate);
      return { key: p.id, title: p.name, rows };
    }).sort((a, b) => a.title.localeCompare(b.title));
  }, [view, assignments, pods]);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Roster views</CardTitle>
          <div className="flex flex-wrap gap-2">
            {VIEWS.map((v) => (
              <Button key={v} size="sm" variant={view === v ? "primary" : "secondary"} onClick={() => setView(v)}>
                {labels[v]}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-xs text-zinc-500">
          {view === "pod" ? "Pod view shows assignments for employees who are active members of each pod." : `Grouped ${labels[view].toLowerCase()} view.`}
        </p>
        <GroupedSections rosterId={rosterId} groups={groups} />
      </CardContent>
    </Card>
  );
}
