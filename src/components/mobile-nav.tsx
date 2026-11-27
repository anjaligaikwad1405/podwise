"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import { AppNav } from "./app-nav";
import { ThemeToggle } from "./theme";

export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <div className="md:hidden">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="text-lg font-semibold">Podwise</div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button onClick={() => setOpen((v) => !v)} aria-label="Toggle menu" className="rounded-md p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950" onClick={() => setOpen(false)}>
          <AppNav />
        </div>
      )}
    </div>
  );
}
