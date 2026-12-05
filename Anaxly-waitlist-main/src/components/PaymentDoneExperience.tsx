import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { RotateCcw } from 'lucide-react'
import Counter from './Counter'
import GhostCursor, { type SmokeSourceState } from './GhostCursor'
import { getPublicSiteOrigin } from '../lib/supabase'
import './PaymentDoneExperience.css'

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`
}

export interface PaymentDoneExperienceProps {
  kind: 'paid' | 'tokens' | 'reserved'
  planName: string
  isCrashCourse?: boolean
  billingLabel?: string
  email: string
  emailSent?: boolean
  discountPaise?: number
  appliedCode?: string | null
  amountPaidPaise?: number
  paymentId?: string
  orderId?: string
  tokensGranted?: number
  referralCode?: string | null
  showDec16Notice?: boolean
  animateOnMount?: boolean
}

type StagePhase = 'flight' | 'unfold' | 'settled'

const FLIGHT_MS = 3400
const UNFOLD_END_MS = 5100

function samplePlanePath(t: number, w: number, h: number) {
  // Smooth S-curve across viewport ending centered above the unfolding card
  const u = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
  const x = w * (0.08 + 0.42 * u + 0.34 * Math.sin(u * Math.PI * 1.65) * (1 - 0.55 * u))
  const y = h * (0.74 - 0.38 * u - 0.19 * Math.sin(u * Math.PI * 2.1) * (1 - 0.35 * u))
  return { x, y }
}

export default function PaymentDoneExperience({
  kind,
  planName,
  isCrashCourse = false,
  billingLabel = '60-day course',
  email,
  emailSent = true,
  discountPaise = 0,
  appliedCode = null,
  amountPaidPaise = 0,
  paymentId = '',
  orderId = '',
  tokensGranted = 0,
  referralCode = null,
  showDec16Notice = isCrashCourse,
  animateOnMount = true,
}: PaymentDoneExperienceProps) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const planeElRef = useRef<HTMLDivElement | null>(null)
  const smokeSourceRef = useRef<SmokeSourceState | null>(null)
  const [phase, setPhase] = useState<StagePhase>(() => {
    if (!animateOnMount) return 'settled'
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return 'settled'
    }
    return 'flight'
  })
  const [runId, setRunId] = useState(0)
  const [copied, setCopied] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil(UNFOLD_END_MS / 1000))
  const [decCountdown, setDecCountdown] = useState(() => {
    const diff = Math.max(0, new Date('2026-12-16T00:00:00+05:30').getTime() - Date.now())
    return {
      days: Math.floor(diff / 86400000),
      hours: Math.floor((diff % 86400000) / 3600000),
      minutes: Math.floor((diff % 3600000) / 60000),
      seconds: Math.floor((diff % 60000) / 1000),
    }
  })

  useEffect(() => {
    const target = new Date('2026-12-16T00:00:00+05:30').getTime()
    const id = window.setInterval(() => {
      const diff = Math.max(0, target - Date.now())
      setDecCountdown({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        minutes: Math.floor((diff % 3600000) / 60000),
        seconds: Math.floor((diff % 60000) / 1000),
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setPhase('settled')
      return
    }

    setPhase('flight')
    setSecondsLeft(Math.ceil(UNFOLD_END_MS / 1000))
    let raf = 0
    let burstDone = false
    const start = performance.now()

    const tick = (now: number) => {
      const elapsed = now - start
      const rem = Math.max(0, Math.ceil((UNFOLD_END_MS - elapsed) / 1000))
      setSecondsLeft((prev) => (prev === rem ? prev : rem))

      const stage = stageRef.current
      const planeEl = planeElRef.current
      const w = stage?.clientWidth || window.innerWidth || 1200
      const h = stage?.clientHeight || window.innerHeight || 800

      if (elapsed < FLIGHT_MS) {
        const p = Math.min(1, elapsed / FLIGHT_MS)
        const curr = samplePlanePath(p, w, h)
        const prev = samplePlanePath(Math.max(0, p - 0.015), w, h)
        const angleRad = Math.atan2(curr.y - prev.y, curr.x - prev.x)
        const angleDeg = (angleRad * 180) / Math.PI
        const scale = 0.78 + 0.34 * Math.sin(p * Math.PI * 0.65)
        const opacity = p > 0.92 ? Math.max(0, 1 - (p - 0.92) / 0.08) : Math.min(1, p / 0.08)

        if (planeEl) {
          planeEl.style.transform = `translate3d(${(curr.x - 34).toFixed(1)}px, ${(curr.y - 27).toFixed(1)}px, 0) rotate(${angleDeg.toFixed(1)}deg) scale(${scale.toFixed(3)})`
          planeEl.style.opacity = opacity.toFixed(3)
        }

        // Emit #8500ff smoke strictly from the back tail of the paper plane
        const tailOffset = 28 * scale
        smokeSourceRef.current = {
          x: curr.x - Math.cos(angleRad) * tailOffset,
          y: curr.y - Math.sin(angleRad) * tailOffset,
          active: true,
          burst: p < 0.025,
        }

        raf = requestAnimationFrame(tick)
        return
      }

      if (!burstDone) {
        burstDone = true
        const endPt = samplePlanePath(1, w, h)
        smokeSourceRef.current = {
          x: endPt.x,
          y: endPt.y,
          active: true,
          burst: true,
        }
        window.setTimeout(() => {
          if (smokeSourceRef.current) {
            smokeSourceRef.current.active = false
          }
        }, 160)
      }

      if (planeEl) {
        planeEl.style.opacity = '0'
      }

      if (elapsed < UNFOLD_END_MS) {
        setPhase((curr) => (curr === 'unfold' ? curr : 'unfold'))
        raf = requestAnimationFrame(tick)
      } else {
        setPhase('settled')
      }
    }

    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      if (smokeSourceRef.current) {
        smokeSourceRef.current.active = false
      }
    }
  }, [runId])

  const shareLink = referralCode ? `${getPublicSiteOrigin()}/?ref=${referralCode}` : ''

  async function copyLink() {
    if (!shareLink) return
    try {
      await navigator.clipboard.writeText(shareLink)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard blocked: link remains visible */
    }
  }

  return (
    <div ref={stageRef} className="pde-stage">
      {/* #8500ff smoke emitter strictly following the paper plane tail (cursor disabled) */}
      <GhostCursor
        key={runId}
        color="#8500ff"
        theme="light"
        disableCursor={true}
        intro={false}
        clickPuff={false}
        smokeSourceRef={smokeSourceRef}
        brightness={1.12}
        size={96}
        trailLength={92}
        turbulence={0.6}
        drift={0.36}
        bloomStrength={0.72}
        fadeDelayMs={1700}
        fadeDurationMs={2200}
        zIndex={6}
      />

      {/* Top HUD countdown pill while plane flies & receipt unfolds */}
      <div className={`pde-stage-hud ${phase === 'settled' ? 'is-hidden' : ''}`} aria-live="polite">
        <span>{phase === 'flight' ? 'Delivering your enrollment pass…' : 'Unfolding receipt…'}</span>
        <Counter value={secondsLeft} minDigits={1} fontSize={14} fontWeight={800} suffix="s" intro={false} />
      </div>

      {/* Crisp multi-facet Origami Paper Plane SVG */}
      <div className="pde-plane-layer" aria-hidden="true">
        <div ref={planeElRef} className="pde-plane" style={{ opacity: phase === 'flight' ? 1 : 0 }}>
          <svg viewBox="0 0 80 64" width="68" height="54" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4 34L76 28L18 10L4 34Z" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M76 28L22 54L30 34L76 28Z" fill="#EFECE6" stroke="#0F172A" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M18 10L30 34L76 28L18 10Z" fill="#F7F4EE" stroke="#0F172A" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M22 54L30 34L14 42L22 54Z" fill="#DFDAE8" stroke="#0F172A" strokeWidth="1.4" strokeLinejoin="round" />
            <circle cx="8" cy="36" r="2.2" fill="#8500FF" opacity="0.7" />
          </svg>
        </div>
      </div>

      {/* Unfolding Origami Receipt Card */}
      <div className="pde-card-shell">
        <div className={`auth-card beam pde-card state-${phase}`}>
          <div className="pde-flap" aria-hidden="true" />

          {kind === 'paid' ? (
            <>
              <p className="eyebrow" style={{ color: '#15803D' }}>
                Payment Successful • {isCrashCourse ? 'Crash Course Active' : 'Subscription Active'}
              </p>
              <h1>{isCrashCourse ? `You're enrolled in ${planName}` : `Welcome to ${planName}`}</h1>

              {showDec16Notice && (
                <div className="pde-countdown-band">
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#15803D' }}>
                    Classes will start from 16 December
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6, color: '#0F172A' }}>
                    <Counter value={decCountdown.days} minDigits={2} fontSize={18} fontWeight={800} suffix="d" />
                    <Counter value={decCountdown.hours} minDigits={2} fontSize={18} fontWeight={800} suffix="h" />
                    <Counter value={decCountdown.minutes} minDigits={2} fontSize={18} fontWeight={800} suffix="m" />
                    <Counter value={decCountdown.seconds} minDigits={2} fontSize={18} fontWeight={800} suffix="s" />
                  </span>
                </div>
              )}

              <p className="auth-sub">
                {emailSent ? (
                  <>
                    We sent your {isCrashCourse ? 'course enrollment confirmation' : 'subscription confirmation'} &amp;
                    receipt to <b>{email}</b> from <b>support@anaxly.in</b>.
                  </>
                ) : (
                  <>
                    Your {isCrashCourse ? 'course' : 'subscription'} for <b>{email}</b> is active. Check your inbox
                    or contact <b>support@anaxly.in</b> for a copy of your receipt.
                  </>
                )}
              </p>

              <div className="receipt-box">
                <div>
                  <span>Plan</span>
                  <b>
                    {planName} ({billingLabel})
                  </b>
                </div>
                {discountPaise > 0 && appliedCode && (
                  <div>
                    <span>Code ({appliedCode})</span>
                    <b className="ok-text">−{formatInr(discountPaise)}</b>
                  </div>
                )}
                <div>
                  <span>Amount paid</span>
                  <b>{formatInr(amountPaidPaise)}</b>
                </div>
                <div>
                  <span>Payment ID</span>
                  <code>{paymentId}</code>
                </div>
                <div>
                  <span>Order ID</span>
                  <code>{orderId}</code>
                </div>
              </div>

              {referralCode && (
                <div className="field referral-share">
                  <span>Your referral code (friends get 10% off)</span>
                  <p className="ref-code">{referralCode}</p>
                  <div className="ref-link">
                    <code>{shareLink}</code>
                    <button type="button" className="btn btn-ghost md" onClick={copyLink}>
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="pde-actions">
                <Link to="/" className="btn btn-primary md">
                  <span>Back to home</span>
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost md"
                  onClick={() => setRunId((n) => n + 1)}
                  style={{ gap: 6 }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Replay animation</span>
                </button>
              </div>
            </>
          ) : kind === 'tokens' ? (
            <>
              <p className="eyebrow" style={{ color: '#15803D' }}>Payment successful · tokens added</p>
              <h1>{tokensGranted.toLocaleString('en-IN')} tokens purchased</h1>
              <p className="auth-sub">
                Your {planName} has been credited to <b>{email}</b>. Booster tokens do not expire.
              </p>
              <div className="receipt-box">
                <div><span>Pack</span><b>{planName}</b></div>
                <div><span>Amount paid</span><b>{formatInr(amountPaidPaise)}</b></div>
                <div><span>Payment ID</span><code>{paymentId}</code></div>
                <div><span>Order ID</span><code>{orderId}</code></div>
              </div>
              <div className="pde-actions">
                <Link to="/" className="btn btn-primary md"><span>Back to home</span></Link>
                <button
                  type="button"
                  className="btn btn-ghost md"
                  onClick={() => setRunId((n) => n + 1)}
                  style={{ gap: 6 }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Replay animation</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="eyebrow" style={{ color: '#15803D' }}>Spot reserved</p>
              <h1>You&rsquo;re on the list</h1>
              <p className="auth-sub">
                <b>{email}</b> is verified and queued for <b>{planName}</b>.
              </p>
              {referralCode && (
                <div className="field referral-share">
                  <span>Your referral code</span>
                  <p className="ref-code">{referralCode}</p>
                  <div className="ref-link">
                    <code>{shareLink}</code>
                    <button type="button" className="btn btn-ghost md" onClick={copyLink}>
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}
              <div className="pde-actions">
                <Link to="/" className="btn btn-primary md"><span>Back to home</span></Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
