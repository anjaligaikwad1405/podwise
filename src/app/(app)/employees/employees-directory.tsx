"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  bulkAssignBrand,
  bulkAssignPod,
  bulkAssignProcess,
  bulkDeactivateEmployees,
  createEmployee,
  deactivateEmployee,
} from "@/lib/actions/employees";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  CalendarClock,
  Download,
  EllipsisVertical,
  FilterX,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";

type Emp = {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  title: string | null;
  status: "ACTIVE" | "INACTIVE";
  brands: { id: string; name: string }[];
  processes: { id: string; name: string; brandId: string }[];
  pods: { id: string; name: string }[];
  onLeaveToday: boolean;
};

type ProcessOption = { id: string; name: string; brandId: string; brandName: string };
type PodOption = { id: string; name: string; isActive: boolean };
type BrandOption = { id: string; name: string; isActive: boolean };

type Props = {
  employees: Emp[];
  brands: BrandOption[];
  processes: ProcessOption[];
  pods: PodOption[];
  metrics: { total: number; active: number; inactive: number; onLeave: number };
};

type SortKey = "name" | "code" | "status" | "brand" | "process" | "pod";
type SortDir = "asc" | "desc";

const PAGE_SIZES = [10, 25, 50] as const;

function initials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

function csvEscape(value: string) {
  if (/[",\n]/.test(value)) return `"${value.replaceAll("\"", "\"\"")}"`;
  return value;
}

export function EmployeesDirectory({ employees, brands, processes, pods, metrics }: Props) {
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<Emp | null>(null);
  const [bulkAction, setBulkAction] = useState<null | "deactivate" | "pod" | "brand" | "process">(null);
  const [bulkPodId, setBulkPodId] = useState("");
  const [bulkBrandId, setBulkBrandId] = useState("");
  const [bulkProcessId, setBulkProcessId] = useState("");
  const [bulkMode, setBulkMode] = useState<"ADD" | "REPLACE">("ADD");

  // URL-synced state
  const q = searchParams.get("q") ?? "";
  const status = searchParams.get("status") ?? "ALL";
  const brandId = searchParams.get("brand") ?? "ALL";
  const podId = searchParams.get("pod") ?? "ALL";
  const processId = searchParams.get("process") ?? "ALL";
  const availability = searchParams.get("availability") ?? "ALL";
  const sort = (searchParams.get("sort") as SortKey) || "name";
  const dir = (searchParams.get("dir") as SortDir) || "asc";
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const pageSize = PAGE_SIZES.includes(Number(searchParams.get("pageSize")) as typeof PAGE_SIZES[number]) ? (Number(searchParams.get("pageSize")) as typeof PAGE_SIZES[number]) : 10;

  function updateParams(next: Record<string, string | null>, resetPage = false) {
    const p = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v === null || v === "" || v === "ALL" || (k === "sort" && v === "name") || (k === "dir" && v === "asc") || (k === "page" && v === "1") || (k === "pageSize" && v === "10")) p.delete(k);
      else p.set(k, v);
    }
    if (resetPage && !("page" in next)) p.delete("page");
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    let rows = employees.filter((e) => {
      if (query) {
        const hay = `${e.firstName} ${e.lastName} ${e.employeeCode} ${e.email}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (status !== "ALL" && e.status !== status) return false;
      if (brandId !== "ALL" && !e.brands.some((b) => b.id === brandId)) return false;
      if (processId !== "ALL" && !e.processes.some((p) => p.id === processId)) return false;
      if (podId !== "ALL" && !e.pods.some((p) => p.id === podId)) return false;
      if (availability === "ON_LEAVE" && !e.onLeaveToday) return false;
      if (availability === "AVAILABLE" && e.onLeaveToday) return false;
      return true;
    });
    rows = [...rows].sort((a, b) => {
      const mul = dir === "asc" ? 1 : -1;
      const av =
        sort === "name" ? `${a.lastName} ${a.firstName}`.toLowerCase() :
        sort === "code" ? a.employeeCode.toLowerCase() :
        sort === "status" ? a.status :
        sort === "brand" ? (a.brands[0]?.name ?? "~~~").toLowerCase() :
        sort === "process" ? (a.processes[0]?.name ?? "~~~").toLowerCase() :
        (a.pods[0]?.name ?? "~~~").toLowerCase();
      const bv =
        sort === "name" ? `${b.lastName} ${b.firstName}`.toLowerCase() :
        sort === "code" ? b.employeeCode.toLowerCase() :
        sort === "status" ? b.status :
        sort === "brand" ? (b.brands[0]?.name ?? "~~~").toLowerCase() :
        sort === "process" ? (b.processes[0]?.name ?? "~~~").toLowerCase() :
        (b.pods[0]?.name ?? "~~~").toLowerCase();
      return av.localeCompare(bv) * mul || `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`);
    });
    return rows;
  }, [employees, q, status, brandId, processId, podId, availability, sort, dir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filtered.length);

  useEffect(() => {
    if (page !== safePage) updateParams({ page: String(safePage) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, safePage]);

  const visibleSelected = useMemo(() => {
    const visible = new Set(filtered.map((e) => e.id));
    return new Set(Array.from(selected).filter((id) => visible.has(id)));
  }, [selected, filtered]);

  function toggleSort(key: SortKey) {
    if (sort === key) updateParams({ dir: dir === "asc" ? "desc" : "asc" });
    else updateParams({ sort: key, dir: "asc" });
  }

  function onCreate(formData: FormData) {
    start(async () => {
      const res = await createEmployee(formData);
      if (res.ok) {
        toast({ title: "Employee created", tone: "success" });
        setCreateOpen(false);
      } else {
        toast({ title: res.error, tone: "error" });
      }
    });
  }

  function onDeactivateSingle() {
    if (!confirmDeactivate) return;
    const fd = new FormData();
    fd.set("id", confirmDeactivate.id);
    start(async () => {
      const res = await deactivateEmployee(fd);
      if (res.ok) {
        toast({ title: `Employee deactivated. Future assignments affected: ${res.data.futureAssignments}`, tone: "success" });
        setSelected((prev) => { const n = new Set(prev); n.delete(confirmDeactivate.id); return n; });
        setConfirmDeactivate(null);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  const selectedEmployees = employees.filter((e) => visibleSelected.has(e.id));
  const allPageSelected = pageRows.length > 0 && pageRows.every((r) => visibleSelected.has(r.id));

  function toggleSelectAllPage() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) pageRows.forEach((r) => next.delete(r.id));
      else pageRows.forEach((r) => next.add(r.id));
      return next;
    });
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function exportCsv() {
    const rows = selectedEmployees.length > 0 ? selectedEmployees : filtered;
    const header = ["Employee code", "First name", "Last name", "Email", "Title", "Status", "Brand assignments", "Process assignments", "Pod memberships"];
    const lines = rows.map((e) => [
      e.employeeCode, e.firstName, e.lastName, e.email, e.title ?? "", e.status,
      e.brands.map((b) => b.name).join("; "),
      e.processes.map((p) => p.name).join("; "),
      e.pods.map((p) => p.name).join("; "),
    ].map(csvEscape).join(","));
    const csv = [header.map(csvEscape).join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `employees-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `Exported ${rows.length} employee${rows.length === 1 ? "" : "s"}`, tone: "success" });
  }

  function runBulkDeactivate() {
    start(async () => {
      const res = await bulkDeactivateEmployees({ employeeIds: Array.from(visibleSelected) });
      if (res.ok) {
        toast({ title: `Deactivated ${res.data.deactivated} employee(s). Future assignments affected: ${res.data.futureAssignments}`, tone: "success" });
        if (res.data.failures.length) toast({ title: `${res.data.failures.length} issue(s): ${res.data.failures.join("; ")}`, tone: "error" });
        setSelected(new Set());
        setBulkAction(null);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  function runBulkPod() {
    if (!bulkPodId) { toast({ title: "Select a pod", tone: "error" }); return; }
    start(async () => {
      const res = await bulkAssignPod({ employeeIds: Array.from(visibleSelected), podId: bulkPodId, mode: bulkMode });
      if (res.ok) {
        toast({ title: `Pod assignment updated for ${res.data.assigned} employee(s)`, tone: "success" });
        if (res.data.failures.length) toast({ title: `${res.data.failures.length} issue(s): ${res.data.failures.join("; ")}`, tone: "error" });
        setBulkAction(null);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  function runBulkBrand() {
    if (!bulkBrandId) { toast({ title: "Select a brand", tone: "error" }); return; }
    start(async () => {
      const res = await bulkAssignBrand({ employeeIds: Array.from(visibleSelected), brandId: bulkBrandId, mode: bulkMode });
      if (res.ok) {
        toast({ title: `Brand assignment updated for ${res.data.assigned} employee(s)`, tone: "success" });
        if (res.data.failures.length) toast({ title: `${res.data.failures.length} issue(s): ${res.data.failures.join("; ")}`, tone: "error" });
        setBulkAction(null);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  function runBulkProcess() {
    if (!bulkProcessId) { toast({ title: "Select a process", tone: "error" }); return; }
    start(async () => {
      const res = await bulkAssignProcess({ employeeIds: Array.from(visibleSelected), processId: bulkProcessId, mode: bulkMode });
      if (res.ok) {
        toast({ title: `Process assignment updated for ${res.data.assigned} employee(s)`, tone: "success" });
        if (res.data.failures.length) toast({ title: `${res.data.failures.length} issue(s): ${res.data.failures.join("; ")}`, tone: "error" });
        setBulkAction(null);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  const activeFilters: { key: string; label: string; clear: () => void }[] = [];
  if (q) activeFilters.push({ key: "q", label: `Search: ${q}`, clear: () => updateParams({ q: null }, true) });
  if (status !== "ALL") activeFilters.push({ key: "status", label: `Status: ${status}`, clear: () => updateParams({ status: null }, true) });
  if (brandId !== "ALL") activeFilters.push({ key: "brand", label: `Brand: ${brands.find((b) => b.id === brandId)?.name ?? brandId}`, clear: () => updateParams({ brand: null }, true) });
  if (podId !== "ALL") activeFilters.push({ key: "pod", label: `Pod: ${pods.find((p) => p.id === podId)?.name ?? podId}`, clear: () => updateParams({ pod: null }, true) });
  if (processId !== "ALL") activeFilters.push({ key: "process", label: `Process: ${processes.find((p) => p.id === processId)?.name ?? processId}`, clear: () => updateParams({ process: null }, true) });
  if (availability !== "ALL") activeFilters.push({ key: "availability", label: `Availability: ${availability === "ON_LEAVE" ? "On leave today" : "Available"}`, clear: () => updateParams({ availability: null }, true) });

  const activePods = pods.filter((p) => p.isActive);
  const activeBrands = brands.filter((b) => b.isActive);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">Workforce management</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-3xl">Employees</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Manage employees, assignments, availability, and schedules.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}><UserPlus className="h-4 w-4" />New Employee</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={Users} label="Total employees" value={metrics.total} />
        <MetricCard icon={UserCheck} label="Active employees" value={metrics.active} tone="green" />
        <MetricCard icon={UserMinus} label="Inactive employees" value={metrics.inactive} tone="zinc" />
        <MetricCard icon={CalendarClock} label="Currently on leave" value={metrics.onLeave} tone="amber" />
      </div>

      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <div className="flex-1 space-y-1">
              <Label htmlFor="emp-q">Search</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <Input id="emp-q" value={q} onChange={(e) => updateParams({ q: e.target.value || null }, true)} placeholder="Name, code, or email" className="pl-9" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 xl:flex-1 xl:grid-cols-5">
              <FilterSelect label="Status" value={status} onChange={(v) => updateParams({ status: v }, true)} options={[{ value: "ALL", label: "All statuses" }, { value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }]} />
              <FilterSelect label="Brand" value={brandId} onChange={(v) => updateParams({ brand: v }, true)} options={[{ value: "ALL", label: "All brands" }, ...brands.map((b) => ({ value: b.id, label: b.name }))]} />
              <FilterSelect label="Pod" value={podId} onChange={(v) => updateParams({ pod: v }, true)} options={[{ value: "ALL", label: "All pods" }, ...pods.map((p) => ({ value: p.id, label: p.name }))]} />
              <FilterSelect label="Process" value={processId} onChange={(v) => updateParams({ process: v }, true)} options={[{ value: "ALL", label: "All processes" }, ...processes.map((p) => ({ value: p.id, label: `${p.brandName} / ${p.name}` }))]} />
              <FilterSelect label="Availability" value={availability} onChange={(v) => updateParams({ availability: v }, true)} options={[{ value: "ALL", label: "All availability" }, { value: "ON_LEAVE", label: "On leave today" }, { value: "AVAILABLE", label: "Available today" }]} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-zinc-500 dark:text-zinc-400">Showing <span className="font-medium text-zinc-900 dark:text-zinc-100">{filtered.length}</span> of {employees.length} employees</span>
              {activeFilters.map((f) => (
                <button key={f.key} onClick={f.clear} className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700">
                  {f.label}<X className="h-3 w-3" />
                </button>
              ))}
              {activeFilters.length > 0 && (
                <button onClick={() => router.replace(pathname, { scroll: false })} className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100">
                  <FilterX className="h-3.5 w-3.5" />Clear all
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={exportCsv}><Download className="h-4 w-4" />Export CSV</Button>
            </div>
          </div>

          {visibleSelected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-3 dark:border-zinc-800 dark:bg-zinc-900/40">
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{visibleSelected.size} selected</span>
              <div className="h-4 w-px bg-zinc-300 dark:bg-zinc-700" />
              <Button size="sm" variant="secondary" onClick={() => { setBulkMode("ADD"); setBulkPodId(""); setBulkAction("pod"); }}>Assign to pod</Button>
              <Button size="sm" variant="secondary" onClick={() => { setBulkMode("ADD"); setBulkBrandId(""); setBulkAction("brand"); }}>Assign brand</Button>
              <Button size="sm" variant="secondary" onClick={() => { setBulkMode("ADD"); setBulkProcessId(""); setBulkAction("process"); }}>Assign process</Button>
              <Button size="sm" variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" />Export selected</Button>
              <Button size="sm" variant="danger" onClick={() => setBulkAction("deactivate")}><UserMinus className="h-4 w-4" />Deactivate</Button>
              <button className="ml-auto text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100" onClick={() => setSelected(new Set())}>Clear selection</button>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-zinc-200/80 dark:border-zinc-800/80">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-zinc-50/80 dark:bg-zinc-900/40">
                <tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="w-12 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all employees on page"
                      checked={allPageSelected}
                      ref={(el) => { if (el) el.indeterminate = !allPageSelected && pageRows.some((r) => visibleSelected.has(r.id)); }}
                      onChange={toggleSelectAllPage}
                      className="h-4 w-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-400"
                    />
                  </th>
                  <th className="px-3 py-3"><SortButton label="Employee" active={sort === "name"} dir={dir} onClick={() => toggleSort("name")} /></th>
                  <th className="px-3 py-3"><SortButton label="Code" active={sort === "code"} dir={dir} onClick={() => toggleSort("code")} /></th>
                  <th className="px-3 py-3"><SortButton label="Status" active={sort === "status"} dir={dir} onClick={() => toggleSort("status")} /></th>
                  <th className="px-3 py-3"><SortButton label="Brands" active={sort === "brand"} dir={dir} onClick={() => toggleSort("brand")} /></th>
                  <th className="px-3 py-3"><SortButton label="Processes" active={sort === "process"} dir={dir} onClick={() => toggleSort("process")} /></th>
                  <th className="px-3 py-3"><SortButton label="Pods" active={sort === "pod"} dir={dir} onClick={() => toggleSort("pod")} /></th>
                  <th className="w-14 px-3 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((e) => (
                  <tr
                    key={e.id}
                    className="group border-b border-zinc-100 align-top transition-colors hover:bg-zinc-50/80 dark:border-zinc-800/70 dark:hover:bg-zinc-900/30"
                    onClick={(ev) => {
                      const target = ev.target as HTMLElement;
                      if (target.closest("a,button,input,label,select,textarea,[role='menu']")) return;
                      router.push(`/employees/${e.id}`);
                    }}
                  >
                    <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${e.firstName} ${e.lastName}`} checked={visibleSelected.has(e.id)} onChange={() => toggleSelect(e.id)} className="h-4 w-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-400" /></td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                          {initials(e.firstName, e.lastName)}
                        </div>
                        <div className="min-w-0">
                          <Link href={`/employees/${e.id}`} className="block font-medium text-zinc-900 underline-offset-2 hover:underline dark:text-zinc-100">
                            {e.firstName} {e.lastName}
                          </Link>
                          <div className="truncate text-zinc-500 dark:text-zinc-400">{e.email}</div>
                          {e.title && <div className="truncate text-xs text-zinc-400 dark:text-zinc-500">{e.title}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-zinc-700 dark:text-zinc-300">{e.employeeCode}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={e.status === "ACTIVE" ? "green" : "default"}>{e.status}</Badge>
                        {e.onLeaveToday && <Badge tone="amber">ON LEAVE</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-3"><AssignmentChips items={e.brands} /></td>
                    <td className="px-3 py-3"><AssignmentChips items={e.processes} /></td>
                    <td className="px-3 py-3"><AssignmentChips items={e.pods} /></td>
                    <td className="px-3 py-3">
                      <ActionMenu
                        open={actionMenuId === e.id}
                        onToggle={() => setActionMenuId((v) => (v === e.id ? null : e.id))}
                        onClose={() => setActionMenuId(null)}
                        items={[
                          { label: "Edit Employee", onClick: () => router.push(`/employees/${e.id}?tab=Overview`) },
                          { label: "Deactivate Employee", onClick: () => setConfirmDeactivate(e), disabled: e.status === "INACTIVE" },
                          { label: "Manage Availability", onClick: () => router.push(`/employees/${e.id}?tab=Availability`) },
                          { label: "Manage Brand/Process Assignments", onClick: () => router.push(`/employees/${e.id}?tab=Assignments`) },
                          { label: "Manage Pod Membership", onClick: () => router.push(`/employees/${e.id}?tab=Assignments#pods`) },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pageRows.length === 0 && <EmptyState title="No employees found" description="Try adjusting search or filters, or add a new employee." />}

          <div className="flex flex-col gap-3 border-t border-zinc-200/80 pt-4 text-sm dark:border-zinc-800/80 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3 text-zinc-500 dark:text-zinc-400">
              <span>Showing {rangeStart}-{rangeEnd} of {filtered.length}</span>
              <label className="flex items-center gap-2">
                <span>Rows</span>
                <select value={pageSize} onChange={(e) => updateParams({ pageSize: e.target.value, page: "1" })} className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900">
                  {PAGE_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="secondary" size="sm" disabled={safePage <= 1} onClick={() => updateParams({ page: String(safePage - 1) })}>Previous</Button>
              {pageNumbers(safePage, totalPages).map((p, i) => p === "..." ? <span key={`e${i}`} className="px-2 text-zinc-400">…</span> : (
                <button key={p} onClick={() => updateParams({ page: String(p) })} className={cn("min-w-8 rounded-md px-2 py-1.5 text-sm", p === safePage ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800")}>{p}</button>
              ))}
              <Button variant="secondary" size="sm" disabled={safePage >= totalPages} onClick={() => updateParams({ page: String(safePage + 1) })}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Drawer open={createOpen} onClose={() => setCreateOpen(false)} title="New Employee">
        <form action={onCreate} className="space-y-4">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Add a new employee to the workforce directory.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Employee code" name="employeeCode" required placeholder="e.g. EMP-101" />
            <Field label="Email" name="email" type="email" required placeholder="name@company.com" />
            <Field label="First name" name="firstName" required />
            <Field label="Last name" name="lastName" required />
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="title">Title</Label><Input id="title" name="title" placeholder="Role or title" /></div>
            <div className="space-y-1"><Label htmlFor="status">Status <span className="text-red-500">*</span></Label><Select id="status" name="status" defaultValue="ACTIVE"><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></Select></div>
          </div>
          <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <Button type="submit" loading={pending}>{pending ? "Creating..." : "Create employee"}</Button>
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
          </div>
        </form>
      </Drawer>

      <Modal open={!!confirmDeactivate} onClose={() => setConfirmDeactivate(null)} title="Deactivate employee">
        {confirmDeactivate && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Deactivate <span className="font-medium text-zinc-900 dark:text-zinc-100">{confirmDeactivate.firstName} {confirmDeactivate.lastName}</span>? They will be marked inactive. Future roster assignments may be affected during revalidation/regeneration and will not be silently removed.</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmDeactivate(null)}>Cancel</Button>
              <Button variant="danger" loading={pending} onClick={onDeactivateSingle}>Deactivate</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={bulkAction === "deactivate"} onClose={() => setBulkAction(null)} title="Bulk deactivate employees">
        <div className="space-y-4">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Deactivate {visibleSelected.size} selected employee(s)? Existing roster assignments will not be silently removed; future assignments may be affected by revalidation/regeneration.</p>
          <div className="max-h-40 overflow-y-auto rounded-md border border-zinc-200 p-2 text-sm dark:border-zinc-800">
            {selectedEmployees.map((e) => <div key={e.id} className="py-0.5">{e.firstName} {e.lastName} <span className="text-zinc-400">({e.employeeCode})</span></div>)}
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setBulkAction(null)}>Cancel</Button><Button variant="danger" loading={pending} onClick={runBulkDeactivate}>Deactivate selected</Button></div>
        </div>
      </Modal>

      <BulkAssignModal
        open={bulkAction === "pod"}
        onClose={() => setBulkAction(null)}
        title="Bulk primary pod assignment"
        description={`Assign ${visibleSelected.size} selected employee(s) to a primary pod. Single-primary-pod rule: any other active pod membership will be deactivated.`}
        selectedEmployees={selectedEmployees}
        mode={bulkMode}
        setMode={setBulkMode}
        value={bulkPodId}
        setValue={setBulkPodId}
        options={activePods.map((p) => ({ value: p.id, label: p.name }))}
        placeholder="Select pod"
        onSubmit={runBulkPod}
        pending={pending}
        hideMode
      />
      <BulkAssignModal
        open={bulkAction === "brand"}
        onClose={() => setBulkAction(null)}
        title="Bulk brand assignment"
        description={`Assign ${visibleSelected.size} selected employee(s) to a brand.`}
        selectedEmployees={selectedEmployees}
        mode={bulkMode}
        setMode={setBulkMode}
        value={bulkBrandId}
        setValue={setBulkBrandId}
        options={activeBrands.map((b) => ({ value: b.id, label: b.name }))}
        placeholder="Select brand"
        onSubmit={runBulkBrand}
        pending={pending}
      />
      <BulkAssignModal
        open={bulkAction === "process"}
        onClose={() => setBulkAction(null)}
        title="Bulk process assignment"
        description={`Assign ${visibleSelected.size} selected employee(s) to a process. Brand/process relationships are respected; the employee will also be assigned to the process brand.`}
        selectedEmployees={selectedEmployees}
        mode={bulkMode}
        setMode={setBulkMode}
        value={bulkProcessId}
        setValue={setBulkProcessId}
        options={processes.map((p) => ({ value: p.id, label: `${p.brandName} / ${p.name}` }))}
        placeholder="Select process"
        onSubmit={runBulkProcess}
        pending={pending}
      />
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, tone = "zinc" }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number; tone?: "green" | "amber" | "zinc" }) {
  const toneCls = tone === "green" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : tone === "amber" ? "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-4">
        <div className={cn("rounded-lg p-2.5", toneCls)}><Icon className="h-5 w-5" /></div>
        <div>
          <div className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">{value}</div>
          <div className="text-sm text-zinc-500 dark:text-zinc-400">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
    </div>
  );
}

function SortButton({ label, active, dir, onClick }: { label: string; active: boolean; dir: SortDir; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn("inline-flex items-center font-medium hover:text-zinc-900 dark:hover:text-zinc-100", active && "text-zinc-900 dark:text-zinc-100")}>
      {label}
      <span className={cn("ml-1 text-xs", !active && "text-zinc-300 dark:text-zinc-600")}>{active ? (dir === "asc" ? "↑" : "↓") : "↕"}</span>
    </button>
  );
}

function AssignmentChips({ items }: { items: { id: string; name: string }[] }) {
  if (items.length === 0) return <span className="text-zinc-400">—</span>;
  const shown = items.slice(0, 2);
  const rest = items.length - shown.length;
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((i) => <span key={i.id} className="inline-flex rounded-md bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{i.name}</span>)}
      {rest > 0 && <span className="inline-flex rounded-md bg-zinc-100 px-2 py-0.5 text-xs text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">+{rest}</span>}
    </div>
  );
}

function ActionMenu({ open, onToggle, onClose, items }: { open: boolean; onToggle: () => void; onClose: () => void; items: { label: string; onClick: () => void; disabled?: boolean }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open, onClose]);
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={onToggle}
        aria-label="Open actions menu"
        aria-haspopup="menu"
        aria-expanded={open}
        className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        <EllipsisVertical className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-800 dark:bg-zinc-950">
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              disabled={item.disabled}
              onClick={() => { if (item.disabled) return; item.onClick(); onClose(); }}
              className="flex w-full items-center rounded-md px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Field({ label, name, type = "text", required, placeholder }: { label: string; name: string; type?: string; required?: boolean; placeholder?: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={name}>{label} {required && <span className="text-red-500">*</span>}</Label>
      <Input id={name} name={name} type={type} required={required} placeholder={placeholder} />
    </div>
  );
}

function BulkAssignModal({ open, onClose, title, description, selectedEmployees, mode, setMode, value, setValue, options, placeholder, onSubmit, pending, hideMode }: {
  open: boolean; onClose: () => void; title: string; description: string; selectedEmployees: Emp[];
  mode: "ADD" | "REPLACE"; setMode: (m: "ADD" | "REPLACE") => void; value: string; setValue: (v: string) => void;
  options: { value: string; label: string }[]; placeholder: string; onSubmit: () => void; pending: boolean; hideMode?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="space-y-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{description}</p>
        <div className="space-y-1">
          <Label>Target</Label>
          <Select value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="">{placeholder}</option>
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </div>
        {!hideMode && <div className="space-y-1">
          <Label>Assignment mode</Label>
          <Select value={mode} onChange={(e) => setMode(e.target.value as "ADD" | "REPLACE")}>
            <option value="ADD">Add to existing assignments</option>
            <option value="REPLACE">Replace existing assignments</option>
          </Select>
          <p className="text-xs text-zinc-500">{mode === "REPLACE" ? "Existing assignments of this type will be set inactive for selected employees before applying the new assignment." : "Existing assignments will be preserved."}</p>
        </div>}
        <div className="max-h-32 overflow-y-auto rounded-md border border-zinc-200 p-2 text-sm dark:border-zinc-800">
          {selectedEmployees.map((e) => <div key={e.id} className="py-0.5">{e.firstName} {e.lastName}</div>)}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={pending} onClick={onSubmit}>Apply</Button>
        </div>
      </div>
    </Modal>
  );
}

function pageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | "...")[] = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push("...");
  for (let i = left; i <= right; i++) pages.push(i);
  if (right < total - 1) pages.push("...");
  pages.push(total);
  return pages;
}
