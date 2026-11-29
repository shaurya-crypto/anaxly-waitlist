import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Check, Star } from 'lucide-react'
import { storedReferral } from '../lib/referral'
import { CRASH_COURSES } from '../lib/plans'
import Breadcrumbs from '../components/Breadcrumbs'
import FaqList from '../components/FaqList'
import { CLASS_BLURB, crashCourseFaqs } from '../seo/content'

// Content from the Anaxly Crash Course brochure. CBSE (NCERT) only.
const PHASES = [
  { days: 'Days 1 – 45', title: 'Course teaching', text: 'The full syllabus is completed through live 1-on-1 classes, with practice questions, past year questions and a weekly mock test.' },
  { days: 'Days 46 – 60', title: 'Revision', text: '15 days of focused revision using summaries, flashcards, past year questions, daily Exam Blitz and full board-pattern mock tests.' },
]

const FEATURES = [
  { h: 'Live 1-on-1 Socratic classes', p: 'The tutor speaks 2–3 sentences, then asks you a question. Speak and interrupt the tutor at any time.' },
  { h: 'Interactive chalkboard', p: 'Derivations and steps written live, in Given → Formula → Substitution → Boxed Answer format, with units checked on every result.' },
  { h: 'Master Notes', p: 'Everything on the chalkboard is saved page by page. Revisit any lesson and export a clean PDF without a watermark.' },
  { h: 'Visual tools', p: 'Interactive 3D simulations, animated science diagrams and coordinate or function graphs beside the board.' },
  { h: 'Student memory', p: 'The tutor remembers your strengths and weak concepts, and every session builds on the previous one.' },
  { h: '60-second revision summaries', p: 'Short last-minute summaries of any chapter, without limit.' },
  { h: 'Smart memory flashcards', p: 'Formula and key-point flashcards that bring back topics you are about to forget.' },
  { h: 'Past year question solver', p: 'Past CBSE board questions solved step by step, with marking keys showing where marks are awarded.' },
  { h: 'Timed board mock exams', p: 'Board-pattern exams under a timer, with handwriting grading and a review of where marks were lost.' },
  { h: '10-minute morning Exam Blitz', p: 'A daily sprint of high-yield questions.' },
  { h: 'Notebook camera error check', p: 'Show your notebook to the camera and get a step-by-step check of your working.' },
  { h: 'Parent updates', p: 'Daily updates on the parent dashboard, plus a weekly WhatsApp progress card with attendance, concept mastery and test scores.' },
]

const JOURNEY = [
  ['Diagnose', 'A free session where the tutor finds weak chapters and concepts through conversation.'],
  ['Rebuild', 'Live 1-on-1 classes rebuild weak topics from everyday intuition to full derivation.'],
  ['Practice', 'Exam-style problems, past year questions and the notebook camera error check.'],
  ['Revise fast', 'Daily summaries, flashcards and Exam Blitz.'],
  ['Simulate', 'Timed board-pattern mock exams followed by a review of lost marks.'],
  ['Finish strong', 'A final-week plan, a Master Notes review and a parent progress check.'],
]

const ROUTINE = [
  ['Morning · 10 min', 'Exam Blitz sprint'],
  ['Main session', 'Live 1-on-1 class on the day’s topic'],
  ['Evening', 'Practice questions, then flashcards'],
  ['Weekly', 'One timed mock test, answer checking and the parent WhatsApp progress card'],
]

const TESTS = [
  ['Weekly mock test', 'Once every week', 'The chapters taught that week. Timed, in board pattern.'],
  ['Monthly mock test', 'Once every month', 'A larger board-pattern paper on the syllabus covered so far.'],
  ['Final mock tests', 'During the 15-day revision', 'Full-syllabus board-pattern papers under exam timing.'],
]

const CHECKING = [
  'You write answers by hand, as in the real board exam.',
  'Answers are graded step by step against the CBSE marking key with handwriting grading.',
  'After each test you see your score, where marks were lost and why, and which concepts need more work.',
  'The tutor uses the results to plan your next classes and revision around weak topics.',
  'Scores and weak areas go to parents on the dashboard daily and in the weekly WhatsApp card.',
]

const h2 = 'font-sans text-3xl sm:text-4xl font-extrabold text-[var(--ink-primary)] tracking-tight'
const card = 'rounded-3xl border border-[var(--border-subtle)] bg-white p-6 sm:p-7 shadow-xs'

/** Hub at /crash-course, or a single-class page at /crash-course/class-N when `forClass` is set. */
export default function CrashCourse({ forClass }: { forClass?: number }) {
  const navigate = useNavigate()
  const [cls, setCls] = useState<number>(forClass ?? 10)
  const chosen = CRASH_COURSES.find((c) => c.cls === cls)!

  const enrol = (id: string) => {
    const params = new URLSearchParams({ plan: id })
    const ref = storedReferral()
    if (ref) params.set('ref', ref)
    navigate(`/join?${params.toString()}`)
  }

  return (
    <div className="pricing-port text-[var(--ink-primary)] antialiased font-sans">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 pt-28 sm:pt-32 pb-24">
        {/* Hero */}
        {forClass && (
          <Breadcrumbs items={[{ name: 'Home', path: '/' }, { name: 'Crash Course', path: '/crash-course' }, { name: `Class ${forClass}`, path: `/crash-course/class-${forClass}` }]} />
        )}
        <section className="text-center max-w-3xl mx-auto space-y-4">
          <p className="eyebrow">Anaxly Crash Course · CBSE · {forClass ? `Class ${forClass}` : 'Classes 9–12'}</p>
          <h1 className="font-sans text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.12]">
            {forClass && <>CBSE Class {forClass} Crash Course: </>}The whole syllabus in <span className="text-[var(--accent-warm)]">45 days</span>.
            Then <span className="text-[var(--accent-warm)]">15 days</span> of revision.
          </h1>
          <p className="text-base sm:text-lg font-medium text-[var(--ink-secondary)] leading-relaxed">
            The Anaxly CBSE Crash Course is a 60-day, exam-focused programme for Classes 9–12, taught through
            live 1-on-1 Socratic AI tutoring on an interactive chalkboard. One course per class, one fee, every
            feature included.
          </p>
          {forClass && <p className="text-base font-medium text-[var(--ink-secondary)] leading-relaxed">{CLASS_BLURB[forClass]}</p>}
          <p className="text-sm font-semibold">
            {CRASH_COURSES.filter((c) => c.cls !== forClass).map((c, i) => (
              <span key={c.id}>{i > 0 && ' · '}<Link className="plain-link" to={`/crash-course/class-${c.cls}`}>Class {c.cls} crash course</Link></span>
            ))}
            {forClass && <> · <Link className="plain-link" to="/crash-course">All classes</Link></>}
          </p>
        </section>

        {/* Class picker + pricing */}
        <section className="mt-12" aria-label="Crash course fees">
          <div className="flex justify-center">
            <div className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-white p-1.5 shadow-xs" role="group" aria-label="Choose your class">
              {CRASH_COURSES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={cls === c.cls}
                  onClick={() => setCls(c.cls)}
                  className={`rounded-full px-4 sm:px-5 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    cls === c.cls ? 'bg-[var(--accent-primary)] text-white shadow-xs' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  Class {c.cls}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
            {CRASH_COURSES.map((c) => {
              const on = c.cls === cls
              return (
                <div
                  key={c.id}
                  onClick={() => setCls(c.cls)}
                  className={`relative flex flex-col rounded-3xl p-7 bg-white transition-all duration-300 cursor-pointer ${
                    on
                      ? 'border-2 border-[var(--accent-primary)] shadow-xl ring-4 ring-[var(--accent-primary-border)]'
                      : 'border border-[var(--border-subtle)] shadow-xs hover:border-[var(--border-strong)]'
                  }`}
                >
                  {on && (
                    <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-black uppercase tracking-wider bg-[var(--accent-primary)] text-white">
                      <Star className="w-3 h-3 fill-current" /> Your class
                    </span>
                  )}
                  <h3 className="text-2xl font-bold tracking-tight">Class {c.cls}</h3>
                  <p className="text-sm text-[var(--ink-secondary)] mt-1">Anaxly Crash Course · CBSE</p>
                  <div className="pt-4 flex items-baseline gap-1.5">
                    <span className="text-4xl font-black tracking-tight">₹{c.price.toLocaleString('en-IN')}</span>
                    <span className="text-xs text-[var(--ink-muted)] font-semibold">one-time</span>
                  </div>
                  <ul className="flex-1 py-5 space-y-2.5 text-sm text-[var(--ink-secondary)]">
                    {['60 days: 45 teaching + 15 revision', 'Live 1-on-1 voice classes', 'Weekly, monthly & final mock tests', 'Every feature unlocked on enrolment', 'Daily parent dashboard + weekly WhatsApp'].map((f) => (
                      <li key={f} className="flex items-start gap-2"><Check className="w-4 h-4 mt-0.5 shrink-0 text-[var(--accent-primary)]" />{f}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); enrol(c.id) }}
                    className={`btn ${on ? 'btn-primary' : 'btn-ghost'} md w-full justify-center`}
                  >
                    <span>Buy Class {c.cls} course</span>
                  </button>
                </div>
              )
            })}
          </div>

          <div className="mt-8 text-center">
            <button type="button" className="btn btn-primary lg" onClick={() => enrol(chosen.id)}>
              <span>Enrol in Class {chosen.cls} — ₹{chosen.price.toLocaleString('en-IN')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <p className="mt-3 text-xs text-[var(--ink-muted)]">Secure payment via Razorpay (UPI, cards, net banking). All features stay active for the full 60 days.</p>
          </div>
        </section>

        {/* Structure */}
        <section className="mt-24">
          <h2 className={`${h2} text-center mb-8`}>How does the 60-day crash course work?</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {PHASES.map((p) => (
              <div key={p.title} className={card}>
                <p className="text-xs font-black uppercase tracking-wider text-[var(--accent-warm)]">{p.days}</p>
                <h3 className="text-xl font-bold mt-1">{p.title}</h3>
                <p className="text-sm text-[var(--ink-secondary)] mt-2 leading-relaxed">{p.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section className="mt-24">
          <h2 className={`${h2} text-center mb-8`}>Everything included in every course</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f) => (
              <div key={f.h} className={card}>
                <h3 className="text-base font-bold">{f.h}</h3>
                <p className="text-sm text-[var(--ink-secondary)] mt-1.5 leading-relaxed">{f.p}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Journey + routine */}
        <section className="mt-24 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className={card}>
            <h2 className="text-2xl font-extrabold tracking-tight mb-4">Your journey</h2>
            <ol className="space-y-3">
              {JOURNEY.map(([h, p], i) => (
                <li key={h} className="flex gap-3 text-sm">
                  <span className="shrink-0 w-7 h-7 rounded-full bg-[var(--accent-warm-soft)] text-[var(--accent-warm-hover)] font-black grid place-items-center">{i + 1}</span>
                  <span><b className="text-[var(--ink-primary)]">{h}:</b> <span className="text-[var(--ink-secondary)]">{p}</span></span>
                </li>
              ))}
            </ol>
          </div>
          <div className={card}>
            <h2 className="text-2xl font-extrabold tracking-tight mb-4">Daily and weekly routine</h2>
            <ul className="space-y-3">
              {ROUTINE.map(([h, p]) => (
                <li key={h} className="text-sm border-b border-[var(--border-subtle)] pb-3 last:border-0">
                  <b className="block text-[var(--ink-primary)]">{h}</b>
                  <span className="text-[var(--ink-secondary)]">{p}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Tests */}
        <section className="mt-24">
          <h2 className={`${h2} text-center mb-3`}>How are mock tests checked?</h2>
          <p className="text-center text-sm sm:text-base text-[var(--ink-secondary)] mb-8">Tested regularly, so weak areas are found early and fixed.</p>
          <div className="overflow-x-auto rounded-3xl border border-[var(--border-subtle)] bg-white shadow-xs">
            <table className="w-full text-left border-collapse min-w-[560px]">
              <thead>
                <tr className="border-b-2 border-[var(--border-strong)] bg-[var(--canvas-soft)]">
                  <th className="py-4 px-6 text-sm font-bold">Test</th>
                  <th className="py-4 px-6 text-sm font-bold">When</th>
                  <th className="py-4 px-6 text-sm font-bold">What it covers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {TESTS.map(([t, w, c]) => (
                  <tr key={t}>
                    <td className="py-4 px-6 text-sm font-semibold">{t}</td>
                    <td className="py-4 px-6 text-sm text-[var(--ink-secondary)]">{w}</td>
                    <td className="py-4 px-6 text-sm text-[var(--ink-secondary)]">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={`${card} mt-6`}>
            <h3 className="text-lg font-bold mb-3">How answers are checked</h3>
            <ul className="space-y-2">
              {CHECKING.map((x) => (
                <li key={x} className="flex items-start gap-2 text-sm text-[var(--ink-secondary)]"><Check className="w-4 h-4 mt-0.5 shrink-0 text-[var(--accent-primary)]" />{x}</li>
              ))}
            </ul>
          </div>
        </section>

        <FaqList title={forClass ? `Class ${forClass} crash course: common questions` : 'Crash course: common questions'} items={crashCourseFaqs(forClass)} />

        {/* How to enrol */}
        <section className="mt-24 text-center max-w-3xl mx-auto">
          <h2 className={`${h2} mb-6`}>How do I enrol?</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-left">
            {['Choose your class (9, 10, 11 or 12). The fee shown matches the class.', 'Verify your email and pay the course fee securely.', 'All crash course features unlock and you start the course.'].map((s, i) => (
              <li key={s} className={card}>
                <span className="text-xs font-black uppercase tracking-wider text-[var(--accent-warm)]">Step {i + 1}</span>
                <p className="text-sm text-[var(--ink-secondary)] mt-1.5">{s}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-sm text-[var(--ink-secondary)]">
            Crash course students get special benefits on their next full-year Anaxly plan. Questions? Email{' '}
            <a className="plain-link" href="mailto:support@anaxly.in">support@anaxly.in</a>.
          </p>
          <div className="mt-6">
            <button type="button" className="btn btn-primary lg" onClick={() => enrol(chosen.id)}>
              <span>Enrol in Class {chosen.cls} — ₹{chosen.price.toLocaleString('en-IN')}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
