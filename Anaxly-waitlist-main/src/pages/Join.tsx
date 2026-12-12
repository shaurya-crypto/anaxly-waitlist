import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check } from 'lucide-react'
import { HairlinePassDesk } from '../components/HairlineIllustrations'
import {
  createCheckoutOrder,
  checkReservation,
  createTokenPackOrder,
  getPublicSiteOrigin,
  rememberReferral,
  reserveVerifiedWaitlist,
  sendEmailOtp,
  storedReferral,
  validateCheckoutCode,
  verifyCheckoutPayment,
  verifyEmailOtp,
  type PaidTokenPack,
  type CodeValidationResult,
  type Cycle,
  type PaidSubscription,
  type PlanId,
} from '../lib/supabase'
import { loadRazorpayScript } from '../lib/razorpay'
import { CRASH_COURSES, PLANS, isCrashPlan } from '../lib/plans'
import { TOKEN_PACKS } from '../lib/plans'
import PaymentDoneExperience from '../components/PaymentDoneExperience'

const isPlan = (v: string | null): v is PlanId => PLANS.some((p) => p.id === v) || isCrashPlan(v)

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`
}

export default function Join() {
  const [params] = useSearchParams()
  const rawPlan = params.get('plan')
  const checkingSeat = params.get('check') === '1'
  const [seatMessage, setSeatMessage] = useState('')
  const needsStream = rawPlan === 'crash11' || rawPlan === 'crash12'
  const [stream, setStream] = useState<'' | 'science' | 'commerce'>('')
  const tokenPack = null as (typeof TOKEN_PACKS)[number] | null
  // Regular subscriptions are not on sale yet: only the free seat or a Crash Course can be taken.
  const plan: PlanId = isPlan(rawPlan) && (rawPlan === 'free' || isCrashPlan(rawPlan)) ? rawPlan : 'free'
  const [cycle, setCycle] = useState<Cycle>(params.get('cycle') === 'monthly' ? 'monthly' : 'annual')

  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [otpStep, setOtpStep] = useState<'idle' | 'sending' | 'sent' | 'verifying' | 'verified'>('idle')
  const [cooldown, setCooldown] = useState(0)
  const [verificationToken, setVerificationToken] = useState<string | null>(null)

  const [initialPrefillRef] = useState(() => (tokenPack ? '' : (params.get('ref') ?? storedReferral()).trim().toUpperCase()))
  const [codeInput, setCodeInput] = useState(initialPrefillRef)
  const [appliedCode, setAppliedCode] = useState<CodeValidationResult | null>(null)
  const [codeBusy, setCodeBusy] = useState(false)
  const [codeError, setCodeError] = useState<string | null>(null)

  const [busyMode, setBusyMode] = useState<'idle' | 'paying' | 'verifying_payment' | 'reserving'>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [done, setDone] = useState<
    | { kind: 'paid'; subscription: PaidSubscription; emailSent: boolean }
    | { kind: 'tokens'; purchase: PaidTokenPack }
    | { kind: 'reserved'; referralCode: string | null }
    | null
  >(null)
  const [copied, setCopied] = useState(false)

  const crash = CRASH_COURSES.find((c) => c.id === plan)
  const chosen = crash
    ? { name: crash.name, monthly: 0, annual: 0 }
    : PLANS.find((p) => p.id === plan)!
  const changeTo = crash ? '/crash-course' : '/reserve'
  const isTokenPack = Boolean(tokenPack)
  const isPaidPlan = plan !== 'free' && !isTokenPack
  const basePaise = isTokenPack
    ? tokenPack!.price * 100
    : crash ? crash.price * 100
    : isPaidPlan ? (cycle === 'annual' ? chosen.annual * 12 : chosen.monthly) * 100 : 0
  const discountPaise = isPaidPlan && appliedCode?.ok ? appliedCode.discountPaise : 0
  const finalPaise = isPaidPlan ? Math.max(0, basePaise - discountPaise) : 0
  const displayFinalPaise = isTokenPack ? basePaise : finalPaise > 0 && finalPaise < 100 ? 100 : finalPaise

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  // Re-validate an active applied code (or initial ?ref= prefill) whenever plan, cycle, or verified email changes.
  useEffect(() => {
    const codeToCheck = appliedCode?.code || (!appliedCode && codeInput === initialPrefillRef ? initialPrefillRef : '')
    if (!codeToCheck) return
    let cancelled = false
    validateCheckoutCode(email.trim().toLowerCase(), plan, cycle, codeToCheck, verificationToken)
      .then((res) => {
        if (cancelled) return
        if (res.ok && res.code) {
          setAppliedCode(res)
          setCodeError(null)
        } else {
          setAppliedCode(null)
          setCodeError(res.message ?? 'Code is not valid for this selection.')
        }
      })
      .catch(() => { /* ignore silent auto-preview error */ })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, cycle, verificationToken])

  function handleEmailChange(next: string) {
    setEmail(next)
    if (otpStep !== 'idle') {
      setOtpStep('idle')
      setOtp('')
      setVerificationToken(null)
    }
    setErrorMsg(null)
  }

  async function handleSendOtp() {
    const cleanEmail = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address first.')
      return
    }
    setErrorMsg(null)
    setOtpStep('sending')
    try {
      const res = await sendEmailOtp(cleanEmail)
      if (res.ok) {
        setOtpStep('sent')
        setCooldown(45)
      } else {
        setOtpStep('idle')
        if (res.retryAfter) setCooldown(res.retryAfter)
        setErrorMsg(res.message ?? 'Could not send verification code.')
      }
    } catch {
      setOtpStep('idle')
      setErrorMsg('Network error sending verification code.')
    }
  }

  async function handleVerifyOtp() {
    const cleanEmail = email.trim().toLowerCase()
    const cleanOtp = otp.replace(/\D/g, '')
    if (cleanOtp.length !== 6) {
      setErrorMsg('Enter the 6-digit verification code sent to your email.')
      return
    }
    setErrorMsg(null)
    setOtpStep('verifying')
    try {
      const res = await verifyEmailOtp(cleanEmail, cleanOtp)
      if (res.ok && res.verificationToken) {
        setVerificationToken(res.verificationToken)
        setOtpStep('verified')
      } else {
        setOtpStep('sent')
        setErrorMsg(res.message ?? 'Incorrect or expired code.')
      }
    } catch {
      setOtpStep('sent')
      setErrorMsg('Could not verify OTP. Please try again.')
    }
  }

  async function handleApplyCode() {
    const trimmed = codeInput.trim().toUpperCase()
    if (!trimmed) {
      setAppliedCode(null)
      setCodeError(null)
      rememberReferral(null)
      return
    }
    setCodeBusy(true)
    setCodeError(null)
    try {
      const res = await validateCheckoutCode(email.trim().toLowerCase(), plan, cycle, trimmed, verificationToken)
      if (res.ok && res.code) {
        setAppliedCode(res)
        setCodeInput(res.code)
        if (res.codeType === 'referral') rememberReferral(res.code)
        setCodeError(null)
      } else {
        setAppliedCode(null)
        setCodeError(res.message ?? 'That referral or discount code is invalid.')
      }
    } catch {
      setCodeError('Unable to validate code right now.')
    } finally {
      setCodeBusy(false)
    }
  }

  function handleRemoveCode() {
    setCodeInput('')
    setAppliedCode(null)
    setCodeError(null)
    rememberReferral(null)
  }

  async function handleReserveOnly() {
    if (!verificationToken) {
      setErrorMsg('Verify your email with the 6-digit OTP first.')
      return
    }
    if (checkingSeat) {
      setBusyMode('reserving')
      try { const result = await checkReservation(email.trim().toLowerCase(), verificationToken); setSeatMessage(result.message ?? 'Unable to check your seat.') }
      catch { setSeatMessage('Unable to check your seat. Please try again.') }
      finally { setBusyMode('idle') }
      return
    }
    if (codeInput.trim() && !appliedCode?.ok) {
      setErrorMsg('Click Apply to validate your code, or remove it before continuing.')
      return
    }
    setErrorMsg(null)
    setBusyMode('reserving')
    try {
      const activeCode = appliedCode?.ok && appliedCode.code ? appliedCode.code : undefined
      const res = await reserveVerifiedWaitlist(email.trim().toLowerCase(), verificationToken, plan, cycle, activeCode)
      if (res.ok) {
        rememberReferral(null)
        setDone({ kind: 'reserved', referralCode: res.referralCode ?? null })
      } else {
        setErrorMsg(res.message ?? 'Could not save your waitlist seat.')
      }
    } catch {
      setErrorMsg('Network error reserving your seat.')
    } finally {
      setBusyMode('idle')
    }
  }

  async function handlePaySubmit(e: FormEvent) {
    e.preventDefault()
    if (plan === 'free' && !isTokenPack) {
      await handleReserveOnly()
      return
    }
    if (!verificationToken) {
      setErrorMsg('Please verify your email with the 6-digit OTP before paying.')
      return
    }
    if (codeInput.trim() && !appliedCode?.ok) {
      setErrorMsg('Click Apply to validate your code, or remove it before paying.')
      return
    }

    setErrorMsg(null)
    if (needsStream && !stream) {
      setErrorMsg('Please choose your Science or Commerce stream before paying.')
      return
    }
    setBusyMode('paying')

    try {
      const cleanEmail = email.trim().toLowerCase()
      const activeCode = appliedCode?.ok && appliedCode.code ? appliedCode.code : undefined
      const order = isTokenPack
        ? await createTokenPackOrder(cleanEmail, verificationToken, tokenPack!.id)
        : plan !== 'free'
        ? await createCheckoutOrder(cleanEmail, verificationToken, plan, cycle, activeCode, needsStream ? stream || undefined : undefined)
        : null

      if (!order) {
        setBusyMode('idle')
        setErrorMsg('Free waitlist seats do not require payment checkout.')
        return
      }

      if (!order.ok) {
        setBusyMode('idle')
        setErrorMsg(order.message ?? 'Could not create payment order.')
        return
      }

      if ('zeroPaymentCompleted' in order && order.zeroPaymentCompleted && order.subscription) {
        rememberReferral(null)
        setBusyMode('idle')
        setDone({ kind: 'paid', subscription: order.subscription, emailSent: Boolean(order.emailSent) })
        return
      }

      if (order.amountPaise !== displayFinalPaise) {
        setBusyMode('idle')
        setErrorMsg(
          `The checkout amount does not match your selection. You selected ${formatInr(displayFinalPaise)}, but the server returned ${formatInr(order.amountPaise ?? 0)}. No payment was started. Refresh the page and try again after the pricing update is deployed.`,
        )
        return
      }

      const loaded = await loadRazorpayScript()
      if (!loaded || !window.Razorpay || !order.orderId || !order.keyId || order.amountPaise === undefined) {
        setBusyMode('idle')
        setErrorMsg('Unable to load Razorpay checkout. Please disable ad-blockers or try again.')
        return
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency ?? 'INR',
        name: 'Anaxly',
        description: tokenPack
          ? `${tokenPack.name} (${tokenPack.tokens.toLocaleString('en-IN')} tokens)`
          : crash ? `${chosen.name} (60 days)` : `${chosen.name} (${cycle === 'annual' ? 'Annual' : 'Monthly'})`,
        order_id: order.orderId,
        prefill: { email: cleanEmail },
        theme: { color: '#1F3852' },
        handler: async (response) => {
          setBusyMode('verifying_payment')
          try {
            const verified = await verifyCheckoutPayment(cleanEmail, verificationToken, response)
            if (verified.ok && verified.subscription) {
              rememberReferral(null)
              setDone({
                kind: 'paid',
                subscription: verified.subscription,
                emailSent: Boolean(verified.emailSent),
              })
            } else if (verified.ok && verified.tokenPack) {
              rememberReferral(null)
              setDone({ kind: 'tokens', purchase: verified.tokenPack })
            } else {
              setErrorMsg(verified.message ?? 'Payment verification failed. Contact support@anaxly.in.')
            }
          } catch {
            setErrorMsg('Payment succeeded, but verification timed out. Contact support@anaxly.in with your Payment ID.')
          } finally {
            setBusyMode('idle')
          }
        },
        modal: {
          ondismiss: () => setBusyMode('idle'),
        },
      })

      rzp.on('payment.failed', (evt) => {
        setBusyMode('idle')
        setErrorMsg(evt?.error?.description ?? 'Payment failed or was cancelled. Please try again.')
      })

      rzp.open()
    } catch {
      setBusyMode('idle')
      setErrorMsg('Unable to start checkout. Please try again.')
    }
  }

  const myReferralCode = done?.kind === 'paid' ? done.subscription.referralCode : done?.kind === 'reserved' ? done.referralCode : null
  const shareLink = myReferralCode ? `${getPublicSiteOrigin()}/?ref=${myReferralCode}` : ''

  async function copyLink() {
    if (!shareLink) return
    try {
      await navigator.clipboard.writeText(shareLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard blocked: link remains visible */ }
  }

  if (done?.kind === 'paid') {
    return (
      <PaymentDoneExperience
        kind="paid"
        planName={chosen.name}
        isCrashCourse={Boolean(crash)}
        billingLabel={crash ? '60-day course' : done.subscription.billingCycle}
        email={done.subscription.email}
        emailSent={done.emailSent}
        discountPaise={done.subscription.discountPaise}
        appliedCode={done.subscription.appliedCode}
        amountPaidPaise={done.subscription.amountPaidPaise}
        paymentId={done.subscription.paymentId}
        orderId={done.subscription.orderId}
        referralCode={myReferralCode}
        showDec16Notice={Boolean(crash)}
      />
    )
  }

  if (done?.kind === 'tokens') {
    return (
      <PaymentDoneExperience
        kind="tokens"
        planName={done.purchase.packName}
        email={done.purchase.email}
        amountPaidPaise={0}
        paymentId={done.purchase.paymentId}
        orderId={done.purchase.orderId}
        tokensGranted={done.purchase.tokensGranted}
      />
    )
  }

  const activeSeal: 0 | 1 | 2 = appliedCode?.ok ? 2 : otpStep === 'verified' ? 1 : 0

  return (
    <div className="auth enroll-stage">
      <div className="enroll-sheet">
        <aside className="enroll-aside" aria-label="Course pass preview">
          <div className="enroll-aside-top">
            <p className="enroll-kicker">
              {isTokenPack ? 'Top-up balance' : crash ? '60-day CBSE programme' : isPaidPlan ? 'Early access pass' : 'Batch registration'}
            </p>
            <h2 className="enroll-aside-title">{isTokenPack ? tokenPack!.name : chosen.name}</h2>
            <p className="enroll-aside-price">
              {isTokenPack
                ? `${formatInr(basePaise)} one-time`
                : crash
                ? `${formatInr(basePaise)} one-time fee`
                : plan === 'free'
                ? 'Free waitlist seat'
                : `₹${(cycle === 'annual' ? chosen.annual : chosen.monthly).toLocaleString('en-IN')}/mo`}
            </p>
          </div>

          <div className="enroll-figure-box">
            <HairlinePassDesk activeSeal={activeSeal} />
          </div>

          <dl className="enroll-specs">
            <div>
              <dt>Step 1</dt>
              <dd>{otpStep === 'verified' ? 'Email verified' : '6-digit email verification'}</dd>
            </div>
            {!isTokenPack && (
              <div>
                <dt>Step 2</dt>
                <dd>{appliedCode?.ok ? `Code ${appliedCode.code} applied` : 'Optional promo or referral code'}</dd>
              </div>
            )}
            <div>
              <dt>Schedule</dt>
              <dd>{crash ? 'Classes start 16 December' : 'Activated immediately after checkout'}</dd>
            </div>
            <div>
              <dt>Billing</dt>
              <dd>One-time checkout with no auto-renewal</dd>
            </div>
          </dl>
        </aside>

        <div className="enroll-form-pane">
          {done?.kind === 'reserved' ? (
            <>
              <p className="enroll-kicker">Registration confirmed</p>
              <h1>Seat reserved: {chosen.name}</h1>
              <p className="auth-sub">
                Your email <b>{email}</b> is verified and saved. We emailed your waitlist confirmation from <b>support@anaxly.in</b>.
              </p>
              {myReferralCode && (
                <div className="field referral-share">
                  <span>Your referral code (friends get 10% off)</span>
                  <p className="ref-code">{myReferralCode}</p>
                  <p className="auth-sub" style={{ fontSize: 13 }}>Share this link with classmates:</p>
                  <div className="ref-link">
                    <code>{shareLink}</code>
                    <button type="button" className="btn btn-ghost md" onClick={copyLink}><span>{copied ? 'Copied' : 'Copy'}</span></button>
                  </div>
                </div>
              )}
              <Link to={changeTo} className="btn btn-ghost md"><span>Change plan</span></Link>
              <Link to="/" className="btn btn-primary md"><span>Done</span></Link>
            </>
          ) : (
            <>
              <p className="enroll-kicker">{checkingSeat ? 'Check my reserved seat — verify your email below' : isTokenPack ? 'Token pack checkout' : isPaidPlan ? 'Early access checkout' : 'Join the waitlist'}</p>
              <h1>{isTokenPack ? `Buy ${tokenPack!.name}` : crash ? `Enrol in the ${chosen.name}` : isPaidPlan ? `Subscribe to ${chosen.name}` : 'Reserve your free seat'}</h1>
              <p className="auth-sub">
                Verify your email with a 6-digit code, then {isTokenPack ? 'pay securely via Razorpay. These tokens never expire.' : crash ? 'complete one-time Razorpay checkout for the 60-day course.' : isPaidPlan ? 'apply an optional code and pay securely via Razorpay. Your plan renews manually.' : 'lock in your free spot.'}
              </p>

              <form onSubmit={handlePaySubmit}>
                <div className="field">
                  <span>Selected plan</span>
                  <p className="auth-sub" style={{ fontSize: 14, margin: 0 }}>
                    <b>{isTokenPack ? tokenPack!.name : chosen.name}</b> — {isTokenPack
                      ? `${tokenPack!.tokens.toLocaleString('en-IN')} tokens, never expire, ${formatInr(basePaise)}`
                      : crash ? `${formatInr(basePaise)} one-time for 60 days`
                      : plan === 'free' ? '50 starter tokens (one time)'
                      : `₹${(cycle === 'annual' ? chosen.annual : chosen.monthly).toLocaleString('en-IN')}/mo (${cycle === 'annual' ? `${formatInr(basePaise)}/yr` : 'billed monthly'})`}
                    {!isTokenPack && <> <Link className="plain-link" to="/reserve">Change plan</Link></>}
                  </p>
                </div>

                {isPaidPlan && !crash && !isTokenPack && (
                  <div className="cycle" role="group" aria-label="Billing cycle">
                    {(['monthly', 'annual'] as const).map((c) => (
                      <button key={c} type="button" aria-pressed={cycle === c} className={cycle === c ? 'on' : ''} onClick={() => setCycle(c)}>
                        {c === 'monthly' ? 'Monthly' : 'Annual (12 months)'}
                      </button>
                    ))}
                  </div>
                )}

                <div className="field">
                  {needsStream && <label>
                    Your stream
                    <select required value={stream} onChange={(e) => setStream(e.target.value as typeof stream)} disabled={busyMode !== 'idle'}>
                      <option value="">Choose your stream</option>
                      <option value="science">Science — Physics, Chemistry, Maths &amp; Biology</option>
                      <option value="commerce">Commerce — Economics, Business Studies &amp; Accountancy</option>
                    </select>
                  </label>}
                  <span>1. Verify your email</span>
                  <div className="inline-row">
                    <input
                      type="email"
                      required
                      aria-label="Email address"
                      autoComplete="email"
                      autoFocus
                      placeholder="you@email.com"
                      value={email}
                      disabled={otpStep === 'verified'}
                      onChange={(e) => handleEmailChange(e.target.value)}
                    />
                    {otpStep === 'verified' ? (
                      <button type="button" className="btn btn-ghost md" onClick={() => handleEmailChange(email)}>
                        <span>Change</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost md"
                        disabled={otpStep === 'sending' || cooldown > 0}
                        onClick={handleSendOtp}
                      >
                        <span>
                          {otpStep === 'sending'
                            ? 'Sending…'
                            : cooldown > 0
                            ? `Wait ${cooldown}s`
                            : otpStep === 'sent'
                            ? 'Resend'
                            : 'Send OTP'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {(otpStep === 'sent' || otpStep === 'verifying') && (
                  <div className="field">
                    <span>Enter 6-digit OTP sent from no-reply@anaxly.in</span>
                    <div className="inline-row">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        aria-label="6-digit verification code"
                        maxLength={6}
                        placeholder="6-digit code"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      />
                      <button
                        type="button"
                        className="btn btn-primary md"
                        disabled={otpStep === 'verifying' || otp.length !== 6}
                        onClick={handleVerifyOtp}
                      >
                        <span>{otpStep === 'verifying' ? 'Checking…' : 'Verify'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {otpStep === 'verified' && (
                  <p className="verified-note">
                    <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                    <span>Email verified</span>
                  </p>
                )}

                {!isTokenPack && <div className="field">
                  <span>
                    {isPaidPlan ? '2. Referral or discount code' : '2. Referral code'}{' '}
                    <small>(optional, single code per checkout)</small>
                  </span>
                  <div className="inline-row">
                    <input
                      type="text"
                      aria-label="Discount or referral code"
                      placeholder={isPaidPlan ? 'e.g. ANAXLYP200 or 7F3A9C21' : 'e.g. 7F3A9C21'}
                      value={codeInput}
                      maxLength={32}
                      autoCapitalize="characters"
                      disabled={Boolean(appliedCode?.ok)}
                      onChange={(e) => {
                        const v = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
                        setCodeInput(v)
                        if (codeError) setCodeError(null)
                      }}
                    />
                    {appliedCode?.ok ? (
                      <button type="button" className="btn btn-ghost md" onClick={handleRemoveCode}>
                        <span>Remove</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost md"
                        disabled={codeBusy || !codeInput.trim()}
                        onClick={handleApplyCode}
                      >
                        <span>{codeBusy ? 'Checking…' : 'Apply'}</span>
                      </button>
                    )}
                  </div>
                  {appliedCode?.ok && appliedCode.label && (
                    <p className="blue-ok-note" style={{ fontSize: 13 }}>
                      <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                      <span>{appliedCode.label} applied{isPaidPlan && discountPaise > 0 ? ` (−${formatInr(discountPaise)})` : ''}.</span>
                    </p>
                  )}
                  {codeError && <p className="err">{codeError}</p>}
                </div>}

                {(isPaidPlan || isTokenPack) && (
                  <div className="summary-ledger">
                    <div>
                      <span>{isTokenPack ? `${tokenPack!.name} (${tokenPack!.tokens} tokens)` : crash ? `${chosen.name} (60-day course)` : `${chosen.name} (${cycle})`}</span>
                      <span>{formatInr(basePaise)}</span>
                    </div>
                    {discountPaise > 0 && appliedCode?.code && (
                      <div className="blue-ok-text">
                        <span>Code {appliedCode.code}</span>
                        <span>−{formatInr(discountPaise)}</span>
                      </div>
                    )}
                    <div className="summary-total">
                      <span>Total due today</span>
                      <span>{formatInr(displayFinalPaise)}</span>
                    </div>
                  </div>
                )}

                <p className="auth-sub consent" style={{ fontSize: 13 }}>
                  By continuing, you agree to our <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.
                </p>

                {seatMessage && <p role="status">{seatMessage}</p>}
                {errorMsg && <p className="err">{errorMsg}</p>}

                <button
                  type="submit"
                  className="btn btn-primary md enroll-submit-btn"
                  disabled={otpStep !== 'verified' || busyMode !== 'idle'}
                >
                  <span>
                    {checkingSeat ? (busyMode === 'reserving' ? 'Checking…' : 'Check my reserved seat') : busyMode === 'paying'
                      ? 'Opening Razorpay…'
                      : busyMode === 'verifying_payment'
                      ? 'Confirming subscription…'
                      : busyMode === 'reserving'
                      ? 'Reserving seat…'
                      : isTokenPack
                      ? `Pay ${formatInr(displayFinalPaise)} and add tokens`
                      : crash
                      ? `Pay ${formatInr(displayFinalPaise)} and enrol`
                      : isPaidPlan
                      ? `Pay ${formatInr(displayFinalPaise)} and activate seat`
                      : 'Join Free Waitlist'}
                  </span>
                </button>

                {isPaidPlan && !isTokenPack && (
                  <>
                    <div className="or-divider" aria-hidden="true">
                      <span>OR</span>
                    </div>
                    <button
                      type="button"
                      className="btn-dull"
                      disabled={otpStep !== 'verified' || busyMode !== 'idle'}
                      onClick={handleReserveOnly}
                    >
                      <span>Waitlist for free</span>
                    </button>
                  </>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
