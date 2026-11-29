import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import {
  PLANS as SHARED_PLANS,
  REFERRAL_DISCOUNT_PERCENT,
  computeBaseAmountPaise,
  formatInrFromPaise,
  estimateGrossMarginPercent,
  minimumSafePlanPricePaise,
  minimumSafeTokenPackPricePaise,
  PLAN_MARGIN_COSTS,
  TOKEN_PACKS as SHARED_TOKEN_PACKS,
} from '../supabase/functions/_shared/plans.ts'
import {
  generateOtp6,
  hmacSha256Hex,
  signVerificationToken,
  timingSafeEqual,
  verifyVerificationToken,
} from '../supabase/functions/_shared/crypto.ts'
import {
  buildSubscriptionConfirmationHtml,
  buildTokenPackConfirmationHtml,
  dispatchSubscriptionEmailIfNeeded,
  esc,
  parseSender,
  type EmailClaimStore,
} from '../supabase/functions/_shared/brevo.ts'
import {
  CRASH_COURSES as FRONTEND_CRASH_COURSES,
  PLANS as FRONTEND_PLANS,
  TOKEN_PACKS as FRONTEND_TOKEN_PACKS,
} from '../src/lib/plans.ts'

test('frontend and Edge Function plan prices and monthly token grants stay in exact parity', () => {
  for (const fp of FRONTEND_PLANS) {
    const sp = SHARED_PLANS[fp.id]
    assert.ok(sp, `missing plan ${fp.id} in shared plans`)
    assert.equal(fp.monthly, sp.monthly)
    assert.equal(fp.annual, sp.annual)
    assert.equal(fp.name, sp.name)
    assert.equal(fp.tokens, sp.tokens)
  }
  assert.equal(computeBaseAmountPaise('scholar', 'monthly'), 69900)
  assert.equal(computeBaseAmountPaise('scholar', 'annual'), 789600)
  assert.equal(computeBaseAmountPaise('topper', 'annual'), 1317600)
  assert.equal(computeBaseAmountPaise('mastery', 'annual'), 2109600)
  assert.equal(formatInrFromPaise(1317600), '₹13,176')
  assert.equal(REFERRAL_DISCOUNT_PERCENT, 10)
})

test('frontend and Edge Function token pack prices stay in exact parity', () => {
  for (const pack of FRONTEND_TOKEN_PACKS) {
    const shared = SHARED_TOKEN_PACKS[pack.id]
    assert.ok(shared, `missing token pack ${pack.id} in shared plans`)
    assert.equal(pack.name, shared.name)
    assert.equal(pack.price, shared.price)
    assert.equal(pack.tokens, shared.tokens)
  }
})

test('frontend and Edge Function crash-course prices stay in exact parity', () => {
  for (const course of FRONTEND_CRASH_COURSES) {
    const shared = SHARED_PLANS[course.id]
    assert.ok(shared, `missing crash course ${course.id} in shared plans`)
    assert.equal(shared.oneTime, course.price)
    assert.equal(computeBaseAmountPaise(course.id, 'annual'), course.price * 100)
  }
})

test('full-use plan and token-pack estimates stay above 70% gross margin', () => {
  const planPrices = { scholar: 658, topper: 1098, mastery: 1758 } as const
  for (const plan of Object.keys(planPrices) as (keyof typeof planPrices)[]) {
    const costs = PLAN_MARGIN_COSTS[plan]
    assert.ok(minimumSafePlanPricePaise(plan) < planPrices[plan] * 100)
    assert.ok(estimateGrossMarginPercent({ priceInr: planPrices[plan], ...costs }) > 70)
    const monthlyPrices = { scholar: 699, topper: 1199, mastery: 1899 } as const
    assert.ok(estimateGrossMarginPercent({ priceInr: monthlyPrices[plan], ...costs }) > 70)
  }

  for (const [packId, pack] of Object.entries(SHARED_TOKEN_PACKS)) {
    assert.ok(minimumSafeTokenPackPricePaise(packId as keyof typeof SHARED_TOKEN_PACKS) < pack.price * 100)
    assert.ok(estimateGrossMarginPercent({ priceInr: pack.price, aiCostInr: pack.tokens * 0.554, perkCostInr: 0 }) > 70)
  }
})

test('OTP generation and HMAC verification token enforce email & expiry', async () => {
  const otp = generateOtp6()
  assert.match(otp, /^\d{6}$/)

  const secret = 'test-waitlist-secret'
  const token = await signVerificationToken(secret, 'Student@Example.com')
  assert.equal(await verifyVerificationToken(secret, token, 'student@example.com'), true)
  assert.equal(await verifyVerificationToken(secret, token, 'other@example.com'), false)
  assert.equal(await verifyVerificationToken('wrong-secret', token, 'student@example.com'), false)
  assert.equal(await verifyVerificationToken(secret, `${token}x`, 'student@example.com'), false)

  const expired = await signVerificationToken(secret, 'student@example.com', -5)
  assert.equal(await verifyVerificationToken(secret, expired, 'student@example.com'), false)
})

test('hmacSha256Hex matches Node crypto Razorpay signature format', async () => {
  const secret = 'rzp_test_secret_123'
  const payload = 'order_12345|pay_67890'
  const got = await hmacSha256Hex(secret, payload)
  const expected = createHmac('sha256', secret).update(payload).digest('hex')
  assert.equal(got, expected)
  assert.equal(timingSafeEqual(got, expected), true)
  assert.equal(timingSafeEqual(got, `${expected.slice(0, -1)}0`), false)
})

test('email helpers escape HTML and build subscription confirmation', () => {
  assert.deepEqual(parseSender('Anaxly <support@anaxly.in>'), { name: 'Anaxly', email: 'support@anaxly.in' })
  assert.equal(esc('<script>alert("x")</script>'), '&#60;script&#62;alert(&#34;x&#34;)&#60;/script&#62;')

  const html = buildSubscriptionConfirmationHtml({
    email: 'student@example.com',
    plan: 'topper',
    billingCycle: 'annual',
    amountPaidPaise: 1302200,
    discountPaise: 15400,
    appliedCode: 'EARLY10',
    paymentId: 'pay_test123',
    orderId: 'order_test123',
    referralCode: 'AB12CD34',
    startsAt: '2026-11-28T00:00:00.000Z',
    endsAt: '2027-11-28T00:00:00.000Z',
  })
  assert.match(html, /Topper Pro/)
  assert.match(html, /EARLY10/)
  assert.match(html, /pay_test123/)
  assert.match(html, /order_test123/)
  assert.match(html, /AB12CD34/)
  assert.match(html, /https:\/\/www\.anaxly\.in\/\?ref=AB12CD34/)
  assert.match(html, /support@anaxly\.in/)
  assert.match(html, /does not auto-renew/)
  assert.match(html, /500/)

  const packHtml = buildTokenPackConfirmationHtml({
    email: 'student@example.com',
    packId: 'exam_sprint',
    amountPaidPaise: 122900,
    paymentId: 'pay_pack123',
    orderId: 'order_pack123',
  })
  assert.match(packHtml, /600 tokens/)
  assert.match(packHtml, /do not expire/)
  assert.match(packHtml, /pay_pack123/)
})

test('dispatchSubscriptionEmailIfNeeded prevents duplicate concurrent sends and releases on failure', async () => {
  let sentAt: string | null = null
  const store: EmailClaimStore = {
    async claim(_email, claimIso) {
      if (sentAt !== null) return false
      sentAt = claimIso
      return true
    },
    async release(_email, claimIso) {
      if (sentAt === claimIso) sentAt = null
    },
  }

  let fetchCalls = 0
  let failNextFetch = false
  const origFetch = globalThis.fetch
  const g = globalThis as Record<string, unknown>
  const origDeno = g.Deno

  const rpcPayload = {
    email: 'student@example.com',
    plan: 'topper',
    billing_cycle: 'annual',
    amount_paid_paise: 1302200,
    discount_paise: 15400,
    applied_code: 'EARLY10',
    payment_id: 'pay_test123',
    referral_code: 'AB12CD34',
    subscription_starts_at: '2026-11-28T00:00:00.000Z',
    subscription_ends_at: '2027-11-28T00:00:00.000Z',
    subscription_email_sent_at: null,
  }

  try {
    g.Deno = { env: { get: (k: string) => (k === 'BREVO_API_KEY' ? 'xkeysib-test' : undefined) } }
    globalThis.fetch = async () => {
      fetchCalls++
      if (failNextFetch) return new Response('err', { status: 500 })
      return new Response('{}', { status: 200 })
    }

    // 1. Failure releases claim lock
    failNextFetch = true
    assert.equal(await dispatchSubscriptionEmailIfNeeded(store, rpcPayload, 'order_123'), false)
    assert.equal(sentAt, null)
    assert.equal(fetchCalls, 1)

    // 2. Concurrent calls only send ONCE
    failNextFetch = false
    const [r1, r2, r3] = await Promise.all([
      dispatchSubscriptionEmailIfNeeded(store, rpcPayload, 'order_123'),
      dispatchSubscriptionEmailIfNeeded(store, rpcPayload, 'order_123'),
      dispatchSubscriptionEmailIfNeeded(store, rpcPayload, 'order_123'),
    ])
    assert.deepEqual([r1, r2, r3], [true, true, true])
    assert.equal(fetchCalls, 2)
    assert.ok(sentAt)

    // 3. Already sent in RPC payload returns true immediately without claiming
    assert.equal(
      await dispatchSubscriptionEmailIfNeeded(
        store,
        { ...rpcPayload, subscription_email_sent_at: '2026-11-28T00:00:00.000Z' },
        'order_123',
      ),
      true,
    )
    assert.equal(fetchCalls, 2)
  } finally {
    globalThis.fetch = origFetch
    if (origDeno === undefined) delete g.Deno
    else g.Deno = origDeno
  }
})
