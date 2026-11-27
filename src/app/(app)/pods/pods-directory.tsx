"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { addPodMember, bulkSetPodActive, createPod } from "@/lib/actions/pods";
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
import { Download, FilterX, LayoutGrid, List, Plus, Search, ShieldAlert, ShieldCheck, Users, X } from "lucide-react";

type PodRow = {
  id: string;
  name: string;
  description: string | null;
  brandId: string | null;
  brandName: string | null;
  leadEmployeeId: string | null;
  leadName: string | null;
  isActive: boolean;
  createdAt: string;
  memberCount: number;
  activeMemberCount: number;
  processCount: number;
  processNames: string[];
  memberNames: string[];
  eligibleForAnyBrandProcess: number;
  health: "HEALTHY" | "AT_RISK" | "CRITICAL";
  healthReasons: string[];
};

type SortKey = "name" | "brand" | "members" | "processes" | "created" | "health";
type SortDir = "asc" | "desc";
type ViewMode = "table" | "cards";
const PAGE_SIZES = [10, 25, 50] as const;
const HEALTH_ORDER = { CRITICAL: 0, AT_RISK: 1, HEALTHY: 2 } as const;

function csvEscape(value: string) { return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value; }
function healthLabel(h: PodRow["health"]) { return h === "HEALTHY" ? "Healthy" : h === "AT_RISK" ? "At Risk" : "Critical"; }
function healthTone(h: PodRow["health"]) { return h === "HEALTHY" ? "green" : h === "AT_RISK" ? "amber" : "red" as const; }

type BrandOpt = { id: string; name: string; isActive: boolean; processes: { id: string; name: string }[] };
type EmpOpt = { id: string; name: string; employeeCode: string; brandIds: string[]; currentPodName: string | null };
export function PodsDirectory({ pods, brands, employees }: { pods: PodRow[]; brands: BrandOpt[]; employees: EmpOpt[] }) {
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<null | "activate" | "deactivate">(null);
  const [createOpen, setCreateOpen] = useState(false);

  const q = searchParams.get("q") ?? "";
  const brand = searchParams.get("brand") ?? "ALL";
  const status = searchParams.get("status") ?? "ALL";
  const health = searchParams.get("health") ?? "ALL";
  const memberCount = searchParams.get("members") ?? "ALL";
  const processCount = searchParams.get("processes") ?? "ALL";
  const sort = (searchParams.get("sort") as SortKey) || "name";
  const dir = (searchParams.get("dir") as SortDir) || "asc";
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const pageSize = PAGE_SIZES.includes(Number(searchParams.get("pageSize")) as typeof PAGE_SIZES[number]) ? (Number(searchParams.get("pageSize")) as typeof PAGE_SIZES[number]) : 10;
  const viewParam = searchParams.get("view");
  const [view, setView] = useState<ViewMode>(viewParam === "cards" || viewParam === "table" ? viewParam : "table");

  useEffect(() => {
    const stored = typeof window !== "undefined" ? window.localStorage.getItem("podwise-pods-view") : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate persisted view preference after mount
    if (!viewParam && (stored === "table" || stored === "cards")) setView(stored);
  }, [viewParam]);

  function updateParams(next: Record<string, string | null>, resetPage = false) {
    const p = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(next)) {
      const isDefault = v === null || v === "" || v === "ALL" || (k === "sort" && v === "name") || (k === "dir" && v === "asc") || (k === "page" && v === "1") || (k === "pageSize" && v === "10");
      if (isDefault) p.delete(k); else p.set(k, v);
    }
    if (resetPage && !("page" in next)) p.delete("page");
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }
  function setViewMode(next: ViewMode) {
    setView(next);
    if (typeof window !== "undefined") window.localStorage.setItem("podwise-pods-view", next);
    updateParams({ view: next });
  }

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    let rows = pods.filter((p) => {
      if (query) {
        const hay = `${p.name} ${p.id} ${p.brandName ?? ""} ${p.memberNames.join(" ")} ${p.processNames.join(" ")}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (brand !== "ALL" && p.brandId !== brand) return false;
      if (status === "ACTIVE" && !p.isActive) return false;
      if (status === "INACTIVE" && p.isActive) return false;
      if (health !== "ALL" && p.health !== health) return false;
      if (memberCount === "0" && p.activeMemberCount !== 0) return false;
      if (memberCount === "1-5" && !(p.activeMemberCount >= 1 && p.activeMemberCount <= 5)) return false;
      if (memberCount === "6+" && p.activeMemberCount < 6) return false;
      if (processCount === "0" && p.processCount !== 0) return false;
      if (processCount === "1-3" && !(p.processCount >= 1 && p.processCount <= 3)) return false;
      if (processCount === "4+" && p.processCount < 4) return false;
      return true;
    });
    rows = [...rows].sort((a, b) => {
      const mul = dir === "asc" ? 1 : -1;
      let cmp = 0;
      if (sort === "name") cmp = a.name.localeCompare(b.name);
      else if (sort === "brand") cmp = (a.brandName ?? "").localeCompare(b.brandName ?? "");
      else if (sort === "members") cmp = a.activeMemberCount - b.activeMemberCount;
      else if (sort === "processes") cmp = a.processCount - b.processCount;
      else if (sort === "created") cmp = a.createdAt.localeCompare(b.createdAt);
      else if (sort === "health") cmp = HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health];
      return cmp * mul || a.name.localeCompare(b.name);
    });
    return rows;
  }, [pods, q, brand, status, health, memberCount, processCount, sort, dir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filtered.length);

  useEffect(() => { if (page !== safePage) updateParams({ page: String(safePage) }); // eslint-disable-next-line react-hooks/exhaustive-deps -- clamp only when page/safePage change
  }, [page, safePage]);

  const visibleSelected = useMemo(() => { const visible = new Set(filtered.map((p) => p.id)); return new Set(Array.from(selected).filter((id) => visible.has(id))); }, [selected, filtered]);
  const selectedRows = pods.filter((p) => visibleSelected.has(p.id));
  const allPageSelected = pageRows.length > 0 && pageRows.every((r) => visibleSelected.has(r.id));

  function toggleSelect(id: string) { setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }
  function toggleSelectAllPage() { setSelected((prev) => { const next = new Set(prev); if (allPageSelected) pageRows.forEach((r) => next.delete(r.id)); else pageRows.forEach((r) => next.add(r.id)); return next; }); }
  function toggleSort(key: SortKey) { if (sort === key) updateParams({ dir: dir === "asc" ? "desc" : "asc" }, true); else updateParams({ sort: key, dir: "asc" }, true); }

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (q) chips.push({ key: "q", label: `Search: ${q}`, clear: () => updateParams({ q: null }, true) });
  if (brand !== "ALL") chips.push({ key: "brand", label: `Brand: ${brands.find((b) => b.id === brand)?.name ?? brand}`, clear: () => updateParams({ brand: null }, true) });
  if (status !== "ALL") chips.push({ key: "status", label: `Status: ${status}`, clear: () => updateParams({ status: null }, true) });
  if (health !== "ALL") chips.push({ key: "health", label: `Health: ${healthLabel(health as PodRow["health"])}`, clear: () => updateParams({ health: null }, true) });
  if (memberCount !== "ALL") chips.push({ key: "members", label: `Employees: ${memberCount}`, clear: () => updateParams({ members: null }, true) });
  if (processCount !== "ALL") chips.push({ key: "processes", label: `Processes: ${processCount}`, clear: () => updateParams({ processes: null }, true) });

  function exportCsv() {
    const rows = (visibleSelected.size > 0 ? selectedRows : filtered).map((p) => [p.name, p.id, p.brandName ?? "", p.isActive ? "Active" : "Inactive", String(p.activeMemberCount), String(p.processCount), p.leadName ?? "", healthLabel(p.health), p.healthReasons.join(" | "), p.createdAt.slice(0, 10)]);
    const header = ["Pod", "Identifier", "Brand", "Status", "Active Employees", "Brand Processes", "Lead", "Health", "Health Reasons", "Created"];
    const csv = [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `podwise-pods-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
    toast({ title: `Exported ${rows.length} pod(s)`, tone: "success" });
  }

  function runBulk(isActive: boolean) {
    start(async () => {
      const res = await bulkSetPodActive({ podIds: Array.from(visibleSelected), isActive });
      if (res.ok) {
        toast({ title: `Updated ${res.data.updated} pod(s)${res.data.failures.length ? `, ${res.data.failures.length} failed` : ""}`, tone: res.data.failures.length ? "info" : "success" });
        setSelected(new Set()); setBulkAction(null);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  const metrics = { total: pods.length, active: pods.filter((p) => p.isActive).length, critical: pods.filter((p) => p.health === "CRITICAL").length, empty: pods.filter((p) => p.activeMemberCount === 0).length };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">Pods</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Manage operational teams by brand. Pod membership and process eligibility are separate.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" />Export CSV</Button>
          <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" />New Pod</Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={Users} label="Total pods" value={metrics.total} />
        <MetricCard icon={ShieldCheck} label="Active pods" value={metrics.active} tone="text-emerald-600 dark:text-emerald-400" />
        <MetricCard icon={ShieldAlert} label="Critical health" value={metrics.critical} tone="text-red-600 dark:text-red-400" />
        <MetricCard icon={Users} label="Empty active pods" value={metrics.empty} tone="text-amber-600 dark:text-amber-400" />
      </div>

      <Card><CardContent className="space-y-4 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
          <div className="flex-1 space-y-1">
            <Label htmlFor="pod-search">Search</Label>
            <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" /><Input id="pod-search" value={q} onChange={(e) => updateParams({ q: e.target.value }, true)} placeholder="Search by pod, ID, brand, employee, or process..." className="pl-9" /></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:w-[760px]">
            <FilterSelect label="Brand" value={brand} onChange={(v) => updateParams({ brand: v }, true)} options={[["ALL","All brands"], ...brands.map((b) => [b.id, b.name] as [string,string])]} />
            <FilterSelect label="Status" value={status} onChange={(v) => updateParams({ status: v }, true)} options={[["ALL","All statuses"],["ACTIVE","Active"],["INACTIVE","Inactive"]]} />
            <FilterSelect label="Health" value={health} onChange={(v) => updateParams({ health: v }, true)} options={[["ALL","All health"],["HEALTHY","Healthy"],["AT_RISK","At Risk"],["CRITICAL","Critical"]]} />
            <FilterSelect label="Employee count" value={memberCount} onChange={(v) => updateParams({ members: v }, true)} options={[["ALL","Any count"],["0","0 employees"],["1-5","1-5 employees"],["6+","6+ employees"]]} />
            <FilterSelect label="Process count" value={processCount} onChange={(v) => updateParams({ processes: v }, true)} options={[["ALL","Any count"],["0","0 processes"],["1-3","1-3 processes"],["4+","4+ processes"]]} />
            <FilterSelect label="Sort" value={`${sort}:${dir}`} onChange={(v) => { const [s,d]=v.split(":"); updateParams({ sort:s, dir:d }, true); }} options={[["name:asc","Name A-Z"],["name:desc","Name Z-A"],["brand:asc","Brand A-Z"],["members:desc","Employees high-low"],["members:asc","Employees low-high"],["processes:desc","Processes high-low"],["processes:asc","Processes low-high"],["health:asc","Health severity"],["created:desc","Newest"],["created:asc","Oldest"]]} />
          </div>
          <div className="flex gap-1 self-end">
            <Button variant={view==="table"?"primary":"secondary"} size="sm" onClick={() => setViewMode("table")} aria-label="Table view"><List className="h-4 w-4" /></Button>
            <Button variant={view==="cards"?"primary":"secondary"} size="sm" onClick={() => setViewMode("cards")} aria-label="Card view"><LayoutGrid className="h-4 w-4" /></Button>
          </div>
        </div>

        {chips.length > 0 && <div className="flex flex-wrap items-center gap-2">{chips.map((c) => <button key={c.key} onClick={c.clear} className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">{c.label}<X className="h-3 w-3" /></button>)}<button onClick={() => updateParams({ q:null, brand:null, status:null, health:null, members:null, processes:null }, true)} className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"><FilterX className="h-3.5 w-3.5" />Clear all</button></div>}

        {visibleSelected.size > 0 && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/40"><span className="text-sm font-medium">{visibleSelected.size} selected</span><Button size="sm" variant="secondary" onClick={() => setBulkAction("activate")} disabled={pending}>Activate</Button><Button size="sm" variant="secondary" onClick={() => setBulkAction("deactivate")} disabled={pending}>Deactivate</Button><Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button></div>}

        {filtered.length === 0 ? <EmptyState title="No pods found" description="Try adjusting search or filters, or create a new pod." action={<Button onClick={() => setCreateOpen(true)}>New Pod</Button>} /> : view === "table" ? (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800">
            <th className="py-2 pr-2 w-10"><input type="checkbox" aria-label="Select all pods on page" checked={allPageSelected} onChange={toggleSelectAllPage} /></th>
            <Th label="Pod" sortKey="name" sort={sort} dir={dir} onSort={toggleSort} />
            <Th label="Brand" sortKey="brand" sort={sort} dir={dir} onSort={toggleSort} />
            <th className="py-2 px-2">Status</th>
            <Th label="Employees" sortKey="members" sort={sort} dir={dir} onSort={toggleSort} />
            <Th label="Processes" sortKey="processes" sort={sort} dir={dir} onSort={toggleSort} />
            <th className="py-2 px-2">Lead</th>
            <Th label="Health" sortKey="health" sort={sort} dir={dir} onSort={toggleSort} />
            <th className="py-2 px-2">Actions</th>
          </tr></thead><tbody>
            {pageRows.map((p) => (
              <tr key={p.id} className="border-b border-zinc-100 align-top hover:bg-zinc-50/70 dark:border-zinc-900 dark:hover:bg-zinc-900/30">
                <td className="py-3 pr-2"><input type="checkbox" aria-label={`Select ${p.name}`} checked={visibleSelected.has(p.id)} onChange={() => toggleSelect(p.id)} /></td>
                <td className="py-3 pr-3"><Link href={`/pods/${p.id}`} className="font-medium text-zinc-950 hover:underline dark:text-zinc-50">{p.name}</Link><div className="text-xs text-zinc-500 dark:text-zinc-400" title={p.id}>ID: {p.id.slice(0, 8)}…</div></td>
                <td className="py-3 px-2">{p.brandName ?? <span className="text-zinc-400">—</span>}</td>
                <td className="py-3 px-2"><Badge tone={p.isActive ? "green" : "default"}>{p.isActive ? "Active" : "Inactive"}</Badge></td>
                <td className="py-3 px-2">{p.activeMemberCount}</td>
                <td className="py-3 px-2">{p.processCount}</td>
                <td className="py-3 px-2">{p.leadName ?? <span className="text-zinc-400">—</span>}</td>
                <td className="py-3 px-2"><Badge tone={healthTone(p.health)}>{healthLabel(p.health)}</Badge><div className="mt-1 max-w-xs text-xs text-zinc-500 dark:text-zinc-400">{p.healthReasons[0]}</div></td>
                <td className="py-3 px-2"><div className="flex flex-wrap gap-1"><Link href={`/pods/${p.id}`} className="text-xs font-medium text-zinc-700 hover:underline dark:text-zinc-300">View</Link><Link href={`/pods/${p.id}?tab=employees`} className="text-xs text-zinc-500 hover:underline dark:text-zinc-400">Employees</Link><Link href={`/pods/${p.id}?tab=processes`} className="text-xs text-zinc-500 hover:underline dark:text-zinc-400">Processes</Link><button onClick={() => { setSelected(new Set([p.id])); setBulkAction(p.isActive ? "deactivate" : "activate"); }} className="text-xs text-zinc-500 hover:underline dark:text-zinc-400">{p.isActive ? "Deactivate" : "Activate"}</button></div></td>
              </tr>
            ))}
          </tbody></table></div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{pageRows.map((p) => (
            <div key={p.id} className="rounded-xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/80 dark:bg-zinc-950/40">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="flex items-center gap-2"><input type="checkbox" aria-label={`Select ${p.name}`} checked={visibleSelected.has(p.id)} onChange={() => toggleSelect(p.id)} /><Link href={`/pods/${p.id}`} className="truncate font-medium text-zinc-950 hover:underline dark:text-zinc-50">{p.name}</Link></div><div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{p.brandName ?? "No brand"} · ID {p.id.slice(0,8)}…</div></div><Badge tone={p.isActive ? "green" : "default"}>{p.isActive ? "Active" : "Inactive"}</Badge></div>
              <div className="mt-3 flex flex-wrap gap-2"><Badge tone={healthTone(p.health)}>{healthLabel(p.health)}</Badge></div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm"><div className="rounded-md bg-zinc-50 px-2 py-1.5 dark:bg-zinc-900/50"><div className="text-xs text-zinc-500">Employees</div><div className="font-medium">{p.activeMemberCount}</div></div><div className="rounded-md bg-zinc-50 px-2 py-1.5 dark:bg-zinc-900/50"><div className="text-xs text-zinc-500">Brand processes</div><div className="font-medium">{p.processCount}</div></div></div>
              <div className="mt-3 text-xs text-zinc-600 dark:text-zinc-400"><div className="truncate" title={p.healthReasons[0]}>• {p.healthReasons[0]}</div>{p.leadName && <div className="mt-1">Lead: {p.leadName}</div>}</div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs"><Link href={`/pods/${p.id}`} className="font-medium text-zinc-700 hover:underline dark:text-zinc-300">View</Link><Link href={`/pods/${p.id}?tab=employees`} className="text-zinc-500 hover:underline dark:text-zinc-400">Employees</Link><Link href={`/pods/${p.id}?tab=processes`} className="text-zinc-500 hover:underline dark:text-zinc-400">Processes</Link><button onClick={() => { setSelected(new Set([p.id])); setBulkAction(p.isActive ? "deactivate" : "activate"); }} className="text-zinc-500 hover:underline dark:text-zinc-400">{p.isActive ? "Deactivate" : "Activate"}</button></div>
            </div>
          ))}</div>
        )}

        <div className="flex flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-zinc-500 dark:text-zinc-400">Showing {rangeStart}-{rangeEnd} of {filtered.length}</div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="pods-page-size" className="text-xs">Rows</Label>
            <Select id="pods-page-size" value={String(pageSize)} onChange={(e) => updateParams({ pageSize: e.target.value, page: "1" })} className="h-8 w-20 py-0">{PAGE_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
            <Button variant="secondary" size="sm" onClick={() => updateParams({ page: String(Math.max(1, safePage - 1)) })} disabled={safePage <= 1}>Previous</Button>
            <span className="text-sm text-zinc-500">Page {safePage} / {totalPages}</span>
            <Button variant="secondary" size="sm" onClick={() => updateParams({ page: String(Math.min(totalPages, safePage + 1)) })} disabled={safePage >= totalPages}>Next</Button>
          </div>
        </div>
      </CardContent></Card>

      <Modal open={bulkAction !== null} onClose={() => !pending && setBulkAction(null)} title={bulkAction === "activate" ? "Activate selected pods" : "Deactivate selected pods"}>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{bulkAction === "activate" ? "Activate" : "Deactivate"} {visibleSelected.size} selected pod(s)? {bulkAction === "deactivate" ? "Inactive pods remain in records and should not be used for future scheduling per backend rules." : ""}</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setBulkAction(null)} disabled={pending}>Cancel</Button><Button variant={bulkAction === "deactivate" ? "danger" : "primary"} loading={pending} onClick={() => runBulk(bulkAction === "activate")}>Confirm</Button></div>
      </Modal>

      <CreatePodDrawer key={createOpen ? "create-open" : "create-closed"} open={createOpen} onClose={() => setCreateOpen(false)} brands={brands} employees={employees} pending={pending} />
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, tone }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number; tone?: string }) {
  return <Card><CardContent className="flex items-center gap-3 p-4"><div className="rounded-lg bg-zinc-100 p-2 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Icon className="h-4 w-4" /></div><div><div className={cn("text-xl font-semibold text-zinc-950 dark:text-zinc-50", tone)}>{value}</div><div className="text-xs text-zinc-500 dark:text-zinc-400">{label}</div></div></CardContent></Card>;
}
function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return <div className="space-y-1"><Label>{label}</Label><Select value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</Select></div>;
}
function Th({ label, sortKey, sort, dir, onSort }: { label: string; sortKey: SortKey; sort: SortKey; dir: SortDir; onSort: (k: SortKey) => void }) {
  const active = sort === sortKey;
  return <th className="py-2 px-2"><button onClick={() => onSort(sortKey)} className={cn("inline-flex items-center gap-1 font-medium hover:text-zinc-900 dark:hover:text-zinc-100", active ? "text-zinc-900 dark:text-zinc-100" : "")}>{label}{active ? (dir === "asc" ? " ↑" : " ↓") : ""}</button></th>;
}

function CreatePodDrawer({ open, onClose, brands, employees, pending: parentPending }: { open: boolean; onClose: () => void; brands: BrandOpt[]; employees: EmpOpt[]; pending: boolean }) {
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "");
  const [description, setDescription] = useState("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [memberQ, setMemberQ] = useState("");
  // State resets via key remount in parent.
  const selectedBrand = brands.find((b) => b.id === brandId);
  const brandProcesses = selectedBrand?.processes ?? [];
  const eligibleEmployees = employees.filter((e) => {
    if (memberQ.trim()) { const hay = (e.name + " " + e.employeeCode).toLowerCase(); if (!hay.includes(memberQ.trim().toLowerCase())) return false; }
    return true;
  });
  function toggleMember(id: string) { setMemberIds((prev) => prev.includes(id) ? prev.filter((x)=>x!==id) : [...prev, id]); }
  function canNext() { if (step===1) return !!name.trim(); if (step===2) return !!brandId; return true; }
  async function submit() {
    const fd = new FormData(); fd.set("name", name); fd.set("brandId", brandId); fd.set("description", description); fd.set("isActive", "true");
    start(async () => {
      const res = await createPod(fd);
      if (!res.ok) { toast({ title: res.error, tone: "error" }); return; }
      let added = 0; const failures: string[] = [];
      for (const empId of memberIds) {
        const mfd = new FormData(); mfd.set("podId", res.data.id); mfd.set("employeeId", empId);
        const mr = await addPodMember(mfd);
        if (mr.ok) added++; else failures.push(mr.error);
      }
      toast({ title: failures.length ? `Pod created; ${added} member(s) added, ${failures.length} failed` : "Pod created", tone: failures.length ? "info" : "success" });
      onClose();
    });
  }
  const steps = ["Basic info","Brand","Add employees","Supported processes","Review"];
  return (
    <Drawer open={open} onClose={onClose} title="Create pod">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1">{steps.map((s,i)=> <span key={s} className={cn("rounded-full px-2 py-0.5 text-[11px]", step===i+1 ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300")}>{i+1}. {s}</span>)}</div>
        {step===1 && <div className="space-y-3"><div className="space-y-1"><Label>Pod name *</Label><Input value={name} onChange={(e)=>setName(e.target.value)} required /></div><div className="space-y-1"><Label>Description (optional)</Label><Input value={description} onChange={(e)=>setDescription(e.target.value)} /></div></div>}
        {step===2 && <div className="space-y-3"><div className="space-y-1"><Label>Associated brand *</Label><Select value={brandId} onChange={(e)=>{ setBrandId(e.target.value); setMemberIds([]); }}><option value="">Select brand</option>{brands.map((b)=><option key={b.id} value={b.id}>{b.name}</option>)}</Select></div><p className="text-xs text-zinc-500">Every pod belongs to exactly one brand. Brand processes will be shown for review.</p></div>}
        {step===3 && <div className="space-y-3"><div className="space-y-1"><Label>Search employees</Label><Input value={memberQ} onChange={(e)=>setMemberQ(e.target.value)} placeholder="Search by name or code..." /></div><div className="max-h-64 overflow-auto rounded-md border border-zinc-200 dark:border-zinc-800">{eligibleEmployees.slice(0,80).map((e)=>{ const checked = memberIds.includes(e.id); const brandOk = !brandId || e.brandIds.length===0 || e.brandIds.includes(brandId); return <label key={e.id} className="flex items-start gap-2 border-b border-zinc-100 px-3 py-2 text-sm last:border-0 dark:border-zinc-900"><input type="checkbox" checked={checked} onChange={()=>toggleMember(e.id)} className="mt-1" /><div><div className="font-medium">{e.name} <span className="text-zinc-400">({e.employeeCode})</span></div><div className="text-xs text-zinc-500">{e.currentPodName ? `Current pod: ${e.currentPodName}` : "No active pod"}{!brandOk ? " · brand mismatch warning" : ""}</div></div></label>; })}</div><p className="text-xs text-zinc-500">Selected: {memberIds.length}. Single-primary-pod is enforced when members are added.</p></div>}
        {step===4 && <div className="space-y-3"><p className="text-sm text-zinc-600 dark:text-zinc-400">Processes belonging to <strong>{selectedBrand?.name ?? "selected brand"}</strong>. This step is informational: pod-process support cannot be persisted in the current schema.</p><div className="rounded-md border border-amber-200/70 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300">Limitation: no persisted PodProcess relation. Adding/removing supported processes is not available. Employee process eligibility remains separate.</div><div className="space-y-2">{brandProcesses.length===0 ? <p className="text-sm text-zinc-500">No active processes for this brand.</p> : brandProcesses.map((p)=><div key={p.id} className="rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">{p.name}</div>)}</div></div>}
        {step===5 && <div className="space-y-3"><div className="rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800"><dl className="space-y-2"><div><dt className="text-zinc-500">Name</dt><dd className="font-medium">{name}</dd></div><div><dt className="text-zinc-500">Brand</dt><dd className="font-medium">{selectedBrand?.name ?? "—"}</dd></div><div><dt className="text-zinc-500">Description</dt><dd>{description || "—"}</dd></div><div><dt className="text-zinc-500">Initial members</dt><dd>{memberIds.length ? memberIds.map((id)=>employees.find((e)=>e.id===id)?.name).filter(Boolean).join(", ") : "None"}</dd></div><div><dt className="text-zinc-500">Brand processes (informational)</dt><dd>{brandProcesses.length ? brandProcesses.map((p)=>p.name).join(", ") : "None"}</dd></div></dl></div><div className="text-xs text-zinc-500">On create: pod will be created, then selected employees will be added with single-primary-pod enforcement. Supported process persistence is not available.</div></div>}
        <div className="flex gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          {step > 1 && <Button type="button" variant="secondary" onClick={()=>setStep(step-1)} disabled={pending || parentPending}>Back</Button>}
          {step < 5 ? <Button type="button" onClick={()=> canNext() && setStep(step+1)} disabled={!canNext()}>Next</Button> : <Button type="button" loading={pending || parentPending} onClick={submit}>Create pod</Button>}
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Drawer>
  );
}
