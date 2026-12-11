import { Link } from 'react-router-dom'
import Breadcrumbs from '../components/Breadcrumbs'
import { BRAND_MISSPELLINGS, CO_FOUNDER, FOUNDER, SOCIAL_PROFILES } from '../seo/content'

const h2 = 'font-sans text-3xl sm:text-4xl font-extrabold text-[var(--ink-primary)] tracking-tight'
const card = 'lift-card rounded-3xl border border-[var(--border-subtle)] bg-white p-6 sm:p-8 shadow-xs'

const NEEDS = [
  { h: 'Cover the syllabus', p: 'Someone who helps you finish the whole syllabus on time, at your pace.' },
  { h: 'Exam material', p: 'Notes, past-year questions and practice that match the board exam.' },
  { h: 'Tools that lift marks', p: 'Revision, mock tests and answer checking that show where marks are lost.' },
  { h: 'Time for everything else', p: 'Study that fits around school, hobbies and the rest of life.' },
]

export default function About() {
  return (
    <div className="pricing-port text-[var(--ink-primary)] antialiased font-sans">
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 lg:px-10 pt-28 sm:pt-32 pb-24">
        <Breadcrumbs items={[{ name: 'Home', path: '/' }, { name: 'About', path: '/about' }]} />
        <section className="text-center max-w-3xl mx-auto space-y-4">
          <p className="eyebrow">About Anaxly</p>
          <h1 className="font-sans text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12]">Built by students, for students</h1>
          <p className="text-base sm:text-lg font-medium text-[var(--ink-secondary)] leading-relaxed">
            Anaxly is a personal AI tutor for CBSE Maths, Science and Commerce (Accountancy, Business Studies and Economics for Classes 11–12), led by {FOUNDER.name} ({FOUNDER.jobTitle}) and{' '}
            {CO_FOUNDER.name} ({CO_FOUNDER.jobTitle}) to replace one-sided video lectures with live 1-on-1 Socratic teaching.
          </p>
          <p className="text-sm text-[var(--ink-secondary)]">
            Anaxly (pronounced “an-AX-lee”) is sometimes spelled {BRAND_MISSPELLINGS.slice(0, 5).join(', ')}. Our only official site is anaxly.in.
          </p>
        </section>

        <section className="mt-16 space-y-6">
          <div className={card} id="founder">
            <p className="text-xs font-black uppercase tracking-wider text-[var(--accent-warm)]">{FOUNDER.jobTitle}</p>
            <h2 className="text-2xl font-bold mt-1">{FOUNDER.name}</h2>
            <blockquote className="mt-3 text-base italic text-[var(--ink-primary)] border-l-2 border-[var(--accent-primary)] pl-4">
              &ldquo;{FOUNDER.quote}&rdquo;
            </blockquote>
            <div className="mt-4 space-y-3 text-[var(--ink-secondary)] leading-relaxed">
              {FOUNDER.story.map((para) => (
                <p key={para.slice(0, 24)}>{para}</p>
              ))}
            </div>
          </div>

          <div className={card} id="cofounder">
            <p className="text-xs font-black uppercase tracking-wider text-[var(--accent-warm)]">{CO_FOUNDER.jobTitle}</p>
            <h2 className="text-2xl font-bold mt-1">{CO_FOUNDER.name}</h2>
            <p className="mt-2 text-sm font-semibold">
              {CO_FOUNDER.profiles.map((p, i) => (
                <span key={p.url}>
                  {i > 0 && ' · '}
                  <a className="plain-link" href={p.url} target="_blank" rel="noopener noreferrer me">{p.label}</a>
                </span>
              ))}
            </p>
            <div className="mt-4 space-y-3 text-[var(--ink-secondary)] leading-relaxed">
              {CO_FOUNDER.story.map((para) => (
                <p key={para.slice(0, 24)}>{para}</p>
              ))}
            </div>
          </div>
        </section>

        <section className="mt-20">
          <h2 className={`${h2} text-center mb-3`}>What did 175 students ask for?</h2>
          <p className="text-center text-[var(--ink-secondary)] max-w-2xl mx-auto mb-8">
            Before building Anaxly, {CO_FOUNDER.givenName} surveyed around 175 students. Their problems were different, but they pointed
            to one solution:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {NEEDS.map((n) => (
              <div key={n.h} className={card}>
                <h3 className="text-lg font-bold">{n.h}</h3>
                <p className="text-sm text-[var(--ink-secondary)] mt-1.5">{n.p}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-20 text-center max-w-2xl mx-auto space-y-3">
          <h2 className={h2}>See it for yourself</h2>
          <p className="text-[var(--ink-secondary)]">
            Read <Link className="plain-link" to="/how-it-works">how a lesson works</Link>, look at the{' '}
            <Link className="plain-link" to="/crash-course">60-day CBSE crash course</Link>, or write to{' '}
            <a className="plain-link" href="mailto:support@anaxly.in">support@anaxly.in</a>.
          </p>
          <p className="text-[var(--ink-secondary)]">
            Follow Anaxly on{' '}
            {SOCIAL_PROFILES.map((p, i) => (
              <span key={p.label}>
                {i > 0 && (i === SOCIAL_PROFILES.length - 1 ? ' and ' : ', ')}
                <a className="plain-link" href={p.url} target="_blank" rel="me noopener noreferrer">{p.label}</a>
              </span>
            ))}
            .
          </p>
        </section>
      </div>
    </div>
  )
}
