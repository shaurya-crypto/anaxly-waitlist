import { Link } from 'react-router-dom'

export interface Crumb {
  name: string
  path: string
}

/** Visible breadcrumb trail. The matching BreadcrumbList JSON-LD comes from src/seo/routes.ts. */
export default function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-xs font-semibold text-[var(--ink-muted)] mb-6">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((c, i) => (
          <li key={c.path} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true">/</span>}
            {i === items.length - 1 ? (
              <span aria-current="page">{c.name}</span>
            ) : (
              <Link className="plain-link" to={c.path}>{c.name}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
