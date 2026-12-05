import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import BorderGlow from './BorderGlow'
import Counter from './Counter'
import GhostCursor, { type SmokeSourceState } from './GhostCursor'
import HairlineFolio from './HairlineFolio'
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

type SeqPhase = 'flight' | 'unfold-1' | 'unfold-2' | 'settled'

const FLIGHT_END_MS = 2750
const UNFOLD_1_END_MS = 3550
const UNFOLD_2_END_MS = 4500

// C2-continuous quintic ease + smooth continuous arc ending precisely at center sheet
function sampleUltraSmoothPlane(t: number, w: number, h: number) {
  const s = t * t * t * (t * (t * 6 - 15) + 10)
  const decay = 1 - s * 0.75
  const x = w * (0.08 + 0.42 * s + 0.36 * Math.sin(s * Math.PI * 1.35) * decay)
  const y = h * (0.76 - 0.31 * s - 0.2 * Math.sin(s * Math.PI * 1.95) * decay)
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

  const [phase, setPhase] = useState<SeqPhase>(() => {
    if (!animateOnMount) return 'settled'
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return 'settled'
    }
    return 'flight'
  })

  const [copied, setCopied] = useState(false)

  const [decCountdown, setDecCountdown] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 })

  // Hide global fixed navbar cleanly while flying & unfolding, then smoothly glide it in when settled
  useEffect(() => {
    if (typeof document === 'undefined') return
    if (phase !== 'settled') {
      document.body.setAttribute('data-pde-nav', 'hidden')
    } else {
      document.body.removeAttribute('data-pde-nav')
    }
    return () => {
      document.body.removeAttribute('data-pde-nav')
    }
  }, [phase])

  useEffect(() => {
    const target = new Date('2026-12-16T00:00:00+05:30').getTime()
    const sync = () => {
      const diff = Math.max(0, target - Date.now())
      setDecCountdown({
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

  // Autonomous ultra-smooth paper plane flight -> multi-stage automatic paper unfold
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!animateOnMount || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setPhase('settled')
      return
    }

    let raf = 0
    let landingPuffDone = false
    let smoothedAngleDeg: number | null = null
    const start = performance.now()

    const tick = (now: number) => {
      const elapsed = now - start
      const stage = stageRef.current
      const planeEl = planeElRef.current
      const w = stage?.clientWidth || window.innerWidth || 1200
      const h = stage?.clientHeight || window.innerHeight || 800

      if (elapsed < FLIGHT_END_MS) {
        const p = Math.min(1, elapsed / FLIGHT_END_MS)
        const curr = sampleUltraSmoothPlane(p, w, h)
        const prev = sampleUltraSmoothPlane(Math.max(0, p - 0.01), w, h)
        const rawDeg = (Math.atan2(curr.y - prev.y, curr.x - prev.x) * 180) / Math.PI

        if (smoothedAngleDeg === null) {
          smoothedAngleDeg = rawDeg
        } else {
          let delta = rawDeg - smoothedAngleDeg
          while (delta > 180) delta -= 360
          while (delta < -180) delta += 360
          smoothedAngleDeg += delta * 0.14
        }

        const scale = 0.88 + 0.34 * Math.sin(p * Math.PI * 0.72)
        const opacity = p > 0.9 ? Math.max(0, 1 - (p - 0.9) / 0.1) : Math.min(1, p / 0.08)

        if (planeEl) {
          planeEl.style.transform = `translate3d(${(curr.x - 52).toFixed(2)}px, ${(curr.y - 39).toFixed(2)}px, 0) rotate(${smoothedAngleDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`
          planeEl.style.opacity = opacity.toFixed(3)
        }

        const rad = (smoothedAngleDeg * Math.PI) / 180
        const tailOffset = 42 * scale
        smokeSourceRef.current = {
          x: curr.x - Math.cos(rad) * tailOffset,
          y: curr.y - Math.sin(rad) * tailOffset,
          active: p < 0.96,
          burst: p < 0.025,
        }

        raf = requestAnimationFrame(tick)
        return
      }

      if (!landingPuffDone) {
        landingPuffDone = true
        const landPt = sampleUltraSmoothPlane(1, w, h)
        smokeSourceRef.current = {
          x: landPt.x,
          y: landPt.y,
          active: true,
          burst: true,
        }
        window.setTimeout(() => {
          if (smokeSourceRef.current) smokeSourceRef.current.active = false
        }, 160)
      }

      if (planeEl) planeEl.style.opacity = '0'

      if (elapsed < UNFOLD_1_END_MS) {
        setPhase((cur) => (cur === 'unfold-1' ? cur : 'unfold-1'))
        raf = requestAnimationFrame(tick)
      } else if (elapsed < UNFOLD_2_END_MS) {
        setPhase((cur) => (cur === 'unfold-2' ? cur : 'unfold-2'))
        raf = requestAnimationFrame(tick)
      } else {
        setPhase('settled')
      }
    }

    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      if (smokeSourceRef.current) smokeSourceRef.current.active = false
    }
  }, [animateOnMount])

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
      {/* #8500ff smoke streaming strictly behind the paper plane tail (zero cursor tracking) */}
      <GhostCursor
        color="#8500ff"
        theme="light"
        disableCursor={true}
        intro={false}
        clickPuff={false}
        smokeSourceRef={smokeSourceRef}
        brightness={1.14}
        size={96}
        trailLength={92}
        turbulence={0.55}
        drift={0.34}
        bloomStrength={0.7}
        fadeDelayMs={1600}
        fadeDurationMs={2100}
        zIndex={6}
      />

      {/* Autonomous ultra-smooth paper plane flight */}
      <div className="pde-plane-layer" aria-hidden="true">
        <div ref={planeElRef} className="pde-plane" style={{ opacity: phase === 'flight' ? 1 : 0 }}>
          <svg viewBox="0 0 112 84" width="104" height="78" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M6 46L106 38L26 12L6 46Z" fill="#FFFFFF" stroke="#1F3852" strokeWidth="1.9" strokeLinejoin="round" />
            <path d="M26 12L42 46L106 38L26 12Z" fill="#EDF3F8" stroke="#1F3852" strokeWidth="1.7" strokeLinejoin="round" />
            <path d="M106 38L30 72L42 46L106 38Z" fill="#DCE7F2" stroke="#1F3852" strokeWidth="1.9" strokeLinejoin="round" />
            <path d="M30 72L42 46L18 56L30 72Z" fill="#C4D6E8" stroke="#1F3852" strokeWidth="1.6" strokeLinejoin="round" />
            <circle cx="9" cy="48" r="2.6" fill="#8500FF" opacity="0.65" />
          </svg>
        </div>
      </div>

      {/* Archival Unfolding BorderGlow Sheet of Paper */}
      <div className={`pde-sheet-shell phase-${phase}`}>
        <BorderGlow
          className="pde-paper-border"
          backgroundColor="#FFFFFF"
          borderRadius={8}
          glowRadius={42}
          glowColor="212 72 52"
          glowIntensity={0.85}
          fillOpacity={0.26}
          colors={['#1F3852', '#2563EB', '#38BDF8']}
          animated={phase === 'settled'}
        >
          <article className="pde-paper-sheet">
            <div className="pde-origami-flap" aria-hidden="true" />
            <div className="pde-creases" aria-hidden="true">
              <span className="pde-crease-v" />
              <span className="pde-crease-h" />
            </div>

            <div className="pde-paper-top">
              <div className="pde-top-copy">
                <p className="pde-status-line">
                  <Check size={15} strokeWidth={2.5} aria-hidden="true" />
                  <span>Payment Successful</span>
                </p>

                {kind === 'paid' ? (
                  <>
                    <h1 className="pde-title">
                      {isCrashCourse ? `You're enrolled in ${planName}` : `Welcome to ${planName}`}
                    </h1>
                    <p className="pde-sub">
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
                  </>
                ) : kind === 'tokens' ? (
                  <>
                    <h1 className="pde-title">{tokensGranted.toLocaleString('en-IN')} tokens purchased</h1>
                    <p className="pde-sub">
                      Your {planName} has been credited to <b>{email}</b>. Booster tokens do not expire.
                    </p>
                  </>
                ) : (
                  <>
                    <h1 className="pde-title">You&rsquo;re on the list</h1>
                    <p className="pde-sub">
                      <b>{email}</b> is verified and queued for <b>{planName}</b>.
                    </p>
                  </>
                )}
              </div>

              <div className="pde-folio-slot">
                <HairlineFolio />
              </div>
            </div>

            {kind === 'paid' && showDec16Notice && (
              <div className="pde-schedule-band">
                <div className="pde-schedule-copy">
                  <strong>Classes will start from 16 December</strong>
                  <span>Live 1-on-1 Socratic AI tutoring batch opens in</span>
                </div>
                <span className="pde-counter-units">
                  <Counter value={decCountdown.days} minDigits={2} fontSize={19} fontWeight={800} suffix="d" />
                  <Counter value={decCountdown.hours} minDigits={2} fontSize={19} fontWeight={800} suffix="h" />
                  <Counter value={decCountdown.minutes} minDigits={2} fontSize={19} fontWeight={800} suffix="m" />
                  <Counter value={decCountdown.seconds} minDigits={2} fontSize={19} fontWeight={800} suffix="s" />
                </span>
              </div>
            )}

            <div className={`pde-ledger ${!referralCode ? 'no-referral' : ''}`}>
              {kind === 'paid' && (
                <div className="pde-ledger-rows">
                  <div className="pde-ledger-row">
                    <span>Plan</span>
                    <b>
                      {planName} ({billingLabel})
                    </b>
                  </div>
                  {discountPaise > 0 && appliedCode && (
                    <div className="pde-ledger-row">
                      <span>Code ({appliedCode})</span>
                      <b className="pde-discount-blue">−{formatInr(discountPaise)}</b>
                    </div>
                  )}
                  <div className="pde-ledger-row is-total">
                    <span>Amount paid</span>
                    <b>{formatInr(amountPaidPaise)}</b>
                  </div>
                  <div className="pde-ledger-row">
                    <span>Payment ID</span>
                    <code>{paymentId}</code>
                  </div>
                  <div className="pde-ledger-row">
                    <span>Order ID</span>
                    <code>{orderId}</code>
                  </div>
                </div>
              )}

              {kind === 'tokens' && (
                <div className="pde-ledger-rows">
                  <div className="pde-ledger-row">
                    <span>Pack</span>
                    <b>{planName}</b>
                  </div>
                  <div className="pde-ledger-row is-total">
                    <span>Amount paid</span>
                    <b>{formatInr(amountPaidPaise)}</b>
                  </div>
                  <div className="pde-ledger-row">
                    <span>Payment ID</span>
                    <code>{paymentId}</code>
                  </div>
                  <div className="pde-ledger-row">
                    <span>Order ID</span>
                    <code>{orderId}</code>
                  </div>
                </div>
              )}

              {referralCode && (
                <div className="pde-referral-col">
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
            </div>

            <div className="pde-actions">
              <Link to="/" className="btn btn-primary md pde-home-btn">
                <span>Back to home</span>
              </Link>
            </div>
          </article>
        </BorderGlow>
      </div>
    </div>
  )
}
