import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import Breadcrumbs, { type Crumb } from '../components/Breadcrumbs'
import FaqList from '../components/FaqList'
import { MARKING_POINTS, REVISION_PLAN } from '../seo/content'

const h2 = 'font-sans text-3xl sm:text-4xl font-extrabold text-[var(--ink-primary)] tracking-tight'
const card = 'lift-card rounded-3xl border border-[var(--border-subtle)] bg-white p-6 sm:p-7 shadow-xs'
const HOME: Crumb = { name: 'Home', path: '/' }
const HUB: Crumb = { name: 'CBSE board exam', path: '/cbse-board-exam' }

function Shell({ crumbs, eyebrow, title, intro, children }: { crumbs: Crumb[]; eyebrow: string; title: string; intro: string; children: ReactNode }) {
  return (
    <div className="pricing-port text-[var(--ink-primary)] antialiased font-sans">
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 lg:px-10 pt-28 sm:pt-32 pb-24">
        <Breadcrumbs items={crumbs} />
        <section className="text-center max-w-3xl mx-auto space-y-4">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="font-sans text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12]">{title}</h1>
          <p className="text-base sm:text-lg font-medium text-[var(--ink-secondary)] leading-relaxed">{intro}</p>
        </section>
        {children}
        <section className="mt-20 text-center max-w-2xl mx-auto space-y-3">
          <h2 className={h2}>Want a tutor to run this plan with you?</h2>
          <p className="text-[var(--ink-secondary)]">
            The <Link className="plain-link" to="/crash-course">Anaxly CBSE crash course</Link> covers the whole syllabus in 45 days of live
            1-on-1 classes, then 15 days of revision with board-pattern mock tests checked against the marking key.
          </p>
        </section>
      </div>
    </div>
  )
}

const HUB_LINKS = [
  { to: '/cbse-board-exam/revision-plan', h: '15-day revision plan', p: 'A day-by-day plan for the last two weeks before a board paper.' },
  { to: '/cbse-board-exam/marking-scheme', h: 'How step marking works', p: 'Which steps earn marks, and why students lose marks they deserved.' },
  { to: '/crash-course', h: '60-day crash course', p: 'The full syllabus in 45 days, then 15 days of revision, for Classes 9–12.' },
]

export function BoardExamHub() {
  return (
    <Shell
      crumbs={[HOME, HUB]}
      eyebrow="CBSE board exam preparation"
      title="CBSE board exam preparation for Class 10 and 12"
      intro="Plans and explainers for the CBSE Class 10 and Class 12 board exams: how to use the last weeks before a paper, and how answers are marked. Always check dates and syllabus changes on the official CBSE website, cbse.gov.in."
    >
      <section className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-5">
        {HUB_LINKS.map((l) => (
          <Link key={l.to} to={l.to} className={`${card} block`}>
            <h2 className="text-lg font-bold">{l.h}</h2>
            <p className="text-sm text-[var(--ink-secondary)] mt-1.5">{l.p}</p>
          </Link>
        ))}
      </section>
    </Shell>
  )
}

export function RevisionPlan() {
  return (
    <Shell
      crumbs={[HOME, HUB, { name: '15-day revision plan', path: '/cbse-board-exam/revision-plan' }]}
      eyebrow="CBSE board exam · Revision"
      title="How do I revise for a CBSE board paper in 15 days?"
      intro="Spend the first days finding weak chapters, the middle days fixing them and practising past-year questions against the marking scheme, and the last days on full timed papers. The plan works for any CBSE Class 10 or 12 Maths or Science paper; adjust the chapter list to your subject."
    >
      <section className="mt-16 space-y-5">
        {REVISION_PLAN.map((d) => (
          <div key={d.days} className={card}>
            <p className="text-xs font-black uppercase tracking-wider text-[var(--accent-warm)]">{d.days}</p>
            <h2 className="text-xl font-bold mt-1">{d.focus}</h2>
            <ul className="mt-3 space-y-2">
              {d.tasks.map((t) => (
                <li key={t} className="flex items-start gap-2 text-sm text-[var(--ink-secondary)]">
                  <Check className="w-4 h-4 mt-0.5 shrink-0 text-[var(--accent-primary)]" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </Shell>
  )
}

export function MarkingScheme() {
  return (
    <Shell
      crumbs={[HOME, HUB, { name: 'Step marking', path: '/cbse-board-exam/marking-scheme' }]}
      eyebrow="CBSE board exam · Marking"
      title="How does CBSE step marking work?"
      intro="CBSE board answers are marked step by step against an official marking scheme, so how you write an answer matters as much as the final result. Here is what usually earns marks, where students lose them, and how to practise. For the exact scheme for your paper, use the marking schemes CBSE publishes with its sample papers."
    >
      <FaqList title="Step marking, explained" items={MARKING_POINTS} />
    </Shell>
  )
}
