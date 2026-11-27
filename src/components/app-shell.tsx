"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { AppNav } from "./app-nav";
import { ThemeToggle } from "./theme";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/login/actions";

const STORAGE_KEY = "podwise-sidebar-collapsed";

type ShellUser = { name: string; email: string | null; role: "ADMIN" | "MANAGER" | "VIEWER" } | null;

export function AppShell({ children, user }: { children: React.ReactNode; user?: ShellUser }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    /* eslint-disable react-hooks/set-state-in-effect -- sync persisted preference after mount */
    setCollapsed(stored === "true");
    setMounted(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  function toggleCollapsed() {
    setCollapsed((v) => {
      const next = !v;
      localStorage.setItem(STORAGE_KEY, String(next));
      return next;
    });
  }

  // Use stable default before mount to avoid hydration mismatch
  const isCollapsed = mounted ? collapsed : false;

  return (
    <div className="min-h-screen bg-zinc-100 dark:bg-[#0b1220]">
      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-zinc-200/80 bg-white/95 px-4 py-3 backdrop-blur dark:border-zinc-800/80 dark:bg-[#0f1729]/95 md:hidden">
        <Link href="/dashboard" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">P</div>
          <span className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">Podwise</span>
        </Link>
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="absolute inset-0 bg-zinc-950/40" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#0f1729]">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-4 dark:border-zinc-800">
              <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">P</div>
                <div>
                  <div className="text-base font-semibold text-zinc-950 dark:text-zinc-50">Podwise</div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Workforce operations</div>
                </div>
              </Link>
              <button onClick={() => setMobileOpen(false)} aria-label="Close menu" className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-2 py-2"><ThemeToggle /></div>
            <div className="flex-1 overflow-y-auto">
              <AppNav onNavigate={() => setMobileOpen(false)} role={user?.role} />
            </div>
            {user && (
              <div className="border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    {user.name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{user.name}</div>
                    <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{user.role}</div>
                  </div>
                  <form action={logoutAction}>
                    <button type="submit" aria-label="Sign out" className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                      <LogOut className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="mx-auto flex min-h-[calc(100vh-57px)] max-w-[1600px] md:min-h-screen">
        {/* Desktop sidebar */}
        <aside
          className={cn(
            "hidden shrink-0 border-r border-zinc-200/80 bg-white transition-[width] duration-200 ease-in-out dark:border-zinc-800/80 dark:bg-[#0f1729] md:flex md:flex-col",
            isCollapsed ? "w-[72px]" : "w-64",
          )}
        >
          <div className={cn("flex items-center border-b border-zinc-200/80 dark:border-zinc-800/80", isCollapsed ? "justify-center px-2 py-4" : "justify-between px-4 py-4")}>
            <Link href="/dashboard" className={cn("flex items-center gap-2 overflow-hidden", isCollapsed && "justify-center")}>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-sm font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">P</div>
              {!isCollapsed && (
                <div className="min-w-0">
                  <div className="truncate text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">Podwise</div>
                  <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">Workforce operations</div>
                </div>
              )}
            </Link>
            {!isCollapsed && (
              <button
                onClick={toggleCollapsed}
                aria-label="Collapse sidebar"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
          </div>

          {isCollapsed && (
            <div className="flex justify-center px-2 pt-3">
              <button
                onClick={toggleCollapsed}
                aria-label="Expand sidebar"
                className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <PanelLeftOpen className="h-5 w-5" />
              </button>
            </div>
          )}

          <div className={cn("py-2", isCollapsed ? "px-2" : "px-3")}>
            <ThemeToggle collapsed={isCollapsed} />
          </div>

          <div className="flex-1 overflow-y-auto">
            <AppNav collapsed={isCollapsed} role={user?.role} />
          </div>

          <div className={cn("border-t border-zinc-200/80 dark:border-zinc-800/80", isCollapsed ? "px-2 py-3" : "px-4 py-3")}>
            {user ? (
              <div className={cn("flex items-center", isCollapsed ? "justify-center" : "gap-3")}>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200" title={user.name}>
                  {user.name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()}
                </div>
                {!isCollapsed && (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{user.name}</div>
                      <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{user.role}</div>
                    </div>
                    <form action={logoutAction}>
                      <button type="submit" aria-label="Sign out" className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
                        <LogOut className="h-4 w-4" />
                      </button>
                    </form>
                  </>
                )}
              </div>
            ) : (
              !isCollapsed && <div className="text-[11px] text-zinc-500 dark:text-zinc-500">Smart Roster Management</div>
            )}
            {isCollapsed && user && (
              <form action={logoutAction} className="mt-2 flex justify-center">
                <button type="submit" aria-label="Sign out" className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
                  <LogOut className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </div>
  );
}