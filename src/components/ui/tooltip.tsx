"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

type Side = "top" | "right";

export function Tooltip({ content, children, side = "top", className }: { content: string; children: React.ReactNode; side?: Side; className?: string }) {
  const [show, setShow] = useState(false);
  const pos = side === "right"
    ? "left-full top-1/2 ml-2 -translate-y-1/2"
    : "bottom-full left-1/2 mb-1 -translate-x-1/2";
  return (
    <span
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
      onFocus={() => setShow(true)}
      onBlur={() => setShow(false)}
    >
      {children}
      {show && (
        <span role="tooltip" className={cn("absolute z-50 whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-xs text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900", pos)}>
          {content}
        </span>
      )}
    </span>
  );
}
