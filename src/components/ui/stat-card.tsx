import { Card, CardContent, CardHeader, CardTitle } from "./card";
import type { ReactNode } from "react";

export function StatCard({ title, value, detail, icon }: { title: string; value: ReactNode; detail?: ReactNode; icon?: ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-zinc-600 dark:text-zinc-400">{title}</CardTitle>
        {icon}
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold text-zinc-950 dark:text-zinc-50">{value}</div>
        {detail && <div className="mt-1 text-xs text-zinc-500">{detail}</div>}
      </CardContent>
    </Card>
  );
}
