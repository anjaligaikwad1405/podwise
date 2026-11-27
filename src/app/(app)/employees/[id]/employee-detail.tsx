"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  addAvailability, addCompOff, addLeave, addWeeklyOff,
  deactivateEmployee, removeAvailability, removeCompOff, removeLeave, removeWeeklyOff,
  removeBrandAssignment, removeProcessAssignment,
  updateEmployee, upsertBrandAssignment, upsertProcessAssignment,
} from "@/lib/actions/employees";
import { addPodMember, removePodMember } from "@/lib/actions/pods";
import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  Activity,
  Briefcase,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Clock3,
  Edit3,
  Mail,
  Network,
  UserMinus,
  UserRound,
} from "lucide-react";

const DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const;
const TABS = [
  { key: "overview", label: "Overview", icon: UserRound },
  { key: "assignments", label: "Assignments", icon: Briefcase },
  { key: "availability", label: "Availability", icon: CalendarDays },
  { key: "roster-history", label: "Roster History", icon: ClipboardList },
  { key: "activity", label: "Activity", icon: Activity },
] as const;
type TabKey = (typeof TABS)[number]["key"];

type Employee = {
  id: string; employeeCode: string; firstName: string; lastName: string; email: string; title: string | null; status: "ACTIVE" | "INACTIVE";
  brandAssignments: { brandId: string; brandName: string; status: "ACTIVE" | "INACTIVE" }[];
  processAssignments: { processId: string; processName: string; brandName: string; brandId: string; status: "ACTIVE" | "INACTIVE"; preferenceWeight: number; activeStaffCount: number }[];
  availability: { id: string; date: string | null; dayOfWeek: string | null; isAvailable: boolean; notes: string | null }[];
  weeklyOffs: { id: string; dayOfWeek: string; isActive: boolean }[];
  leaves: { id: string; type: string; status: string; startDate: string; endDate: string; reason: string | null }[];
  compOffs: { id: string; date: string; status: string; reason: string | null }[];
  podMemberships: { podId: string; podName: string; isActive: boolean; brandName: string | null; isLead: boolean }[];
};

type Props = {
  employee: Employee;
  brands: { id: string; name: string }[];
  processes: { id: string; name: string; brandId: string; brandName: string }[];
  pods: { id: string; name: string; brandId: string | null; brandName: string | null }[];
  rosters: { id: string; name: string; month: number; year: number; status: string }[];
  scheduleAssignments: { id: string; date: string; rosterId: string; rosterName: string; rosterStatus: string; month: number; year: number; brandName: string; processName: string; podName: string | null; source: string }[];
  futureAssignments: number;
  auditLogs: { id: string; action: string; actor: string; entity: string; entityId: string | null; before: unknown; after: unknown; createdAt: string }[];
  futureConflicts: { id: string; date: string; severity: string; reason: string; brandName: string | null; processName: string | null; rosterId: string }[];
  initialTab: TabKey;
};

function initials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function rosterStatusTone(status: string) {
  if (status === "PUBLISHED") return "green" as const;
  if (status === "GENERATED") return "blue" as const;
  if (status === "NEEDS_REVIEW") return "amber" as const;
  if (status === "INVALID") return "red" as const;
  return "default" as const;
}

function actionLabel(action: string) {
  return action.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function useActionToast() {
  const { toast } = useToast();
  const [pending, start] = useTransition();
  function run(fd: FormData, fn: (fd: FormData) => Promise<{ ok: boolean; error?: string }>, success: string) {
    start(async () => {
      const res = await fn(fd);
      toast({ title: res.ok ? success : (res.error || "Action failed"), tone: res.ok ? "success" : "error" });
    });
  }
  return { pending, run };
}

export function EmployeeDetail({ employee, brands, processes, pods, scheduleAssignments, futureAssignments, auditLogs, futureConflicts, initialTab }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const tab = initialTab;

  function setTab(next: TabKey) {
    router.replace(`${pathname}?tab=${next}`, { scroll: false });
  }

  useEffect(() => {
    if (tab === "assignments" && window.location.hash === "#pods") {
      const t = setTimeout(() => document.getElementById("pods")?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
      return () => clearTimeout(t);
    }
  }, [tab]);

  const activeBrands = employee.brandAssignments.filter((a) => a.status === "ACTIVE");
  const activeProcesses = employee.processAssignments.filter((a) => a.status === "ACTIVE");
  const activePods = employee.podMemberships.filter((m) => m.isActive);
  const today = new Date().toISOString().slice(0, 10);
  const upcomingLeaves = employee.leaves.filter((l) => l.status === "APPROVED" && l.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const upcomingCompOffs = employee.compOffs.filter((c) => c.status === "AVAILABLE" && c.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const singleResourceProcesses = activeProcesses.filter((p) => p.activeStaffCount <= 1);

  function saveEmployee(fd: FormData) {
    start(async () => {
      const res = await updateEmployee(fd);
      if (res.ok) {
        toast({ title: "Employee updated", tone: "success" });
        setEditOpen(false);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  function doDeactivate() {
    const fd = new FormData();
    fd.set("id", employee.id);
    start(async () => {
      const res = await deactivateEmployee(fd);
      if (res.ok) {
        toast({ title: `Employee deactivated. Future assignments affected: ${res.data.futureAssignments}`, tone: "success" });
        setConfirmDeactivate(false);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Employees", href: "/employees" }, { label: `${employee.firstName} ${employee.lastName}` }]} />

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-zinc-100 text-lg font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                {initials(employee.firstName, employee.lastName)}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">{employee.firstName} {employee.lastName}</h1>
                  <Badge tone={employee.status === "ACTIVE" ? "green" : "default"}>{employee.status}</Badge>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1"><UserRound className="h-4 w-4" />{employee.employeeCode}</span>
                  <span className="inline-flex items-center gap-1"><Mail className="h-4 w-4" />{employee.email}</span>
                  {employee.title && <span className="inline-flex items-center gap-1"><Briefcase className="h-4 w-4" />{employee.title}</span>}
                  {activePods.length > 0 && <span className="inline-flex items-center gap-1"><Network className="h-4 w-4" />{activePods.map((p) => p.podName).join(", ")}</span>}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}><Edit3 className="h-4 w-4" />Edit Employee</Button>
              <Button variant="secondary" size="sm" onClick={() => setTab("availability")}><CalendarDays className="h-4 w-4" />Manage Availability</Button>
              <Button variant="secondary" size="sm" onClick={() => setTab("assignments")}><Briefcase className="h-4 w-4" />Manage Assignments</Button>
              <Button variant="secondary" size="sm" onClick={() => router.replace(`${pathname}?tab=assignments#pods`, { scroll: false })}><Network className="h-4 w-4" />Manage Pod</Button>
              {employee.status === "ACTIVE" && <Button variant="danger" size="sm" onClick={() => setConfirmDeactivate(true)}><UserMinus className="h-4 w-4" />Deactivate Employee</Button>}
            </div>
          </div>

          <div className="border-t border-zinc-200/80 px-3 py-2 dark:border-zinc-800/80 sm:px-6">
            <div className="flex flex-wrap gap-1">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    onClick={() => setTab(t.key)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
                    )}
                  >
                    <Icon className="h-4 w-4" />{t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {tab === "overview" && (
        <OverviewTab
          employee={employee}
          activeBrands={activeBrands}
          activeProcesses={activeProcesses}
          activePods={activePods}
          upcomingLeaves={upcomingLeaves}
          futureAssignments={futureAssignments}
          singleResourceProcesses={singleResourceProcesses}
          upcomingCompOffs={upcomingCompOffs}
          futureConflicts={futureConflicts}
          onEdit={() => setEditOpen(true)}
        />
      )}
      {tab === "assignments" && <AssignmentsTab employee={employee} brands={brands} processes={processes} pods={pods} />}
      {tab === "availability" && <AvailabilityTab employee={employee} />}
      {tab === "roster-history" && <RosterHistoryTab scheduleAssignments={scheduleAssignments} />}
      {tab === "activity" && <ActivityTab auditLogs={auditLogs} />}

      <Drawer open={editOpen} onClose={() => setEditOpen(false)} title="Edit Employee">
        <form action={saveEmployee} className="space-y-4">
          <input type="hidden" name="id" value={employee.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="employeeCode">Employee code <span className="text-red-500">*</span></Label><Input id="employeeCode" name="employeeCode" defaultValue={employee.employeeCode} required /></div>
            <div className="space-y-1"><Label htmlFor="email">Email <span className="text-red-500">*</span></Label><Input id="email" name="email" type="email" defaultValue={employee.email} required /></div>
            <div className="space-y-1"><Label htmlFor="firstName">First name <span className="text-red-500">*</span></Label><Input id="firstName" name="firstName" defaultValue={employee.firstName} required /></div>
            <div className="space-y-1"><Label htmlFor="lastName">Last name <span className="text-red-500">*</span></Label><Input id="lastName" name="lastName" defaultValue={employee.lastName} required /></div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="title">Title</Label><Input id="title" name="title" defaultValue={employee.title ?? ""} /></div>
            <div className="space-y-1"><Label htmlFor="status">Status <span className="text-red-500">*</span></Label><Select id="status" name="status" defaultValue={employee.status}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></Select></div>
          </div>
          <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <Button type="submit" loading={pending}>Save changes</Button>
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
          </div>
        </form>
      </Drawer>

      <Modal open={confirmDeactivate} onClose={() => setConfirmDeactivate(false)} title="Deactivate employee">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Deactivate <span className="font-medium text-zinc-900 dark:text-zinc-100">{employee.firstName} {employee.lastName}</span>? They will be marked inactive. They have <strong>{futureAssignments}</strong> future roster assignment(s) that may be affected by revalidation/regeneration. Existing roster assignments will not be silently removed.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDeactivate(false)}>Cancel</Button>
          <Button variant="danger" loading={pending} onClick={doDeactivate}>Deactivate</Button>
        </div>
      </Modal>
    </div>
  );
}

function OverviewTab({ employee, activeBrands, activeProcesses, activePods, upcomingLeaves, futureAssignments, singleResourceProcesses, upcomingCompOffs, futureConflicts, onEdit }: {
  employee: Employee;
  activeBrands: Employee["brandAssignments"];
  activeProcesses: Employee["processAssignments"];
  activePods: Employee["podMemberships"];
  upcomingLeaves: Employee["leaves"];
  futureAssignments: number;
  singleResourceProcesses: Employee["processAssignments"];
  upcomingCompOffs: Employee["compOffs"];
  futureConflicts: Props["futureConflicts"];
  onEdit: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Assigned brands" value={activeBrands.length} icon={Briefcase} />
        <SummaryCard label="Assigned processes" value={activeProcesses.length} icon={ClipboardList} />
        <SummaryCard label="Primary pod" value={activePods.length} icon={Network} />
        <SummaryCard label="Upcoming approved leaves" value={upcomingLeaves.length} icon={CalendarClock} />
      </div>

      {(activeProcesses.length > 1 || activeBrands.length > 1 || singleResourceProcesses.length > 0 || futureConflicts.length > 0 || upcomingLeaves.length > 0 || upcomingCompOffs.length > 0) && (
        <Card>
          <CardHeader><CardTitle>Operational context</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {activeBrands.length > 1 && <ContextItem tone="info" text={`Assigned to ${activeBrands.length} brands: ${activeBrands.map((b) => b.brandName).join(", ")}.`} />}
            {activeProcesses.length > 1 && <ContextItem tone="info" text={`Responsible for ${activeProcesses.length} processes across brands.`} />}
            {singleResourceProcesses.map((p) => (
              <ContextItem key={p.processId} tone="warning" text={`Single-resource dependency: only active employee assigned to ${p.brandName} / ${p.processName}.`} />
            ))}
            {futureConflicts.length > 0 && <ContextItem tone="critical" text={`${futureConflicts.length} unresolved future conflict(s) related to this employee or their assigned processes.`} />}
            {upcomingLeaves.length > 0 && <ContextItem tone="warning" text={`${upcomingLeaves.length} upcoming approved leave(s) may affect availability.`} />}
            {upcomingCompOffs.length > 0 && <ContextItem tone="info" text={`${upcomingCompOffs.length} upcoming available comp-off(s) scheduled.`} />}
            {futureAssignments > 0 && <ContextItem tone="info" text={`${futureAssignments} future roster assignment(s).`} />}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between"><CardTitle>Personal information</CardTitle><Button variant="ghost" size="sm" onClick={onEdit}>Edit</Button></CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 text-sm">
              <InfoItem label="Employee code" value={employee.employeeCode} />
              <InfoItem label="Status" value={<Badge tone={employee.status === "ACTIVE" ? "green" : "default"}>{employee.status}</Badge>} />
              <InfoItem label="First name" value={employee.firstName} />
              <InfoItem label="Last name" value={employee.lastName} />
              <InfoItem label="Email" value={employee.email} />
              {employee.title && <InfoItem label="Job title" value={employee.title} />}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Organizational information</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Assigned brands</div>
              <div className="mt-1 flex flex-wrap gap-1.5">{activeBrands.length ? activeBrands.map((b) => <span key={b.brandId} className="rounded-md bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-800">{b.brandName}</span>) : <span className="text-zinc-400">—</span>}</div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Assigned processes</div>
              <div className="mt-1 flex flex-wrap gap-1.5">{activeProcesses.length ? activeProcesses.map((p) => <span key={p.processId} className="rounded-md bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-800">{p.brandName} / {p.processName}</span>) : <span className="text-zinc-400">—</span>}</div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Primary pod</div>
              <div className="mt-1 flex flex-wrap gap-1.5">{activePods.length ? activePods.map((p) => <span key={p.podId} className="rounded-md bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-800">{p.podName}{p.isLead ? " (Lead)" : ""}</span>) : <span className="text-zinc-400">—</span>}</div>
              <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Single-primary-pod rule enforced: an employee can have only one active primary pod.</div>
            </div>
            {activePods.some((p) => p.isLead) && <div className="text-zinc-600 dark:text-zinc-300">Pod lead for: {activePods.filter((p) => p.isLead).map((p) => p.podName).join(", ")}</div>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, icon: Icon }: { label: string; value: number; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <Card><CardContent className="flex items-center gap-3 p-4"><div className="rounded-lg bg-zinc-100 p-2 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Icon className="h-4 w-4" /></div><div><div className="text-xl font-semibold text-zinc-950 dark:text-zinc-50">{value}</div><div className="text-xs text-zinc-500 dark:text-zinc-400">{label}</div></div></CardContent></Card>
  );
}

function InfoItem({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><dt className="text-zinc-500 dark:text-zinc-400">{label}</dt><dd className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-100">{value}</dd></div>;
}

function ContextItem({ tone, text }: { tone: "info" | "warning" | "critical"; text: string }) {
  const cls = tone === "critical" ? "text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/20 border-red-200/70 dark:border-red-900/40" : tone === "warning" ? "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/20 border-amber-200/70 dark:border-amber-900/40" : "text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900/30 border-zinc-200/70 dark:border-zinc-800/70";
  return <div className={cn("rounded-md border px-3 py-2", cls)}>{text}</div>;
}

function AssignmentsTab({ employee, brands, processes, pods }: { employee: Employee; brands: Props["brands"]; processes: Props["processes"]; pods: Props["pods"] }) {
  const { pending, run } = useActionToast();
  const activeBrands = employee.brandAssignments.filter((a) => a.status === "ACTIVE");
  const activeProcesses = employee.processAssignments.filter((a) => a.status === "ACTIVE");
  const activePods = employee.podMemberships.filter((m) => m.isActive);

  const hierarchy = activeBrands.map((b) => {
    const bProcesses = activeProcesses.filter((p) => p.brandId === b.brandId);
    return {
      ...b,
      processes: bProcesses.map((p) => ({
        ...p,
        pods: activePods.filter((pod) => pod.brandName === b.brandName),
      })),
    };
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Assignment hierarchy</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Brand → Process → Pod view of the employee&apos;s current responsibilities.</p></CardHeader>
        <CardContent className="space-y-3">
          {hierarchy.length === 0 && <p className="text-sm text-zinc-500 dark:text-zinc-400">No active brand assignments.</p>}
          {hierarchy.map((b) => (
            <div key={b.brandId} className="rounded-lg border border-zinc-200/80 p-4 dark:border-zinc-800/80">
              <div className="font-medium text-zinc-950 dark:text-zinc-50">{b.brandName}</div>
              <div className="mt-3 space-y-2">
                {b.processes.length === 0 && <div className="text-sm text-zinc-500 dark:text-zinc-400">No active process assignments in this brand.</div>}
                {b.processes.map((p) => (
                  <div key={p.processId} className="rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{p.processName}</div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">Preference weight: {p.preferenceWeight}</div>
                    </div>
                    <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Pods: {b.processes.length > 0 ? (activePods.filter((pod) => !pod.brandName || pod.brandName === b.brandName).map((pod) => pod.podName).join(", ") || "—") : "—"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {activePods.length > 0 && (<div className="text-xs text-zinc-500 dark:text-zinc-400">Single-primary-pod rule: employee has one active primary pod. Pod association shown for context.</div>)}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Manage brand assignments</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form action={(fd) => run(fd, upsertBrandAssignment, "Brand assignment saved")} className="grid gap-2 md:grid-cols-3 items-end">
              <input type="hidden" name="employeeId" value={employee.id} />
              <div className="space-y-1"><Label>Brand</Label><Select name="brandId" required>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></div>
              <div className="space-y-1"><Label>Status</Label><Select name="status" defaultValue="ACTIVE"><option value="ACTIVE">ACTIVE</option><option value="INACTIVE">INACTIVE</option></Select></div>
              <Button type="submit" loading={pending}>Save</Button>
            </form>
            <div className="space-y-2">{employee.brandAssignments.map((a) => (
              <div key={a.brandId} className="flex items-center justify-between rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                <div>{a.brandName} <Badge tone={a.status === "ACTIVE" ? "green" : "default"}>{a.status}</Badge></div>
                <form action={(fd) => run(fd, removeBrandAssignment, "Brand assignment removed")}><input type="hidden" name="employeeId" value={employee.id} /><input type="hidden" name="brandId" value={a.brandId} /><Button size="sm" variant="ghost" type="submit">Remove</Button></form>
              </div>
            ))}{employee.brandAssignments.length === 0 && <p className="text-sm text-zinc-500">No brand assignments.</p>}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Manage process assignments</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form action={(fd) => run(fd, upsertProcessAssignment, "Process assignment saved")} className="grid gap-2 md:grid-cols-4 items-end">
              <input type="hidden" name="employeeId" value={employee.id} />
              <div className="space-y-1 md:col-span-2"><Label>Process</Label><Select name="processId" required>{processes.map((p) => <option key={p.id} value={p.id}>{p.brandName} / {p.name}</option>)}</Select></div>
              <div className="space-y-1"><Label>Weight (1-10)</Label><Input name="preferenceWeight" type="number" min={1} max={10} defaultValue={1} /></div>
              <Button type="submit" loading={pending}>Save</Button>
              <div className="space-y-1 md:col-span-2"><Label>Status</Label><Select name="status" defaultValue="ACTIVE"><option value="ACTIVE">ACTIVE</option><option value="INACTIVE">INACTIVE</option></Select></div>
            </form>
            <div className="space-y-2">{employee.processAssignments.map((a) => (
              <div key={a.processId} className="flex items-center justify-between rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                <div><div className="font-medium">{a.brandName} / {a.processName}</div><div className="text-zinc-500">Weight: {a.preferenceWeight} · <Badge tone={a.status === "ACTIVE" ? "green" : "default"}>{a.status}</Badge></div></div>
                <form action={(fd) => run(fd, removeProcessAssignment, "Process assignment removed")}><input type="hidden" name="employeeId" value={employee.id} /><input type="hidden" name="processId" value={a.processId} /><Button size="sm" variant="ghost" type="submit">Remove</Button></form>
              </div>
            ))}{employee.processAssignments.length === 0 && <p className="text-sm text-zinc-500">No process assignments.</p>}</div>
          </CardContent>
        </Card>
      </div>

      <Card id="pods">
        <CardHeader><CardTitle>Primary pod</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Single-primary-pod rule enforced. Assigning a new pod deactivates the previous active primary membership and records an audit event.</p></CardHeader>
        <CardContent className="space-y-4">
          <form action={(fd) => { if (activePods.length > 0 && fd.get("podId") !== activePods[0]?.podId) { if (!confirm(`Change primary pod from ${activePods[0]?.podName ?? "current"} to the selected pod? The previous primary membership will be deactivated; historical records are preserved.`)) return; } run(fd, addPodMember, "Primary pod updated"); }} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="employeeId" value={employee.id} />
            <div className="space-y-1 min-w-56"><Label>Pod</Label><Select name="podId" required defaultValue={activePods[0]?.podId ?? ""}>{pods.map((p) => <option key={p.id} value={p.id}>{p.name}{p.brandName ? ` (${p.brandName})` : ""}</option>)}</Select></div>
            <Button type="submit" loading={pending}>{activePods.length ? "Change primary pod" : "Assign primary pod"}</Button>
          </form>
          {activePods.length > 0 ? activePods.map((m) => (
            <div key={m.podId} className="flex items-center justify-between rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
              <div>{m.podName} {m.brandName ? <span className="text-zinc-500">({m.brandName})</span> : null} {m.isLead ? <Badge tone="blue">Lead</Badge> : <Badge tone="green">PRIMARY</Badge>}</div>
              <form action={(fd) => run(fd, removePodMember, "Pod membership removed")}><input type="hidden" name="employeeId" value={employee.id} /><input type="hidden" name="podId" value={m.podId} /><Button size="sm" variant="ghost" type="submit" disabled={m.isLead} title={m.isLead ? "Assign a new lead before removing" : undefined}>Remove</Button></form>
            </div>
          )) : <p className="text-sm text-zinc-500">No active primary pod.</p>}
          {employee.podMemberships.filter((m) => !m.isActive).length > 0 && (
            <div className="text-xs text-zinc-500 dark:text-zinc-400">Historical pod memberships preserved: {employee.podMemberships.filter((m)=>!m.isActive).map((m)=>m.podName).join(", ")}.</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AvailabilityTab({ employee }: { employee: Employee }) {
  const { pending, run } = useActionToast();
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = [
    ...employee.leaves.filter((l) => (l.status === "APPROVED" || l.status === "PENDING") && l.endDate >= today).map((l) => ({ date: l.startDate, label: `${l.type} leave (${l.status})`, range: l.startDate === l.endDate ? l.startDate : `${l.startDate} – ${l.endDate}` })),
    ...employee.compOffs.filter((c) => c.status === "AVAILABLE" && c.date >= today).map((c) => ({ date: c.date, label: "Comp-off (AVAILABLE)", range: c.date })),
    ...employee.availability.filter((a) => a.date && a.date >= today).map((a) => ({ date: a.date!, label: a.isAvailable ? "Marked available" : "Marked unavailable", range: a.date! })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 10);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Availability overview</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Employee availability and time-off records. Brand/process operating calendars and holidays are managed separately and may also affect scheduling eligibility.</p></CardHeader>
        <CardContent>
          {upcoming.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No upcoming availability changes recorded.</p> : (
            <div className="space-y-2">
              {upcoming.map((u, i) => (
                <div key={`${u.date}-${u.label}-${i}`} className="flex items-center justify-between rounded-md border border-zinc-200/80 px-3 py-2 text-sm dark:border-zinc-800/80">
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">{u.label}</span>
                  <span className="text-zinc-500 dark:text-zinc-400">{u.range}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Weekly offs</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form action={(fd) => run(fd, addWeeklyOff, "Weekly off added")} className="flex flex-wrap gap-2 items-end">
              <input type="hidden" name="employeeId" value={employee.id} />
              <div className="space-y-1"><Label>Day</Label><Select name="dayOfWeek">{DAYS.map((d) => <option key={d} value={d}>{d}</option>)}</Select></div>
              <Button type="submit" loading={pending}>Add weekly off</Button>
            </form>
            <div className="space-y-2">{employee.weeklyOffs.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                <div>{r.dayOfWeek} <Badge tone={r.isActive ? "default" : "amber"}>{r.isActive ? "Active" : "Inactive"}</Badge></div>
                <form action={(fd) => run(fd, removeWeeklyOff, "Weekly off removed")}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="employeeId" value={employee.id} /><Button size="sm" variant="ghost" type="submit">Remove</Button></form>
              </div>
            ))}{employee.weeklyOffs.length === 0 && <p className="text-sm text-zinc-500">No weekly offs.</p>}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Availability / unavailability records</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form action={(fd) => run(fd, addAvailability, "Availability saved")} className="grid gap-2 md:grid-cols-2 items-end">
              <input type="hidden" name="employeeId" value={employee.id} />
              <div className="space-y-1"><Label>Date (optional)</Label><Input name="date" type="date" /></div>
              <div className="space-y-1"><Label>Day of week (optional)</Label><Select name="dayOfWeek" defaultValue=""><option value="">—</option>{DAYS.map((d) => <option key={d} value={d}>{d}</option>)}</Select></div>
              <div className="space-y-1"><Label>Available?</Label><Select name="isAvailable" defaultValue="false"><option value="false">Unavailable</option><option value="true">Available</option></Select></div>
              <div className="space-y-1"><Label>Notes</Label><Input name="notes" /></div>
              <div className="md:col-span-2"><Button type="submit" loading={pending}>Add record</Button></div>
            </form>
            <div className="space-y-2 max-h-72 overflow-auto">{employee.availability.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                <div><div className="font-medium">{r.date ?? r.dayOfWeek ?? "—"} <Badge tone={r.isAvailable ? "green" : "red"}>{r.isAvailable ? "Available" : "Unavailable"}</Badge></div>{r.notes && <div className="text-xs text-zinc-500">{r.notes}</div>}</div>
                <form action={(fd) => run(fd, removeAvailability, "Availability removed")}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="employeeId" value={employee.id} /><Button size="sm" variant="ghost" type="submit">Remove</Button></form>
              </div>
            ))}{employee.availability.length === 0 && <p className="text-sm text-zinc-500">No availability records.</p>}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Leaves</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form action={(fd) => run(fd, addLeave, "Leave added")} className="grid gap-2 md:grid-cols-2 items-end">
              <input type="hidden" name="employeeId" value={employee.id} />
              <div className="space-y-1"><Label>Type</Label><Select name="type" defaultValue="PLANNED"><option value="PLANNED">PLANNED</option><option value="SICK">SICK</option><option value="PERSONAL">PERSONAL</option><option value="OTHER">OTHER</option></Select></div>
              <div className="space-y-1"><Label>Status</Label><Select name="status" defaultValue="APPROVED"><option value="APPROVED">APPROVED</option><option value="PENDING">PENDING</option><option value="REJECTED">REJECTED</option><option value="CANCELLED">CANCELLED</option></Select></div>
              <div className="space-y-1"><Label>Start</Label><Input name="startDate" type="date" required /></div>
              <div className="space-y-1"><Label>End</Label><Input name="endDate" type="date" required /></div>
              <div className="space-y-1 md:col-span-2"><Label>Reason</Label><Input name="reason" /></div>
              <div className="md:col-span-2"><Button type="submit" loading={pending}>Add leave</Button></div>
            </form>
            <div className="space-y-2 max-h-72 overflow-auto">{employee.leaves.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                <div>
                  <div className="font-medium">{r.type} <Badge tone={r.status === "APPROVED" ? "green" : r.status === "PENDING" ? "amber" : "default"}>{r.status}</Badge></div>
                  <div className="text-xs text-zinc-500">{r.startDate} – {r.endDate}{r.reason ? ` · ${r.reason}` : ""}</div>
                </div>
                <form action={(fd) => run(fd, removeLeave, "Leave removed")}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="employeeId" value={employee.id} /><Button size="sm" variant="ghost" type="submit">Remove</Button></form>
              </div>
            ))}{employee.leaves.length === 0 && <p className="text-sm text-zinc-500">No leave requests.</p>}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Comp-offs</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form action={(fd) => run(fd, addCompOff, "Comp-off added")} className="grid gap-2 md:grid-cols-2 items-end">
              <input type="hidden" name="employeeId" value={employee.id} />
              <div className="space-y-1"><Label>Date</Label><Input name="date" type="date" required /></div>
              <div className="space-y-1"><Label>Status</Label><Select name="status" defaultValue="AVAILABLE"><option value="AVAILABLE">AVAILABLE</option><option value="USED">USED</option><option value="EXPIRED">EXPIRED</option><option value="CANCELLED">CANCELLED</option></Select></div>
              <div className="space-y-1 md:col-span-2"><Label>Reason</Label><Input name="reason" /></div>
              <div className="md:col-span-2"><Button type="submit" loading={pending}>Add comp-off</Button></div>
            </form>
            <div className="space-y-2 max-h-72 overflow-auto">{employee.compOffs.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                <div><div className="font-medium">{r.date} <Badge tone={r.status === "AVAILABLE" ? "green" : "default"}>{r.status}</Badge></div>{r.reason && <div className="text-xs text-zinc-500">{r.reason}</div>}</div>
                <form action={(fd) => run(fd, removeCompOff, "Comp-off removed")}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="employeeId" value={employee.id} /><Button size="sm" variant="ghost" type="submit">Remove</Button></form>
              </div>
            ))}{employee.compOffs.length === 0 && <p className="text-sm text-zinc-500">No comp-offs.</p>}</div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function RosterHistoryTab({ scheduleAssignments }: { scheduleAssignments: Props["scheduleAssignments"] }) {
  const grouped = useMemo(() => {
    const map = new Map<string, { rosterId: string; rosterName: string; rosterStatus: string; month: number; year: number; rows: Props["scheduleAssignments"] }>();
    for (const a of scheduleAssignments) {
      const key = a.rosterId;
      if (!map.has(key)) map.set(key, { rosterId: a.rosterId, rosterName: a.rosterName, rosterStatus: a.rosterStatus, month: a.month, year: a.year, rows: [] });
      map.get(key)!.rows.push(a);
    }
    return Array.from(map.values()).sort((a, b) => (b.year - a.year) || (b.month - a.month) || a.rosterName.localeCompare(b.rosterName));
  }, [scheduleAssignments]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Roster participation</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Historical and current roster assignments for this employee. Statuses reflect the existing roster lifecycle.</p></CardHeader>
        <CardContent className="space-y-4">
          {grouped.length === 0 && <p className="text-sm text-zinc-500 dark:text-zinc-400">No roster assignments found for this employee.</p>}
          {grouped.map((g) => {
            const dates = Array.from(new Set(g.rows.map((r) => r.date))).sort();
            const brands = Array.from(new Set(g.rows.map((r) => r.brandName)));
            const processes = Array.from(new Set(g.rows.map((r) => r.processName)));
            return (
              <div key={g.rosterId} className="rounded-lg border border-zinc-200/80 p-4 dark:border-zinc-800/80">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link href={`/rosters/${g.rosterId}`} className="font-medium text-zinc-950 hover:underline dark:text-zinc-50">{g.rosterName}</Link>
                    <div className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{new Date(Date.UTC(g.year, g.month - 1, 1)).toLocaleString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })} · {dates.length} working date(s)</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={rosterStatusTone(g.rosterStatus)}>{g.rosterStatus}</Badge>
                    <Link href={`/rosters/${g.rosterId}`} className="text-sm font-medium text-zinc-700 hover:underline dark:text-zinc-300">Open roster</Link>
                  </div>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4 text-sm">
                  <div><div className="text-zinc-500 dark:text-zinc-400">Brands</div><div className="font-medium">{brands.join(", ") || "—"}</div></div>
                  <div><div className="text-zinc-500 dark:text-zinc-400">Processes</div><div className="font-medium">{processes.join(", ") || "—"}</div></div>
                  <div><div className="text-zinc-500 dark:text-zinc-400">Working dates</div><div className="font-medium">{dates.slice(0, 5).join(", ")}{dates.length > 5 ? ` +${dates.length - 5} more` : ""}</div></div>
                  <div><div className="text-zinc-500 dark:text-zinc-400">Status meaning</div><div className="font-medium">{g.rosterStatus === "PUBLISHED" ? "Published" : g.rosterStatus === "GENERATED" ? "Generated" : g.rosterStatus === "NEEDS_REVIEW" ? "Needs review" : g.rosterStatus === "INVALID" ? "Invalid" : "Draft"}</div></div>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

function ActivityTab({ auditLogs }: { auditLogs: Props["auditLogs"] }) {
  return (
    <Card>
      <CardHeader><CardTitle>Activity</CardTitle><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Employee-related activity from existing audit logs.</p></CardHeader>
      <CardContent>
        {auditLogs.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-dashed border-zinc-300 px-4 py-6 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
            <Clock3 className="h-4 w-4 shrink-0" />
            <span>No employee activity recorded yet.</span>
          </div>
        ) : (
          <div className="space-y-3">
            {auditLogs.map((log) => (
              <div key={log.id} className="flex gap-3 border-b border-zinc-100 pb-3 last:border-0 last:pb-0 dark:border-zinc-800/80">
                <div className="mt-0.5 rounded-full bg-zinc-100 p-1.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Activity className="h-3.5 w-3.5" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">{actionLabel(log.action)}</span>
                    <Badge tone="default">{log.entity}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{fmtDate(log.createdAt)} · Actor: {log.actor}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
