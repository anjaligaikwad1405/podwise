"use client";

import { Button } from "@/components/ui/button";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950/30">
      <h2 className="text-lg font-semibold text-red-800 dark:text-red-200">Something went wrong</h2>
      <p className="mt-1 text-sm text-red-700 dark:text-red-300">{error.message || "An unexpected error occurred."}</p>
      <Button className="mt-4" variant="secondary" onClick={reset}>Try again</Button>
    </div>
  );
}
