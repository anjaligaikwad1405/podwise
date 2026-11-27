import Link from "next/link";

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-zinc-500">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, i) => (
          <li key={`${item.label}-${i}`} className="flex items-center gap-1">
            {i > 0 && <span>/</span>}
            {item.href ? <Link href={item.href} className="hover:text-zinc-900 dark:hover:text-zinc-100 underline-offset-2 hover:underline">{item.label}</Link> : <span className="text-zinc-700 dark:text-zinc-300">{item.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
