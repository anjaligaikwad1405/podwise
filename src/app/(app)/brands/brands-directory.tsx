"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { bulkSetBrandActive } from "@/lib/actions/brands";
import { brandHealthLabel, brandHealthTone, type BrandHealthLevel } from "@/lib/brands/health";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  Building2,
  Download,
  FilterX,
  LayoutGrid,
  List,
  Search,
  ShieldAlert,
  ShieldCheck,

  Workflow,
  X,
} from "lucide-react";

type BrandRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  processCount: number;
  activeProcessCount: number;
  employeeCount: number;
  activeEmployeeCount: number;
  coveredActiveProcesses: number;
  totalActiveProcesses: number;
  processNames: string[];
  health: BrandHealthLevel;
  healthReasons: string[];
  healthMetrics: {
    activeEligibleEmployees: number;
    singleResourceProcesses: string[];
    zeroCoverageProcesses: string[];
    unresolvedCriticalConflicts: number;
    unresolvedWarningConflicts: number;
    uncoveredOperatingDays: number;
  };
};

type SortKey = "name" | "employees" | "processes" | "health" | "created";
type SortDir = "asc" | "desc";
type ViewMode = "table" | "cards";
const PAGE_SIZES = [10, 25, 50] as const;
const HEALTH_ORDER: Record<BrandHealthLevel, number> = { CRITICAL: 0, AT_RISK: 1, HEALTHY: 2 };

function csvEscape(value: string) {
  if (/[",\n]/.test(value)) return `"${value.replaceAll("\"", "\"\"")}"`;
  return value;
}

function coverageLabel(b: BrandRow) {
  if (b.totalActiveProcesses === 0) return "No active processes";
  if (b.coveredActiveProcesses === b.totalActiveProcesses) return "Fully covered";
  return `${b.coveredActiveProcesses}/${b.totalActiveProcesses} covered`;
}

function coverageStatus(b: BrandRow): "ALL" | "FULL" | "GAPS" | "NONE" {
  if (b.totalActiveProcesses === 0) return "NONE";
  if (b.coveredActiveProcesses === b.totalActiveProcesses) return "FULL";
  return "GAPS";
}

export function BrandsDirectory({ brands, referenceMonth, referenceYear }: { brands: BrandRow[]; referenceMonth: number; referenceYear: number }) {
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<null | "activate" | "deactivate">(null);

  const q = searchParams.get("q") ?? "";
  const status = searchParams.get("status") ?? "ALL";
  const health = searchParams.get("health") ?? "ALL";
  const coverage = searchParams.get("coverage") ?? "ALL";
  const sort = (searchParams.get("sort") as SortKey) || "name";
  const dir = (searchParams.get("dir") as SortDir) || "asc";
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const pageSize = PAGE_SIZES.includes(Number(searchParams.get("pageSize")) as typeof PAGE_SIZES[number]) ? (Number(searchParams.get("pageSize")) as typeof PAGE_SIZES[number]) : 10;
  const viewParam = searchParams.get("view");
  const [view, setView] = useState<ViewMode>(viewParam === "cards" || viewParam === "table" ? viewParam : "table");

  useEffect(() => {
    const stored = typeof window !== "undefined" ? window.localStorage.getItem("podwise-brands-view") : null;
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
    if (typeof window !== "undefined") window.localStorage.setItem("podwise-brands-view", next);
    updateParams({ view: next });
  }

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    let rows = brands.filter((b) => {
      if (query) {
        const hay = `${b.name} ${b.slug} ${b.processNames.join(" ")}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (status === "ACTIVE" && !b.isActive) return false;
      if (status === "INACTIVE" && b.isActive) return false;
      if (health !== "ALL" && b.health !== health) return false;
      if (coverage !== "ALL" && coverageStatus(b) !== coverage) return false;
      return true;
    });
    rows = [...rows].sort((a, b) => {
      const mul = dir === "asc" ? 1 : -1;
      let cmp = 0;
      if (sort === "name") cmp = a.name.localeCompare(b.name);
      else if (sort === "employees") cmp = a.activeEmployeeCount - b.activeEmployeeCount;
      else if (sort === "processes") cmp = a.processCount - b.processCount;
      else if (sort === "health") cmp = HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health];
      else if (sort === "created") cmp = a.createdAt.localeCompare(b.createdAt);
      return cmp * mul || a.name.localeCompare(b.name);
    });
    return rows;
  }, [brands, q, status, health, coverage, sort, dir]);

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
    const visible = new Set(filtered.map((b) => b.id));
    return new Set(Array.from(selected).filter((id) => visible.has(id)));
  }, [selected, filtered]);
  const selectedRows = brands.filter((b) => visibleSelected.has(b.id));
  const allPageSelected = pageRows.length > 0 && pageRows.every((r) => visibleSelected.has(r.id));

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function toggleSelectAllPage() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) pageRows.forEach((r) => next.delete(r.id));
      else pageRows.forEach((r) => next.add(r.id));
      return next;
    });
  }

  function toggleSort(key: SortKey) {
    if (sort === key) updateParams({ dir: dir === "asc" ? "desc" : "asc" }, true);
    else updateParams({ sort: key, dir: key === "health" ? "asc" : "asc" }, true);
  }

  const activeFilterChips: { key: string; label: string; clear: () => void }[] = [];
  if (q) activeFilterChips.push({ key: "q", label: `Search: ${q}`, clear: () => updateParams({ q: null }, true) });
  if (status !== "ALL") activeFilterChips.push({ key: "status", label: `Status: ${status}`, clear: () => updateParams({ status: null }, true) });
  if (health !== "ALL") activeFilterChips.push({ key: "health", label: `Health: ${brandHealthLabel(health as BrandHealthLevel)}`, clear: () => updateParams({ health: null }, true) });
  if (coverage !== "ALL") activeFilterChips.push({ key: "coverage", label: `Coverage: ${coverage === "FULL" ? "Fully covered" : coverage === "GAPS" ? "Has gaps" : "No active processes"}`, clear: () => updateParams({ coverage: null }, true) });

  function clearAllFilters() {
    updateParams({ q: null, status: null, health: null, coverage: null }, true);
  }

  function exportCsv() {
    const rows = (visibleSelected.size > 0 ? selectedRows : filtered).map((b) => [
      b.name, b.slug, b.isActive ? "Active" : "Inactive", String(b.processCount), String(b.activeEmployeeCount),
      coverageLabel(b), brandHealthLabel(b.health), b.healthReasons.join(" | "), b.createdAt.slice(0, 10),
    ]);
    const header = ["Name", "Slug", "Status", "Processes", "Active Employees", "Coverage", "Health", "Health Reasons", "Created"];
    const csv = [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `podwise-brands-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `Exported ${rows.length} brand(s)`, tone: "success" });
  }

  function runBulk(isActive: boolean) {
    start(async () => {
      const res = await bulkSetBrandActive({ brandIds: Array.from(visibleSelected), isActive });
      if (res.ok) {
        const msg = `Updated ${res.data.updated} brand(s)` + (res.data.failures.length ? `. ${res.data.failures.length} failed.` : "");
        toast({ title: msg, tone: res.data.failures.length ? "info" : "success" });
        setSelected(new Set());
        setBulkAction(null);
      } else toast({ title: res.error, tone: "error" });
    });
  }

  const metrics = {
    total: brands.length,
    active: brands.filter((b) => b.isActive).length,
    critical: brands.filter((b) => b.health === "CRITICAL").length,
    gaps: brands.filter((b) => coverageStatus(b) === "GAPS").length,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">Brands</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Manage brands, processes, eligibility, coverage, and operational health. Reference period: {referenceMonth}/{referenceYear}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" />Export CSV</Button>
          <Link href="/brands/new" className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">New Brand</Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={Building2} label="Total brands" value={metrics.total} />
        <MetricCard icon={ShieldCheck} label="Active brands" value={metrics.active} tone="text-emerald-600 dark:text-emerald-400" />
        <MetricCard icon={ShieldAlert} label="Critical health" value={metrics.critical} tone="text-red-600 dark:text-red-400" />
        <MetricCard icon={Workflow} label="Coverage gaps" value={metrics.gaps} tone="text-amber-600 dark:text-amber-400" />
      </div>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <div className="flex-1 space-y-1">
              <Label htmlFor="brand-search">Search</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <Input id="brand-search" value={q} onChange={(e) => updateParams({ q: e.target.value }, true)} placeholder="Search by brand, slug, or process..." className="pl-9" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:w-[720px]">
              <FilterSelect label="Status" value={status} onChange={(v) => updateParams({ status: v }, true)} options={[["ALL","All statuses"],["ACTIVE","Active"],["INACTIVE","Inactive"]]} />
              <FilterSelect label="Health" value={health} onChange={(v) => updateParams({ health: v }, true)} options={[["ALL","All health"],["HEALTHY","Healthy"],["AT_RISK","At Risk"],["CRITICAL","Critical"]]} />
              <FilterSelect label="Coverage" value={coverage} onChange={(v) => updateParams({ coverage: v }, true)} options={[["ALL","All coverage"],["FULL","Fully covered"],["GAPS","Has gaps"],["NONE","No active processes"]]} />
              <FilterSelect label="Sort" value={`${sort}:${dir}`} onChange={(v) => { const [s,d] = v.split(":"); updateParams({ sort: s, dir: d }, true); }} options={[["name:asc","Name A-Z"],["name:desc","Name Z-A"],["employees:desc","Employees high-low"],["employees:asc","Employees low-high"],["processes:desc","Processes high-low"],["processes:asc","Processes low-high"],["health:asc","Health severity"],["created:desc","Newest"],["created:asc","Oldest"]]} />
            </div>
            <div className="flex gap-1 self-end">
              <Button variant={view === "table" ? "primary" : "secondary"} size="sm" onClick={() => setViewMode("table")} aria-label="Table view"><List className="h-4 w-4" /></Button>
              <Button variant={view === "cards" ? "primary" : "secondary"} size="sm" onClick={() => setViewMode("cards")} aria-label="Card view"><LayoutGrid className="h-4 w-4" /></Button>
            </div>
          </div>

          {activeFilterChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {activeFilterChips.map((chip) => (
                <button key={chip.key} onClick={chip.clear} className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
                  {chip.label}<X className="h-3 w-3" />
                </button>
              ))}
              <button onClick={clearAllFilters} className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"><FilterX className="h-3.5 w-3.5" />Clear all</button>
            </div>
          )}

          {visibleSelected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/40">
              <span className="text-sm font-medium">{visibleSelected.size} selected</span>
              <Button size="sm" variant="secondary" onClick={() => setBulkAction("activate")} disabled={pending}>Activate</Button>
              <Button size="sm" variant="secondary" onClick={() => setBulkAction("deactivate")} disabled={pending}>Deactivate</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
            </div>
          )}

          {filtered.length === 0 ? (
            <EmptyState title="No brands found" description="Try adjusting search or filters, or create a new brand." action={<Link href="/brands/new" className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">New Brand</Link>} />
          ) : view === "table" ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-left text-zinc-500 dark:border-zinc-800">
                    <th className="py-2 pr-2 w-10"><input type="checkbox" aria-label="Select all brands on page" checked={allPageSelected} onChange={toggleSelectAllPage} /></th>
                    <Th label="Brand" sortKey="name" sort={sort} dir={dir} onSort={toggleSort} />
                    <th className="py-2 px-2">Status</th>
                    <Th label="Processes" sortKey="processes" sort={sort} dir={dir} onSort={toggleSort} />
                    <Th label="Employees" sortKey="employees" sort={sort} dir={dir} onSort={toggleSort} />
                    <th className="py-2 px-2">Coverage</th>
                    <Th label="Health" sortKey="health" sort={sort} dir={dir} onSort={toggleSort} />
                    <th className="py-2 px-2">Warnings</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((b) => (
                    <tr key={b.id} className="border-b border-zinc-100 align-top hover:bg-zinc-50/70 dark:border-zinc-900 dark:hover:bg-zinc-900/30">
                      <td className="py-3 pr-2"><input type="checkbox" aria-label={`Select ${b.name}`} checked={visibleSelected.has(b.id)} onChange={() => toggleSelect(b.id)} /></td>
                      <td className="py-3 pr-3">
                        <Link href={`/brands/${b.id}`} className="font-medium text-zinc-950 hover:underline dark:text-zinc-50">{b.name}</Link>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400">/{b.slug}</div>
                        {b.description && <div className="mt-1 max-w-xs truncate text-xs text-zinc-500 dark:text-zinc-400">{b.description}</div>}
                      </td>
                      <td className="py-3 px-2"><Badge tone={b.isActive ? "green" : "default"}>{b.isActive ? "Active" : "Inactive"}</Badge></td>
                      <td className="py-3 px-2 text-zinc-700 dark:text-zinc-300">{b.processCount} <span className="text-xs text-zinc-500">({b.activeProcessCount} active)</span></td>
                      <td className="py-3 px-2 text-zinc-700 dark:text-zinc-300">{b.activeEmployeeCount}</td>
                      <td className="py-3 px-2"><CoverageBadge brand={b} /></td>
                      <td className="py-3 px-2">
                        <Badge tone={brandHealthTone(b.health)}>{brandHealthLabel(b.health)}</Badge>
                        <div className="mt-1 max-w-xs text-xs text-zinc-500 dark:text-zinc-400">{b.healthReasons[0]}</div>
                      </td>
                      <td className="py-3 px-2 text-xs text-zinc-600 dark:text-zinc-400">
                        {b.healthReasons.slice(0, 2).map((r, i) => <div key={i} className="max-w-xs truncate" title={r}>• {r}</div>)}
                        {b.healthReasons.length > 2 && <div>+{b.healthReasons.length - 2} more</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {pageRows.map((b) => (
                <div key={b.id} className="rounded-xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/80 dark:bg-zinc-950/40">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <input type="checkbox" aria-label={`Select ${b.name}`} checked={visibleSelected.has(b.id)} onChange={() => toggleSelect(b.id)} />
                        <Link href={`/brands/${b.id}`} className="truncate font-medium text-zinc-950 hover:underline dark:text-zinc-50">{b.name}</Link>
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">/{b.slug}</div>
                    </div>
                    <Badge tone={b.isActive ? "green" : "default"}>{b.isActive ? "Active" : "Inactive"}</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge tone={brandHealthTone(b.health)}>{brandHealthLabel(b.health)}</Badge>
                    <CoverageBadge brand={b} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-md bg-zinc-50 px-2 py-1.5 dark:bg-zinc-900/50"><div className="text-xs text-zinc-500">Processes</div><div className="font-medium">{b.processCount}</div></div>
                    <div className="rounded-md bg-zinc-50 px-2 py-1.5 dark:bg-zinc-900/50"><div className="text-xs text-zinc-500">Employees</div><div className="font-medium">{b.activeEmployeeCount}</div></div>
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                    {b.healthReasons.slice(0, 2).map((r, i) => <div key={i} className="truncate" title={r}>• {r}</div>)}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-zinc-500 dark:text-zinc-400">Showing {rangeStart}-{rangeEnd} of {filtered.length}</div>
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="brands-page-size" className="text-xs">Rows</Label>
              <Select id="brands-page-size" value={String(pageSize)} onChange={(e) => updateParams({ pageSize: e.target.value, page: "1" })} className="h-8 w-20 py-0">
                {PAGE_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
              <Button variant="secondary" size="sm" onClick={() => updateParams({ page: String(Math.max(1, safePage - 1)) })} disabled={safePage <= 1}>Previous</Button>
              <span className="text-sm text-zinc-500">Page {safePage} / {totalPages}</span>
              <Button variant="secondary" size="sm" onClick={() => updateParams({ page: String(Math.min(totalPages, safePage + 1)) })} disabled={safePage >= totalPages}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Modal open={bulkAction !== null} onClose={() => !pending && setBulkAction(null)} title={bulkAction === "activate" ? "Activate selected brands" : "Deactivate selected brands"}>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {bulkAction === "activate" ? "Activate" : "Deactivate"} {visibleSelected.size} selected brand(s)? {bulkAction === "deactivate" ? "Inactive brands remain in data but are treated as inactive by operational workflows." : "Active brands become available for normal operations."}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setBulkAction(null)} disabled={pending}>Cancel</Button>
          <Button variant={bulkAction === "deactivate" ? "danger" : "primary"} loading={pending} onClick={() => runBulk(bulkAction === "activate")}>Confirm</Button>
        </div>
      </Modal>
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, tone }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number; tone?: string }) {
  return (
    <Card><CardContent className="flex items-center gap-3 p-4"><div className="rounded-lg bg-zinc-100 p-2 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Icon className="h-4 w-4" /></div><div><div className={cn("text-xl font-semibold text-zinc-950 dark:text-zinc-50", tone)}>{value}</div><div className="text-xs text-zinc-500 dark:text-zinc-400">{label}</div></div></CardContent></Card>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </div>
  );
}

function Th({ label, sortKey, sort, dir, onSort }: { label: string; sortKey: SortKey; sort: SortKey; dir: SortDir; onSort: (k: SortKey) => void }) {
  const active = sort === sortKey;
  return (
    <th className="py-2 px-2">
      <button onClick={() => onSort(sortKey)} className={cn("inline-flex items-center gap-1 font-medium hover:text-zinc-900 dark:hover:text-zinc-100", active ? "text-zinc-900 dark:text-zinc-100" : "")}>
        {label}{active ? (dir === "asc" ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );
}

function CoverageBadge({ brand }: { brand: BrandRow }) {
  const status = coverageStatus(brand);
  if (status === "NONE") return <Badge tone="default">No active processes</Badge>;
  if (status === "FULL") return <Badge tone="green">{coverageLabel(brand)}</Badge>;
  return <Badge tone="amber">{coverageLabel(brand)}</Badge>;
}