import { useEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { Link } from 'react-router-dom'
import { CtaPair } from '../components/Buttons'

const POINTS = [
  { h: 'Reasons alongside you', p: 'A personal tutor that derives every law live on your chalkboard, step by step.' },
  { h: 'Socratic, not a lecture', p: 'It asks, listens and adapts, so you understand instead of memorising.' },
  { h: 'Your syllabus, covered', p: 'Maths and Science for your board, with notes, flashcards and past papers.' },
]

const ORBIT = [
  { h: 'Chalkboard', p: 'Every step, drawn live.', icon: '✎', tint: '#E3ECF6' },
  { h: 'Doubts', p: 'Ask anything, anytime.', icon: '?', tint: '#EDE7F8' },
  { h: 'Notes', p: 'Clean PDFs after class.', icon: '≡', tint: '#FBE9DC' },
  { h: 'Flashcards', p: 'Remember what you learnt.', icon: '◫', tint: '#E4F3EA' },
  { h: 'Past papers', p: 'Practise with marking keys.', icon: '✓', tint: '#F6F0D9' },
  { h: 'Graphs', p: 'See the maths move.', icon: '∿', tint: '#E3ECF6' },
]

// Cursor-tracked glow on the feature cards' borders.
function spot(e: React.PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

export default function Landing({ onReserve }: { onReserve: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)

  // The 5.6 MB demo competes with page resources on mobile: attach it only when it nears the viewport.
  useEffect(() => {
    const el = video.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        io.disconnect()
        el.src = '/demo.mp4'
        el.play().catch(() => { /* autoplay blocked: poster stays */ })
      },
      { rootMargin: '200px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const ctx = gsap.context(() => {
      // No load-time intro animation: the hero paints in its final state (LCP and Speed Index).
      if (reduce) return

      // Hero zooms out and fades as you scroll away from it.
      gsap.to('.hero-inner', {
        scale: 0.86, opacity: 0.2, ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
      })

      // Video frame zooms in as it enters, settles, then eases back out.
      gsap.fromTo('.video-frame', { scale: 0.82 }, {
        scale: 1, ease: 'none',
        scrollTrigger: { trigger: '.video-sec', start: 'top 85%', end: 'center center', scrub: true },
      })
      gsap.to('.video-frame', {
        scale: 0.94, ease: 'none',
        scrollTrigger: { trigger: '.video-sec', start: 'center 30%', end: 'bottom top', scrub: true },
      })

      // Each point zooms in from slightly small.
      gsap.utils.toArray<HTMLElement>('.point').forEach((el) => {
        gsap.from(el, {
          scale: 0.88, opacity: 0, y: 40, ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 88%', end: 'top 58%', scrub: true },
        })
      })

      // Closing block zooms in.
      gsap.from('.closing-inner', {
        scale: 0.85, opacity: 0, ease: 'none',
        scrollTrigger: { trigger: '.closing', start: 'top 90%', end: 'top 45%', scrub: true },
      })
    }, root)
    return () => ctx.revert()
  }, [])

  return (
    <div ref={root}>
      <section className="hero">
        <div className="hero-inner">
          <Link to="/crash-course" className="hero-pill hero-pill-link hero-in">
            <span className="pill-tag">New</span>
            CBSE Crash Course · full syllabus in 45 days
            <span aria-hidden="true">→</span>
          </Link>
          <h1 className="hero-title hero-in">
            <span>A personal tutor</span>{' '}
            <em>that thinks with you.</em>
          </h1>
          <p className="lede hero-in">
            Anaxly is a personal AI tutor for CBSE Maths and Science. It teaches one-on-one, live on a
            chalkboard, asking questions instead of lecturing, at a fraction of the cost of a private tutor.
          </p>
          <div className="hero-in"><CtaPair onReserve={onReserve} size="lg" /></div>
          <p className="hero-sub hero-in"><span className="live-dot" aria-hidden="true" />Waitlist now open · seats go in batches</p>
        </div>

        {/* Thin curves joining the side cards to the orbit */}
        <svg className="hero-curves" viewBox="0 0 1200 700" preserveAspectRatio="none" aria-hidden="true">
          <path d="M190 330 C 200 520, 380 560, 520 560" />
          <path d="M1010 420 C 1000 560, 840 600, 690 590" />
        </svg>

        <aside className="float-card fc-left hero-in" aria-hidden="true">
          <span className="fc-icon wave"><i /><i /><i /><i /><i /></span>
          <strong>It asks.<br />You think.</strong>
          <span>Socratic voice lessons, one-on-one.</span>
        </aside>

        <aside className="float-card fc-right hero-in" aria-hidden="true">
          <span className="fc-subjects"><b>∑</b><b>⚛</b><b>⚗</b><b>+</b></span>
          <strong>Your syllabus,<br />covered.</strong>
          <span>Maths and Science for your board.</span>
        </aside>

        <div className="badge-ring" aria-hidden="true">
          <svg viewBox="0 0 100 100">
            <defs><path id="ring" d="M50 50 m-38 0 a38 38 0 1 1 76 0 a38 38 0 1 1 -76 0" /></defs>
            <text><textPath href="#ring">reserve early • launch pricing • </textPath></text>
          </svg>
          <span>✦</span>
        </div>

        <div className="stage" aria-hidden="true">
          <div className="orbit">
            {ORBIT.map((c, i) => (
              <div key={c.h} className="orbit-card" style={{ ['--i' as string]: i }}>
                <span className="oc-icon" style={{ background: c.tint }}>{c.icon}</span>
                <span><b>{c.h}</b><small>{c.p}</small></span>
              </div>
            ))}
          </div>
          <div className="stage-board">
            <span>v² = u² + 2as</span>
            <small>derived live, step by step</small>
          </div>
        </div>

        <p className="corner corner-left">Seats open in batches.<br />Early members go first.</p>
        <p className="corner corner-right"><span>✦</span>Less memorising.<br />More understanding.</p>
      </section>

      <section className="crash-promo" aria-label="Anaxly Crash Course">
        <div className="crash-promo-inner" data-spot onPointerMove={spot}>
          <p className="eyebrow">New · Anaxly Crash Course · Classes 9–12</p>
          <h2>Boards close? Finish the syllabus in 45 days.</h2>
          <p>
            A 60-day CBSE programme: live 1-on-1 classes on an AI chalkboard, then 15 days of focused revision with
            weekly and full board-pattern mock tests.
          </p>
          <ul className="crash-stats">
            <li><b>45</b><span>days of live classes</span></li>
            <li><b>15</b><span>days of revision</span></li>
            <li><b>1-on-1</b><span>Socratic teaching</span></li>
            <li><b>₹4,499</b><span>from, one fee per class</span></li>
          </ul>
          <div className="crash-classes" aria-label="Crash course by class">
            {[9, 10, 11, 12].map((n) => (
              <Link key={n} to={`/crash-course/class-${n}`} className="crash-class">Class {n}</Link>
            ))}
          </div>
          <Link to="/crash-course" className="btn btn-primary lg"><span>Explore the Crash Course</span></Link>
        </div>
      </section>

      <section className="video-sec" aria-label="Anaxly demo">
        <div className="video-frame">
          <video
            ref={video}
            poster="/demo-poster.jpg"
            autoPlay
            muted
            loop
            playsInline
            disablePictureInPicture
            controlsList="nodownload nofullscreen noremoteplayback"
            preload="none"
            width={1280}
            height={720}
            aria-label="Anaxly explainer for parents"
          />
        </div>
      </section>

      <section className="points">
        {POINTS.map((x) => (
          <article className="point" key={x.h} data-spot onPointerMove={spot}>
            <h2>{x.h}</h2>
            <p>{x.p}</p>
          </article>
        ))}
      </section>

      <section className="closing">
        <div className="closing-inner">
          <h2>Seats are limited. Reserve yours today.</h2>
          <CtaPair onReserve={onReserve} size="lg" />
        </div>
      </section>
    </div>
  )
}
