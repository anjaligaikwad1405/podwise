"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, LayoutDashboard, Users, Network, CalendarRange, FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { roleHasPermission } from "@/lib/access/permissions";
import type { Role } from "@/lib/access/types";

const items = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard:view" as const },
  { href: "/employees", label: "Employees", icon: Users, permission: "employees:view" as const },
  { href: "/brands", label: "Brands", icon: Building2, permission: "brands:view" as const },
  { href: "/pods", label: "Pods", icon: Network, permission: "pods:view" as const },
  { href: "/rosters", label: "Rosters", icon: CalendarRange, permission: "rosters:view" as const },
  { href: "/scenarios", label: "Scenarios", icon: FlaskConical, permission: "scenarios:view" as const },
];

export function AppNav({ collapsed = false, onNavigate, role }: { collapsed?: boolean; onNavigate?: () => void; role?: Role }) {
  const pathname = usePathname();
  const visibleItems = role ? items.filter((item) => roleHasPermission(role, item.permission)) : items;
  return (
    <nav className={cn("space-y-1", collapsed ? "px-2 py-3" : "p-3")} aria-label="Main navigation">
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const link = (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:focus-visible:ring-zinc-600",
              collapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5",
              active
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100",
            )}
          >
            <Icon className={cn("shrink-0", collapsed ? "h-5 w-5" : "h-4 w-4")} />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </Link>
        );
        return collapsed ? (
          <Tooltip key={item.href} content={item.label} side="right" className="w-full">
            {link}
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}
