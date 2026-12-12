import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { Link } from 'react-router-dom'
import {
  Activity,
  Check,
  CheckSquare,
  FileText,
  HelpCircle,
  Layers,
  PenTool,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { CtaPair } from '../components/Buttons'
import Counter from '../components/Counter'
import { BlurFade, BorderBeam, GradientText, Marquee, NumberTicker, ShinyText, StaggerText, TiltCard } from '../components/magic/Magic'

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
    h: 'Built for board marks',
    p: 'Step-by-step derivations, NCERT practice, and past-year marking schemes — everything scored in the exam.',
  },
] as const

const HEADLINES = [
  ['Understand every chapter.', 'Score higher in your boards.'],
  ['Stuck on a doubt at 11 pm?', 'Ask your tutor, right now.'],
  ['Stop memorising formulas.', 'Learn why they are true.'],
  ['A personal tutor for you.', 'At half the usual cost.'],
  ['Maths, Science, Commerce.', 'Taught live, one-on-one.'],
] as const

const TOPICS_A = ['Quadratic Equations', 'Laws of Motion', 'Chemical Reactions', 'Trigonometry', 'Electricity', 'Accountancy Basics', 'Light & Reflection', 'Probability'] as const
const TOPICS_B = ['Integration', 'Photosynthesis', 'Partnership Accounts', 'Carbon Compounds', 'Matrices', 'Gravitation', 'Demand & Supply', 'Heredity'] as const

const STATS = [
  { v: 4, suffix: '', label: 'classes covered, 9 to 12' },
  { v: 60, suffix: ' days', label: 'to finish the full syllabus' },
  { v: 50, suffix: '%', label: 'less than a private tutor' },
  { v: 24, suffix: '×7', label: 'doubt solving, any hour' },
] as const

const PAINS = [
  { h: 'You read the chapter, but it does not click.', p: 'Textbooks state the law. Nobody shows you why it is true, so it does not stick.' },
  { h: 'Too shy to ask in a class of 40.', p: 'Doubts pile up quietly until the exam, when it is too late.' },
  { h: 'A good private tutor costs a fortune.', p: 'And even they cannot be there at 11 pm, the night before a test.' },
] as const

const STEPS = [
  { n: '01', h: 'Pick a chapter', p: 'Choose your class, subject and topic. Anaxly follows the CBSE syllabus exactly.' },
  { n: '02', h: 'Learn it live, out loud', p: 'Your tutor talks with you, draws each step on a chalkboard and stops to check you understood.' },
  { n: '03', h: 'Practise and remember', p: 'Get notes, flashcards and past-year questions with marking keys for that same chapter.' },
] as const

const OUTCOMES = [
  'Understand the "why" behind every formula, not just the formula',
  'Write derivations and answers the way board examiners give marks',
  'Clear every doubt the moment it comes up, any time of day',
  'Clean notes and flashcards after each class, ready for revision',
  'Practise with real past-year papers and marking schemes',
  'All for about half the cost of a private home tutor',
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

  const [headline, setHeadline] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setInterval(() => setHeadline((h) => (h + 1) % HEADLINES.length), 3500)
    return () => window.clearInterval(id)
  }, [])

  const video = useRef<HTMLVideoElement>(null)
  const [videoMuted, setVideoMuted] = useState(true)
  const [videoSoundError, setVideoSoundError] = useState(false)
  const [videoStarted, setVideoStarted] = useState(false)

  useEffect(() => {
    const el = video.current
    if (!el) return
    el.muted = true
    let visible = false
    const sync = () => { if (visible && !document.hidden) el.play().catch(() => {}); else el.pause() }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.5
      sync()
    }, { threshold: [0, 0.5] })
    observer.observe(el)
    document.addEventListener('visibilitychange', sync)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', sync); el.pause() }
  }, [])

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
      setVideoStarted(true)
      setVideoMuted(false)
      setVideoSoundError(false)
    } catch {
      el.muted = true
      setVideoMuted(true)
      setVideoSoundError(true)
    }
  }

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      || window.matchMedia('(max-width: 640px)').matches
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
            <span key={headline} className="headline-swap">
              <span>{HEADLINES[headline][0]}</span>{' '}
              <em><GradientText>{HEADLINES[headline][1]}</GradientText></em>
            </span>
          </h1>
          <p className="free-first-day hero-in"><strong>16 December · First day FREE</strong><span>Free for everyone. Come experience an interactive class.</span></p>
          <p className="lede hero-in">
            Anaxly is your own AI tutor that teaches you live through 1-on-1 interactive classes. It explains each step on a
            chalkboard, asks you questions until it clicks, and prepares you for exactly what CBSE marks.
          </p>
          <ul className="hero-facts hero-in" aria-label="Quick facts">
            <li>CBSE 9–10: Maths &amp; Science</li>
            <li>CBSE 11–12: Science &amp; Commerce</li>
            <li>Half the cost of a tutor</li>
          </ul>
          <div className="hero-in"><CtaPair onReserve={onReserve} size="lg" /></div>
          <p className="hero-sub hero-in">Waitlist open — batches filled in order of registration</p>
        </div>


        <aside className="float-card fc-left hero-in" aria-hidden="true">
          <span className="fc-icon wave"><i /><i /><i /><i /><i /></span>
          <strong>It asks.<br />You think.</strong>
          <span>1 on 1 live classes, on voice.</span>
        </aside>

        <aside className="float-card fc-right hero-in" aria-hidden="true">
          <span className="fc-subjects"><b>∑</b><b>⚛</b><b>⚗</b><b>₹</b></span>
          <strong>Your syllabus,<br />covered.</strong>
          <span>Maths, Science and Commerce for your board.</span>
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

      </section>

      <section className="lp-stats" aria-label="Anaxly in numbers">
        {STATS.map((x) => (
          <div key={x.label} className="lp-stat">
            <strong><NumberTicker value={x.v} suffix={x.suffix} /></strong>
            <span>{x.label}</span>
          </div>
        ))}
      </section>

      <section className="lp-topics" aria-label="Topics Anaxly teaches">
        <Marquee duration={45}>{TOPICS_A.map((t) => <span key={t} className="lp-chip">{t}</span>)}</Marquee>
        <Marquee duration={50} reverse>{TOPICS_B.map((t) => <span key={t} className="lp-chip">{t}</span>)}</Marquee>
      </section>

      <section className="lp-sec" aria-labelledby="pain-h">
        <div className="lp-head">
          <p className="eyebrow"><ShinyText>Why students come to Anaxly</ShinyText></p>
          <h2 id="pain-h"><StaggerText text="Sound familiar?" /></h2>
        </div>
        <div className="lp-grid">
          {PAINS.map((x, i) => (
            <BlurFade key={x.h} delay={i * 0.1}>
              <TiltCard className="lp-card">
                <h3>{x.h}</h3>
                <p>{x.p}</p>
              </TiltCard>
            </BlurFade>
          ))}
        </div>
        <p className="lp-bridge">Anaxly fixes all three: a patient tutor, just for you, whenever you need it.</p>
      </section>

      <section className="video-sec" aria-label="Anaxly demo">
        <div className="video-frame">
          <video
            ref={video}
            src="/demo.mp4"
            poster="/demo-poster.jpg"
            muted={videoMuted}
            onPlaying={() => setVideoStarted(true)}
            loop
            playsInline
            disablePictureInPicture
            controlsList="nodownload nofullscreen noremoteplayback"
            preload="metadata"
            width={1280}
            height={720}
            aria-label="Anaxly explainer for parents"
          />
          <button
            type="button"
            className="video-sound-toggle"
            onClick={toggleVideoSound}
            aria-label={!videoStarted ? 'Play video with sound' : videoMuted ? 'Turn video sound on' : 'Mute video sound'}
            aria-pressed={!videoMuted}
          >
            {!videoStarted ? <Play size={17} aria-hidden="true" /> : videoMuted ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
            <span>{!videoStarted ? 'Play video' : videoMuted ? 'Turn sound on' : 'Mute sound'}</span>
          </button>
          {videoSoundError && (
            <p className="video-sound-message" role="status">
              Sound could not start. Tap the button to try again.
            </p>
          )}
        </div>
      </section>

      <section className="points" aria-label="Core study architecture">
        {POINTS.map((x, i) => (
          <article className="point point-hl" key={x.h} data-spot onPointerMove={spot}>
            <div className="point-heading"><span className="point-number">0{i + 1}</span><span>{['Understand the why', 'Ask. Think. Understand.', 'Turn learning into marks'][i]}</span></div>
            <div className="point-symbol" aria-hidden="true">{x.key === 'chalkboard' ? <PenTool size={30} /> : x.key === 'socratic' ? <HelpCircle size={30} /> : <CheckSquare size={30} />}</div>
            <h2>{x.h}</h2>
            <p>{x.p}</p>
          </article>
        ))}
      </section>

      <section className="lp-sec" aria-labelledby="how-h">
        <div className="lp-head">
          <p className="eyebrow"><ShinyText>How a class works</ShinyText></p>
          <h2 id="how-h"><StaggerText text="Three steps. Every chapter." /></h2>
        </div>
        <ol className="lp-steps">
          {STEPS.map((x, i) => (
            <li key={x.n}>
              <BlurFade delay={i * 0.12} className="lp-step">
                <TiltCard className="lp-card">
                  <span className="lp-num">{x.n}</span>
                  <h3>{x.h}</h3>
                  <p>{x.p}</p>
                </TiltCard>
              </BlurFade>
            </li>
          ))}
        </ol>
      </section>

      <section className="lp-sec" aria-labelledby="out-h">
        <div className="lp-outcome">
          <BorderBeam duration={9} />
          <div className="lp-head left">
            <p className="eyebrow"><ShinyText>What you walk away with</ShinyText></p>
            <h2 id="out-h"><StaggerText text="Walk into the exam hall ready." /></h2>
            <p>This is what every student gets from Anaxly, chapter after chapter.</p>
          </div>
          <ul className="lp-checks">
            {OUTCOMES.map((o, i) => (
              <li key={o}>
                <BlurFade delay={i * 0.07} className="lp-check-row">
                  <span><Check size={16} strokeWidth={2.4} aria-hidden="true" /></span>{o}
                </BlurFade>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="cc-teaser" aria-label="60-day crash course">
        <div className="cc-teaser-inner">
          <p className="eyebrow">New · CBSE Crash Course</p>
          <h2>Finish the full syllabus in 60 days.</h2>
          <p>45 days of 1 on 1 live classes, then 15 days of revision and board-pattern mock tests. Classes 9–12, from ₹4,499 one-time.</p>
          <Link to="/crash-course" className="btn btn-primary md"><span>See the crash course</span></Link>
        </div>
      </section>

      <section className="closing">
        <div className="closing-inner closing-split">
          <div className="closing-copy">
            <p className="closing-label">YOUR NEXT CHAPTER STARTS HERE</p>
            <h2>Ready to finally get it? Reserve your seat.</h2>
            <p className="closing-sub"><strong>16 December: First day free for everyone.</strong><br />Seats are given in order of sign-up.</p>
            <CtaPair onReserve={onReserve} size="lg" />
            <p className="closing-note">Your pace. Your questions. Your own AI tutor.</p>
          </div>
        </div>
      </section>
    </div>
  )
}
