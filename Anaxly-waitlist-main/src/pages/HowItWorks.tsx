import { Link } from 'react-router-dom'
import Breadcrumbs from '../components/Breadcrumbs'

const STEPS = [
  { h: 'It asks, you think', p: 'The tutor speaks two or three sentences, then asks you a question. You answer out loud, and you can interrupt it at any time. Lessons move at the speed you actually understand.' },
  { h: 'Worked live on a chalkboard', p: 'Derivations and solutions are written step by step in Given → Formula → Substitution → Boxed Answer form, with units checked on every result, so you see how each mark is earned.' },
  { h: 'Diagrams, graphs and simulations', p: 'Animated science diagrams, coordinate and function graphs, and interactive 3D simulations appear beside the board when a picture explains it better.' },
  { h: 'It remembers you', p: 'The tutor keeps track of your strengths and weak concepts, so every session builds on the last one instead of starting over.' },
  { h: 'Check your notebook', p: 'Show your written working to the camera and get a step-by-step check of where it went wrong.' },
  { h: 'Notes you keep', p: 'Everything on the chalkboard is saved page by page as Master Notes you can revisit or export as a clean PDF.' },
]

const h2 = 'font-sans text-3xl sm:text-4xl font-extrabold text-[var(--ink-primary)] tracking-tight'
const card = 'lift-card rounded-3xl border border-[var(--border-subtle)] bg-white p-6 sm:p-7 shadow-xs'

export default function HowItWorks() {
  return (
    <div className="pricing-port text-[var(--ink-primary)] antialiased font-sans">
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-10 pt-28 sm:pt-32 pb-24">
        <Breadcrumbs items={[{ name: 'Home', path: '/' }, { name: 'How it works', path: '/how-it-works' }]} />
        <section className="text-center max-w-3xl mx-auto space-y-4">
          <p className="eyebrow">How Anaxly works</p>
          <h1 className="font-sans text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12]">How does an AI tutor teach CBSE Maths, Science and Commerce?</h1>
          <p className="text-base sm:text-lg font-medium text-[var(--ink-secondary)] leading-relaxed">
            Anaxly is a personal AI tutor for CBSE Maths, Science and Commerce. Instead of playing a recorded lecture, it holds a live
            one-on-one voice lesson: it explains a little, asks you a question, and works through each problem with you on an
            interactive chalkboard. You do the thinking; the tutor guides it.
          </p>
        </section>
        <section className="mt-16">
          <h2 className={`${h2} text-center mb-8`}>What happens in a lesson?</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {STEPS.map((s) => (
              <div key={s.h} className={card}>
                <h3 className="text-lg font-bold">{s.h}</h3>
                <p className="text-sm text-[var(--ink-secondary)] mt-1.5 leading-relaxed">{s.p}</p>
              </div>
            ))}
          </div>
        </section>
        <section className="mt-20 text-center max-w-2xl mx-auto space-y-4">
          <h2 className={h2}>Where do I start?</h2>
          <p className="text-[var(--ink-secondary)]">
            Preparing for boards? See the <Link className="plain-link" to="/crash-course">60-day CBSE crash course</Link> or the{' '}
            <Link className="plain-link" to="/cbse-board-exam/revision-plan">15-day revision plan</Link>. For regular study, compare{' '}
            <Link className="plain-link" to="/pricing">monthly plans</Link>.
          </p>
        </section>
      </div>
    </div>
  )
}
