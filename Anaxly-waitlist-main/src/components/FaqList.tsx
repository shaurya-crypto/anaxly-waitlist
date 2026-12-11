import type { Faq } from '../seo/content'

const card = 'lift-card rounded-3xl border border-[var(--border-subtle)] bg-white p-6 sm:p-7 shadow-xs'

/** Plain-HTML question and answer list (no FAQPage schema: no Google rich result since May 2026). */
export default function FaqList({ title, items }: { title: string; items: Faq[] }) {
  return (
    <section className="mt-24 max-w-3xl mx-auto">
      <h2 className="font-sans text-3xl sm:text-4xl font-extrabold text-[var(--ink-primary)] tracking-tight text-center mb-8">{title}</h2>
      <div className="space-y-4">
        {items.map((f) => (
          <div key={f.q} className={card}>
            <h3 className="text-base font-bold">{f.q}</h3>
            <p className="text-sm text-[var(--ink-secondary)] mt-1.5 leading-relaxed">{f.a}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
