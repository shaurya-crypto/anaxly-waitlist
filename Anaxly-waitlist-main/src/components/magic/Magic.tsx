// Local ports of Magic UI (magicui.design, MIT) patterns: BlurFade, Marquee, BorderBeam, NumberTicker, AnimatedShinyText.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion, useInView, useMotionValue, useSpring } from 'motion/react'
import './magic.css'

export function BlurFade({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 18, filter: 'blur(8px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.55, delay, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}

export function Marquee({ children, reverse = false, duration = 40 }: { children: ReactNode; reverse?: boolean; duration?: number }) {
  return (
    <div className="mg-marquee" style={{ ['--mg-dur' as string]: `${duration}s` }}>
      {[0, 1].map((k) => (
        <div key={k} className={`mg-marquee-track${reverse ? ' rev' : ''}`} aria-hidden={k === 1}>
          {children}
        </div>
      ))}
    </div>
  )
}

export function BorderBeam({ duration = 8 }: { duration?: number }) {
  return <span className="mg-beam" style={{ ['--mg-beam-dur' as string]: `${duration}s` }} aria-hidden="true" />
}

export function NumberTicker({ value, prefix = '', suffix = '' }: { value: number; prefix?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  const mv = useMotionValue(0)
  const spring = useSpring(mv, { damping: 60, stiffness: 100 })
  const [n, setN] = useState(0)
  useEffect(() => { if (inView) mv.set(value) }, [inView, mv, value])
  useEffect(() => spring.on('change', (v) => setN(Math.round(v))), [spring])
  return <span ref={ref} className="mg-ticker">{prefix}{n.toLocaleString('en-IN')}{suffix}</span>
}

export function ShinyText({ children }: { children: ReactNode }) {
  return <span className="mg-shiny">{children}</span>
}

// Aceternity "3D card" style tilt + React Bits "SpotlightCard" cursor glow.
export function TiltCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el || e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    el.style.setProperty('--mx', `${e.clientX - r.left}px`)
    el.style.setProperty('--my', `${e.clientY - r.top}px`)
    el.style.transform = `perspective(900px) rotateX(${-y * 7}deg) rotateY(${x * 7}deg) translateY(-4px)`
  }
  const leave = () => { if (ref.current) ref.current.style.transform = '' }
  return (
    <div ref={ref} className={`mg-tilt ${className}`} onPointerMove={move} onPointerLeave={leave}>
      {children}
    </div>
  )
}

// React Bits "GradientText".
export function GradientText({ children }: { children: ReactNode }) {
  return <span className="mg-gradient">{children}</span>
}

// Vengeance UI "stagger-text": letters rise in one by one when the heading scrolls into view.
export function StaggerText({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })
  return (
    <span ref={ref} aria-label={text} className="mg-stagger">
      {text.split(' ').map((word, wi, words) => (
        <span key={wi} className="mg-word" aria-hidden="true">
          {[...word].map((ch, ci) => (
            <motion.span
              key={ci}
              style={{ display: 'inline-block' }}
              initial={{ opacity: 0, y: '0.5em', rotateX: -60 }}
              animate={inView ? { opacity: 1, y: 0, rotateX: 0 } : undefined}
              transition={{ type: 'spring', stiffness: 260, damping: 22, delay: (wi * 4 + ci) * 0.025 }}
            >{ch}</motion.span>
          ))}
          {wi < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </span>
  )
}
