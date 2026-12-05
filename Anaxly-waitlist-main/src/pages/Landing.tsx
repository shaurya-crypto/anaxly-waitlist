import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import {
  Activity,
  CheckSquare,
  FileText,
  HelpCircle,
  Layers,
  PenTool,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { CtaPair } from '../components/Buttons'
import Counter from '../components/Counter'
import {
  HairlineChalkboard,
  HairlineGlider,
  HairlineSocratic,
  HairlineSyllabus,
} from '../components/HairlineIllustrations'

const POINTS = [
  {
    key: 'chalkboard',
    h: 'Reasons alongside you',
    p: 'A personal tutor that derives every law live on your chalkboard, step by step.',
  },
  {
    key: 'socratic',
    h: 'Socratic, not a lecture',
    p: 'It asks, listens and adapts, so you understand instead of memorising.',
  },
  {
    key: 'syllabus',
    h: 'Your syllabus, covered',
    p: 'Maths and Science for your board, with notes, flashcards and past papers.',
  },
] as const

const ORBIT = [
  { h: 'Chalkboard', p: 'Every step, drawn live.', Icon: PenTool },
  { h: 'Doubts', p: 'Ask anything, anytime.', Icon: HelpCircle },
  { h: 'Notes', p: 'Clean PDFs after class.', Icon: FileText },
  { h: 'Flashcards', p: 'Remember what you learnt.', Icon: Layers },
  { h: 'Past papers', p: 'Practise with marking keys.', Icon: CheckSquare },
  { h: 'Graphs', p: 'See the maths move.', Icon: Activity },
] as const

function spot(e: React.PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

export default function Landing({ onReserve }: { onReserve: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const [countdown, setCountdown] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 })

  useEffect(() => {
    const target = new Date('2026-12-16T00:00:00+05:30').getTime()
    const sync = () => {
      const diff = Math.max(0, target - Date.now())
      setCountdown({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        minutes: Math.floor((diff % 3600000) / 60000),
        seconds: Math.floor((diff % 60000) / 1000),
      })
    }
    sync()
    const id = window.setInterval(sync, 1000)
    return () => window.clearInterval(id)
  }, [])

  const video = useRef<HTMLVideoElement>(null)
  const [videoMuted, setVideoMuted] = useState(true)
  const [videoSoundError, setVideoSoundError] = useState(false)

  const toggleVideoSound = async () => {
    const el = video.current
    if (!el) return

    if (!videoMuted) {
      el.muted = true
      setVideoMuted(true)
      setVideoSoundError(false)
      return
    }

    if (!el.getAttribute('src')) {
      el.src = '/demo.mp4'
      el.load()
    }

    el.muted = false
    el.volume = 1
    try {
      await el.play()
      setVideoMuted(false)
      setVideoSoundError(false)
    } catch {
      el.muted = true
      setVideoMuted(true)
      setVideoSoundError(true)
    }
  }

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
      if (reduce) return

      gsap.to('.hero-inner', {
        scale: 0.86, opacity: 0.2, ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
      })

      gsap.fromTo('.video-frame', { scale: 0.82 }, {
        scale: 1, ease: 'none',
        scrollTrigger: { trigger: '.video-sec', start: 'top 85%', end: 'center center', scrub: true },
      })
      gsap.to('.video-frame', {
        scale: 0.94, ease: 'none',
        scrollTrigger: { trigger: '.video-sec', start: 'center 30%', end: 'bottom top', scrub: true },
      })

      gsap.utils.toArray<HTMLElement>('.point').forEach((el) => {
        gsap.from(el, {
          scale: 0.92, opacity: 0, y: 28, ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 88%', end: 'top 62%', scrub: true },
        })
      })

      gsap.from('.closing-inner', {
        scale: 0.9, opacity: 0, ease: 'none',
        scrollTrigger: { trigger: '.closing', start: 'top 90%', end: 'top 50%', scrub: true },
      })
    }, root)
    return () => ctx.revert()
  }, [])

  return (
    <div ref={root}>
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-countdown-pill hero-in">
            <span className="hero-countdown-label">Batch starts 16 December</span>
            <span className="hero-countdown-digits">
              <Counter value={countdown.days} minDigits={2} fontSize={30} fontWeight={800} suffix="d" />
              <Counter value={countdown.hours} minDigits={2} fontSize={30} fontWeight={800} suffix="h" />
              <Counter value={countdown.minutes} minDigits={2} fontSize={30} fontWeight={800} suffix="m" />
              <Counter value={countdown.seconds} minDigits={2} fontSize={30} fontWeight={800} suffix="s" />
            </span>
          </div>
          <h1 className="hero-title hero-in">
            <span>A personal tutor</span>{' '}
            <em>that thinks with you.</em>
          </h1>
          <p className="lede hero-in">
            Anaxly is a personal AI tutor for CBSE Maths and Science. It teaches one-on-one, live on a
            chalkboard, asking questions instead of lecturing, at a fraction of the cost of a private tutor.
          </p>
          <div className="hero-in"><CtaPair onReserve={onReserve} size="lg" /></div>
          <p className="hero-sub hero-in">Waitlist open — batches filled in order of registration</p>
        </div>

        <svg className="hero-curves" viewBox="0 0 1200 700" preserveAspectRatio="none" aria-hidden="true">
          <path d="M190 420 C 210 550, 380 570, 520 570" />
          <path d="M1010 450 C 1000 570, 840 600, 690 595" />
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

        <div className="stage" aria-hidden="true">
          <div className="orbit">
            {ORBIT.map((c, i) => {
              const Icon = c.Icon
              return (
                <div key={c.h} className="orbit-card" style={{ ['--i' as string]: i }}>
                  <span className="oc-icon"><Icon size={17} strokeWidth={1.6} aria-hidden="true" /></span>
                  <span><b>{c.h}</b><small>{c.p}</small></span>
                </div>
              )
            })}
          </div>
          <div className="stage-board">
            <span>v² = u² + 2as</span>
            <small>derived live, step by step</small>
          </div>
        </div>

        <p className="corner corner-left">Seats open in batches.<br />Early members go first.</p>
        <p className="corner corner-right">Less memorising.<br />More understanding.</p>
      </section>

      <section className="video-sec" aria-label="Anaxly demo">
        <div className="video-frame">
          <video
            ref={video}
            poster="/demo-poster.jpg"
            autoPlay
            muted={videoMuted}
            loop
            playsInline
            disablePictureInPicture
            controlsList="nodownload nofullscreen noremoteplayback"
            preload="none"
            width={1280}
            height={720}
            aria-label="Anaxly explainer for parents"
          />
          <button
            type="button"
            className="video-sound-toggle"
            onClick={toggleVideoSound}
            aria-label={videoMuted ? 'Turn video sound on' : 'Mute video sound'}
            aria-pressed={!videoMuted}
          >
            {videoMuted ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
            <span>{videoMuted ? 'Turn sound on' : 'Mute sound'}</span>
          </button>
          {videoSoundError && (
            <p className="video-sound-message" role="status">
              Sound could not start. Tap the button to try again.
            </p>
          )}
        </div>
      </section>

      <section className="points" aria-label="Core study architecture">
        {POINTS.map((x) => (
          <article className="point point-hl" key={x.h} data-spot onPointerMove={spot}>
            <div className="point-figure">
              {x.key === 'chalkboard' ? (
                <HairlineChalkboard />
              ) : x.key === 'socratic' ? (
                <HairlineSocratic />
              ) : (
                <HairlineSyllabus />
              )}
            </div>
            <h2>{x.h}</h2>
            <p>{x.p}</p>
          </article>
        ))}
      </section>

      <section className="closing">
        <div className="closing-inner closing-split">
          <div className="closing-figure">
            <HairlineGlider />
          </div>
          <div className="closing-copy">
            <h2>Seats are limited. Reserve yours today.</h2>
            <CtaPair onReserve={onReserve} size="lg" />
          </div>
        </div>
      </section>
    </div>
  )
}
