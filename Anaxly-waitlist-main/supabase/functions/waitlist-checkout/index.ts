// Supabase Edge Function: handles "One code, one use" validation, verified waitlist reservation,
// Razorpay order creation, payment signature verification, and immediate Brevo subscription confirmation email.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { createWaitlistOrderEmailStore, dispatchSubscriptionEmailIfNeeded, type WaitlistOrderDbLike } from '../_shared/brevo.ts'
import { json, withCors } from '../_shared/cors.ts'
import { clientIp, withinRateLimit } from '../_shared/rateLimit.ts'
import { hmacSha256Hex, timingSafeEqual, verifyVerificationToken } from '../_shared/crypto.ts'
import {
  REFERRAL_DISCOUNT_PERCENT,
  computeBaseAmountPaise,
  computeTokenPackAmountPaise,
  formatInrFromPaise,
  isBillingCycle,
  isCrashPlanId,
  isPaidPlanId,
  isPlanId,
  isTokenPackId,
  TOKEN_PACKS,
  minimumSafePlanAmountPaise,
  minimumSafeTokenPackPricePaise,
  type BillingCycle,
  type PlanId,
} from '../_shared/plans.ts'

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

const env = (k: string) => {
  const v = Deno.env.get(k)
  if (!v) throw new Error(`missing secret ${k}`)
  return v
}

type CodeResolution =
  | {
    ok: true
    code: string | null
    codeType: 'referral' | 'promo' | null
    discountPaise: number
    label: string | null
  }
  | {
    ok: false
    reason: string
    message: string
  }

async function resolveSingleCode(params: {
  db: SupabaseClient
  email: string
  plan: PlanId
  cycle: BillingCycle
  rawCode?: unknown
}): Promise<CodeResolution> {
  const code = typeof params.rawCode === 'string' ? params.rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') : ''
  if (!code) {
    return { ok: true, code: null, codeType: null, discountPaise: 0, label: null }
  }

  // Enforce "One code, one use": an email can only ever redeem one code across paid checkouts.
  if (params.email) {
    const { data: existingRedemption } = await params.db
      .from('waitlist_code_redemptions')
      .select('code')
      .eq('email', params.email)
      .maybeSingle()

    if (existingRedemption) {
      return {
        ok: false,
        reason: 'already_redeemed',
        message: `You already redeemed code ${existingRedemption.code}. Only one code can be used per account.`,
      }
    }
  }

  const basePaise = params.plan === 'free' ? 0 : computeBaseAmountPaise(params.plan, params.cycle)

  // 1. Check promo / discount codes first
  const { data: promo } = await params.db
    .from('waitlist_promo_codes')
    .select('*')
    .eq('code', code)
    .maybeSingle()

  if (promo) {
    if (params.plan === 'free') {
      return {
        ok: false,
        reason: 'paid_plan_only',
        message: 'Discount codes apply to paid plans only. You can still apply a friend\'s referral code.',
      }
    }
    if (!promo.active) {
      return { ok: false, reason: 'inactive_code', message: 'This discount code is no longer active.' }
    }
    if (promo.expires_at && new Date(promo.expires_at).getTime() <= Date.now()) {
      return { ok: false, reason: 'expired_code', message: 'This discount code has expired.' }
    }
    if (promo.shared_pool_id) {
      const { data: pool } = await params.db
        .from('waitlist_promo_pools')
        .select('id, max_uses, uses_count')
        .eq('id', promo.shared_pool_id)
        .maybeSingle()
      if (pool) {
        const { data: poolCodes } = await params.db
          .from('waitlist_promo_codes')
          .select('code')
          .eq('shared_pool_id', promo.shared_pool_id)
        const codeList = (poolCodes ?? []).map((r: { code: string }) => r.code)
        const { count: poolPending } = codeList.length > 0
          ? await params.db
              .from('waitlist_subscriptions')
              .select('id', { count: 'exact', head: true })
              .in('applied_code', codeList)
              .eq('applied_code_type', 'promo')
              .in('status', ['pending_payment'])
              .gt('created_at', new Date(Date.now() - 30 * 60 * 1000).toISOString())
          : { count: 0 }
        if (pool.uses_count + (poolPending ?? 0) >= pool.max_uses) {
          return {
            ok: false,
            reason: 'exhausted_code',
            message: 'All 20 launch coupon spots have been claimed — this code has expired.',
          }
        }
      }
    }

    if ((promo.is_single_use && promo.uses_count >= 1) || (promo.max_uses !== null && promo.uses_count >= promo.max_uses)) {
      return { ok: false, reason: 'single_use_exhausted', message: 'This single-use code has already been redeemed.' }
    }
    // Prevent concurrent checkouts by different emails from grabbing the last slot of a capped/single-use code.
    const effectiveMax = promo.is_single_use ? 1 : promo.max_uses
    if (effectiveMax !== null) {
      const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString()
      let pendingQuery = params.db
        .from('waitlist_orders')
        .select('id', { count: 'exact', head: true })
        .eq('applied_code', code)
        .eq('applied_code_type', 'promo')
        .eq('status', 'created')
        .gte('created_at', fifteenMinsAgo)
      if (params.email) {
        pendingQuery = pendingQuery.neq('email', params.email)
      }
      const { count: pendingCount } = await pendingQuery
      if (promo.uses_count + (pendingCount ?? 0) >= effectiveMax) {
        return {
          ok: false,
          reason: 'single_use_reserved',
          message: 'This single-use code is currently reserved in another active checkout. Please try again in a few minutes.',
        }
      }
    }
    if (Array.isArray(promo.applicable_plans) && promo.applicable_plans.length > 0 && !promo.applicable_plans.includes(params.plan)) {
      return { ok: false, reason: 'plan_ineligible', message: 'This code does not apply to the selected plan.' }
    }
    if (basePaise < (promo.min_amount_paise ?? 0)) {
      return {
        ok: false,
        reason: 'min_amount',
        message: `This code requires a minimum order of ${formatInrFromPaise(promo.min_amount_paise)}.`,
      }
    }

    let discountPaise = 0
    let label = ''
    if (promo.discount_type === 'percent') {
      discountPaise = Math.round((basePaise * promo.discount_value) / 100)
      label = `${promo.discount_value}% off (${code})`
    } else {
      discountPaise = Math.min(basePaise, promo.discount_value * 100)
      label = `${formatInrFromPaise(promo.discount_value * 100)} off (${code})`
    }
    discountPaise = Math.min(discountPaise, basePaise)
    if (params.plan !== 'free' && !isCrashPlanId(params.plan)) {
      const safeDiscount = Math.max(0, basePaise - minimumSafePlanAmountPaise(params.plan, params.cycle))
      if (discountPaise > safeDiscount) {
        discountPaise = safeDiscount
        label = `${formatInrFromPaise(discountPaise)} off (${code}; margin-safe amount)`
      }
    }

    return { ok: true, code, codeType: 'promo', discountPaise, label }
  }

  // 2. Otherwise check referral codes on waitlist
  const { data: refRow } = await params.db
    .from('waitlist')
    .select('email, referral_code')
    .eq('referral_code', code)
    .maybeSingle()

  if (!refRow) {
    return { ok: false, reason: 'invalid_code', message: 'That referral or discount code is not valid.' }
  }
  if (params.email && refRow.email === params.email) {
    return { ok: false, reason: 'self_referral', message: 'You cannot use your own referral code.' }
  }

  let discountPaise = Math.round((basePaise * REFERRAL_DISCOUNT_PERCENT) / 100)
  if (params.plan !== 'free' && !isCrashPlanId(params.plan)) {
    const safeDiscount = Math.max(0, basePaise - minimumSafePlanAmountPaise(params.plan, params.cycle))
    if (discountPaise > safeDiscount) discountPaise = safeDiscount
  }
  return {
    ok: true,
    code,
    codeType: 'referral',
    discountPaise,
    label: `${formatInrFromPaise(discountPaise)} referral discount (${code}${discountPaise < Math.round((basePaise * REFERRAL_DISCOUNT_PERCENT) / 100) ? '; margin-safe amount' : ''})`,
  }
}

async function sendSubscriptionEmail(
  db: SupabaseClient,
  rpcResult: Record<string, unknown>,
  orderId: string,
): Promise<boolean> {
  return dispatchSubscriptionEmailIfNeeded(
    createWaitlistOrderEmailStore(db as unknown as WaitlistOrderDbLike),
    rpcResult,
    orderId,
  )
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)

  const body = await req.json().catch(() => ({}))
  const action = body?.action
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''

  const secret = env('WAITLIST_FUNCTION_SECRET')
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

  if (action === 'validate_code') {
    if (!isPlanId(body?.plan) || !isBillingCycle(body?.billingCycle)) {
      return json({ ok: false, reason: 'invalid_plan', message: 'Invalid plan or billing cycle.' }, 400)
    }
    if (email && !EMAIL_RE.test(email)) {
      return json({ ok: false, reason: 'invalid_email', message: 'Invalid email format.' }, 400)
    }
    if (!await withinRateLimit(`validate-code:ip:${clientIp(req)}`, 30, 3600, db)) {
      return json({ ok: false, reason: 'rate_limited', message: 'Too many attempts. Please try again later.' }, 429)
    }
    // Per-email checks (already-redeemed, self-referral) reveal account details, so they only run
    // for a caller who proved the email via OTP. create_order re-checks everything regardless.
    const emailVerified = email ? await verifyVerificationToken(secret, body?.verificationToken, email) : false
    const basePaise = body.plan === 'free' ? 0 : computeBaseAmountPaise(body.plan, body.billingCycle)
    const resolved = await resolveSingleCode({
      db,
      email: emailVerified ? email : '',
      plan: body.plan,
      cycle: body.billingCycle,
      rawCode: body?.code,
    })
    if (!resolved.ok) {
      return json({
        ok: false,
        reason: resolved.reason,
        message: resolved.message,
        baseAmountPaise: basePaise,
        discountPaise: 0,
        finalAmountPaise: basePaise,
      }, 200)
    }
    let finalPaise = Math.max(0, basePaise - resolved.discountPaise)
    if (finalPaise > 0 && finalPaise < 100) finalPaise = 100

    return json({
      ok: true,
      code: resolved.code,
      codeType: resolved.codeType,
      label: resolved.label,
      baseAmountPaise: basePaise,
      discountPaise: basePaise - finalPaise,
      finalAmountPaise: finalPaise,
    })
  }

  // All mutating actions require a valid OTP-verified email + token
  if (!EMAIL_RE.test(email)) {
    return json({ ok: false, error: 'invalid_email', message: 'Please enter a valid email address.' }, 400)
  }
  const verified = await verifyVerificationToken(secret, body?.verificationToken, email)
  if (!verified) {
    return json({ ok: false, error: 'email_not_verified', message: 'Please verify your email with the 6-digit OTP first.' }, 401)
  }

  if (action === 'check_reservation') {
    const { data, error } = await db.from('waitlist').select('plan, payment_status').eq('email', email).maybeSingle()
    if (error) return json({ ok: false, message: 'Unable to check your seat. Please try again.' }, 500)
    return json({ ok: true, message: data ? `Your seat is already reserved. Plan: ${data.plan}. Payment status: ${data.payment_status ?? 'unpaid'}.` : 'No reservation found for this verified email.' })
  }
  if (action === 'reserve_waitlist') {
    if (!isPlanId(body?.plan) || !isBillingCycle(body?.billingCycle)) {
      return json({ ok: false, error: 'invalid_plan', message: 'Invalid plan selection.' }, 400)
    }

    const { data: existing } = await db
      .from('waitlist')
      .select('id, payment_status, referral_code, referred_by')
      .eq('email', email)
      .maybeSingle()

    if (existing?.payment_status === 'paid') {
      return json({
        ok: false,
        error: 'already_paid',
        message: 'This email already has an active paid subscription.',
      }, 409)
    }

    if (existing) return json({ ok: false, error: 'already_reserved', message: 'Your seat is already reserved with this email.' }, 409)
    let referredBy: string | null = existing?.referred_by ?? null
    const rawCode = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : ''
    if (rawCode && referredBy && rawCode !== referredBy) {
      return json({
        ok: false,
        error: 'already_referred',
        message: `Referral code ${referredBy} is already linked to your email. Only one code can be used.`,
      }, 400)
    }
    if (rawCode && !referredBy) {
      const resolved = await resolveSingleCode({
        db,
        email,
        plan: body.plan,
        cycle: body.billingCycle,
        rawCode,
      })
      if (!resolved.ok) {
        return json({ ok: false, error: resolved.reason, message: resolved.message }, 400)
      }
      if (resolved.codeType === 'promo') {
        return json({
          ok: false,
          error: 'promo_checkout_only',
          message: 'Discount codes are applied at checkout. Clear the code to reserve without paying, or complete payment now.',
        }, 400)
      }
      if (resolved.codeType === 'referral') {
        referredBy = resolved.code
      }
    }

    const nowIso = new Date().toISOString()
    const { data: saved, error: upsertErr } = await db
      .from('waitlist')
      .upsert({
        email,
        plan: body.plan,
        billing_cycle: body.billingCycle,
        email_verified: true,
        email_verified_at: nowIso,
        referred_by: referredBy,
        updated_at: nowIso,
      }, { onConflict: 'email' })
      .select('referral_code')
      .single()

    if (upsertErr || !saved) {
      console.error('reserve_waitlist upsert failed:', upsertErr?.message)
      return json({ ok: false, error: 'server_error', message: 'Could not save your waitlist seat.' }, 500)
    }

    if (body.plan === 'free') {
      const { error: grantErr } = await db.rpc('grant_free_waitlist_tokens', { p_email: email })
      if (grantErr) {
        console.error('free token grant failed:', grantErr.message)
        return json({ ok: false, error: 'server_error', message: 'Your seat was saved, but the free trial could not be initialized. Please contact support.' }, 500)
      }
    }

    return json({ ok: true, referralCode: saved.referral_code })
  }

  if (action === 'create_token_pack_order') {
    if (!isTokenPackId(body?.packId)) {
      return json({ ok: false, error: 'invalid_token_pack', message: 'Choose a valid token pack.' }, 400)
    }
    const pack = TOKEN_PACKS[body.packId]
    const amountPaise = computeTokenPackAmountPaise(body.packId)
    if (amountPaise < minimumSafeTokenPackPricePaise(body.packId)) {
      return json({ ok: false, error: 'margin_floor', message: 'This token pack price is not currently available.' }, 500)
    }
    const rzpKeyId = env('RAZORPAY_KEY_ID')
    const rzpKeySecret = env('RAZORPAY_KEY_SECRET')
    const receipt = `anx_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${rzpKeyId}:${rzpKeySecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: { email, productType: 'token_pack', tokenPackId: body.packId, source: 'anaxly-waitlist' },
      }),
    })
    if (!rzpRes.ok) {
      console.error('Razorpay token pack order failed:', rzpRes.status, await rzpRes.text())
      return json({ ok: false, error: 'razorpay_order_failed', message: 'Could not initialize payment gateway. Please try again.' }, 502)
    }
    const rzpOrder = await rzpRes.json()
    const orderId = String(rzpOrder.id)
    const { error: insertErr } = await db.from('waitlist_orders').insert({
      order_id: orderId,
      email,
      product_type: 'token_pack',
      token_pack_id: body.packId,
      plan: null,
      billing_cycle: null,
      base_amount_paise: amountPaise,
      discount_paise: 0,
      final_amount_paise: amountPaise,
      currency: 'INR',
      status: 'created',
      metadata: { receipt },
    })
    if (insertErr) {
      console.error('token pack order insert failed:', insertErr.message)
      return json({ ok: false, error: 'server_error', message: 'Unable to record token pack order.' }, 500)
    }
    return json({ ok: true, orderId, amountPaise, currency: 'INR', keyId: rzpKeyId, packId: body.packId, tokens: pack.tokens })
  }

  if (action === 'create_order') {
    const needsStream = body?.plan === 'crash11' || body?.plan === 'crash12'
    if (needsStream && body?.stream !== 'science' && body?.stream !== 'commerce') {
      return json({ ok: false, error: 'invalid_stream', message: 'Choose your Science or Commerce stream.' }, 400)
    }
    const stream = needsStream ? body.stream : null
    if (!isPaidPlanId(body?.plan) || !isBillingCycle(body?.billingCycle)) {
      return json({ ok: false, error: 'invalid_plan', message: 'Choose a paid plan (Scholar, Topper Pro, Mastery, or a Crash Course).' }, 400)
    }

    const { data: existingWaitlist } = await db
      .from('waitlist')
      .select('payment_status, plan, billing_cycle, subscription_ends_at')
      .eq('email', email)
      .maybeSingle()

    if (isCrashPlanId(body.plan) && existingWaitlist?.subscription_ends_at
      && new Date(existingWaitlist.subscription_ends_at).getTime() > Date.now()) {
      return json({
        ok: false, error: 'active_plan_exists',
        message: 'Please wait until your current paid access ends before enrolling in a Crash Course.',
      }, 409)
    }

    if (!isCrashPlanId(body.plan) && existingWaitlist?.subscription_ends_at && new Date(existingWaitlist.subscription_ends_at).getTime() > Date.now()
      && (existingWaitlist.plan !== body.plan || existingWaitlist.billing_cycle !== body.billingCycle)) {
      return json({
        ok: false, error: 'active_plan_change_unavailable',
        message: 'Your current plan is still active. You can renew it now or change plans after it expires.',
      }, 409)
    }

    const basePaise = computeBaseAmountPaise(body.plan, body.billingCycle)
    if (!isCrashPlanId(body.plan) && basePaise < minimumSafePlanAmountPaise(body.plan, body.billingCycle)) {
      return json({ ok: false, error: 'margin_floor', message: 'This plan price is not currently available.' }, 500)
    }
    const resolved = await resolveSingleCode({
      db,
      email,
      plan: body.plan,
      cycle: body.billingCycle,
      rawCode: body?.code,
    })
    if (!resolved.ok) {
      return json({ ok: false, error: resolved.reason, message: resolved.message }, 400)
    }

    let finalPaise = Math.max(0, basePaise - resolved.discountPaise)
    if (finalPaise > 0 && finalPaise < 100) finalPaise = 100
    const discountPaise = basePaise - finalPaise

    // Handle 100% discount promo codes without invoking Razorpay
    if (finalPaise === 0) {
      const freeOrderId = `order_promo_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`
      const freePaymentId = `pay_promo_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`
      const { error: freeInsertErr } = await db.from('waitlist_orders').insert({
        order_id: freeOrderId,
        metadata: { stream },
        email,
        product_type: isCrashPlanId(body.plan) ? 'crash_course' : 'subscription',
        plan: body.plan,
        billing_cycle: body.billingCycle,
        base_amount_paise: basePaise,
        discount_paise: discountPaise,
        final_amount_paise: 0,
        currency: 'INR',
        applied_code: resolved.code,
        applied_code_type: resolved.codeType,
        status: 'created',
      })
      if (freeInsertErr) {
        console.error('free waitlist_orders insert failed:', freeInsertErr.message)
        return json({ ok: false, error: 'server_error', message: 'Unable to record order.' }, 500)
      }
      const { data: rpcData, error: rpcErr } = await db.rpc('complete_waitlist_payment', {
        p_order_id: freeOrderId,
        p_payment_id: freePaymentId,
        p_signature: null,
      })
      if (rpcErr?.message?.includes('promo_exhausted')) {
        await db.from('waitlist_orders').update({ status: 'failed' }).eq('order_id', freeOrderId).eq('status', 'created')
        return json({ ok: false, error: 'single_use_exhausted', message: 'This code has already been fully redeemed.' }, 409)
      }
      if (rpcErr || !rpcData?.ok) {
        return json({ ok: false, error: 'activation_failed', message: 'Failed to activate subscription.' }, 500)
      }
      const emailSent = await sendSubscriptionEmail(db, rpcData, freeOrderId)
      return json({
        ok: true,
        zeroPaymentCompleted: true,
        emailSent,
        subscription: {
          email,
          plan: body.plan,
          billingCycle: body.billingCycle,
          amountPaidPaise: 0,
          discountPaise,
          appliedCode: resolved.code,
          paymentId: freePaymentId,
          orderId: freeOrderId,
          referralCode: rpcData.referral_code,
          startsAt: rpcData.subscription_starts_at,
          endsAt: rpcData.subscription_ends_at,
        },
      })
    }

    const rzpKeyId = env('RAZORPAY_KEY_ID')
    const rzpKeySecret = env('RAZORPAY_KEY_SECRET')
    const receipt = `anx_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${rzpKeyId}:${rzpKeySecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: finalPaise,
        currency: 'INR',
        receipt,
        notes: {
          email,
          plan: body.plan,
          billingCycle: body.billingCycle,
          appliedCode: resolved.code ?? '',
          appliedCodeType: resolved.codeType ?? '',
          source: 'anaxly-waitlist',
        },
      }),
    })

    if (!rzpRes.ok) {
      const errText = await rzpRes.text()
      console.error('Razorpay order creation failed:', rzpRes.status, errText)
      return json({ ok: false, error: 'razorpay_order_failed', message: 'Could not initialize payment gateway. Please try again.' }, 502)
    }

    const rzpOrder = await rzpRes.json()
    const orderId = String(rzpOrder.id)

    const { error: orderInsertErr } = await db.from('waitlist_orders').insert({
      order_id: orderId,
      email,
      product_type: isCrashPlanId(body.plan) ? 'crash_course' : 'subscription',
      plan: body.plan,
      billing_cycle: body.billingCycle,
      base_amount_paise: basePaise,
      discount_paise: discountPaise,
      final_amount_paise: finalPaise,
      currency: 'INR',
      applied_code: resolved.code,
      applied_code_type: resolved.codeType,
      status: 'created',
      metadata: { receipt, stream },
    })

    if (orderInsertErr) {
      console.error('waitlist_orders insert failed:', orderInsertErr.message)
      return json({ ok: false, error: 'server_error', message: 'Unable to record payment order.' }, 500)
    }

    return json({
      ok: true,
      orderId,
      amountPaise: finalPaise,
      baseAmountPaise: basePaise,
      discountPaise,
      currency: 'INR',
      keyId: rzpKeyId,
      appliedCode: resolved.code,
      appliedCodeType: resolved.codeType,
    })
  }

  if (action === 'verify_payment') {
    const orderId = typeof body?.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : ''
    const paymentId = typeof body?.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : ''
    const signature = typeof body?.razorpay_signature === 'string' ? body.razorpay_signature.trim() : ''

    if (!orderId || !paymentId || !signature) {
      return json({ ok: false, error: 'missing_payment_fields', message: 'Incomplete Razorpay payment response.' }, 400)
    }

    const rzpKeySecret = env('RAZORPAY_KEY_SECRET')
    const expectedSig = await hmacSha256Hex(rzpKeySecret, `${orderId}|${paymentId}`)
    if (!timingSafeEqual(expectedSig, signature)) {
      return json({ ok: false, error: 'invalid_signature', message: 'Payment signature verification failed.' }, 400)
    }

    const { data: orderRow, error: orderErr } = await db
      .from('waitlist_orders')
      .select('email, product_type, token_pack_id, final_amount_paise')
      .eq('order_id', orderId)
      .maybeSingle()

    if (orderErr || !orderRow || orderRow.email !== email) {
      return json({ ok: false, error: 'order_not_found', message: 'Payment order not found for this email.' }, 404)
    }

    const paymentRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${btoa(`${env('RAZORPAY_KEY_ID')}:${rzpKeySecret}`)}` },
    })
    if (!paymentRes.ok) {
      console.error('Razorpay payment fetch failed:', paymentRes.status, await paymentRes.text())
      return json({ ok: false, error: 'payment_status_unavailable', message: 'Could not confirm payment status yet. Please retry in a moment.' }, 502)
    }
    const paymentEntity = await paymentRes.json()
    if (paymentEntity.id !== paymentId || paymentEntity.order_id !== orderId || paymentEntity.status !== 'captured'
      || paymentEntity.captured !== true || paymentEntity.amount !== orderRow.final_amount_paise || paymentEntity.currency !== 'INR') {
      return json({ ok: false, error: 'payment_not_captured', message: 'Payment is not captured for the expected amount yet. Please retry shortly.' }, 409)
    }

    const { data: rpcData, error: rpcErr } = await db.rpc('complete_waitlist_payment', {
      p_order_id: orderId,
      p_payment_id: paymentId,
      p_signature: signature,
    })

    if (rpcErr || !rpcData?.ok) {
      console.error('complete_waitlist_payment failed:', rpcErr?.message, rpcData)
      return json({ ok: false, error: 'activation_failed', message: 'Payment succeeded but subscription activation failed. Contact support@anaxly.in.' }, 500)
    }

    if (orderRow.product_type === 'token_pack') {
      const pack = isTokenPackId(orderRow.token_pack_id) ? TOKEN_PACKS[orderRow.token_pack_id] : null
      if (!pack) return json({ ok: false, error: 'invalid_token_pack', message: 'Token pack is unavailable.' }, 500)
      return json({
        ok: true,
        tokenPack: {
          email,
          packId: orderRow.token_pack_id,
          packName: pack.name,
          tokensGranted: Number(rpcData.tokens_granted ?? pack.tokens),
          paymentId: String(rpcData.payment_id ?? paymentId),
          orderId,
        },
      })
    }

    const emailSent = await sendSubscriptionEmail(db, rpcData, orderId)

    return json({
      ok: true,
      emailSent,
      subscription: {
        email: rpcData.email,
        plan: rpcData.plan,
        billingCycle: rpcData.billing_cycle,
        amountPaidPaise: rpcData.amount_paid_paise,
        discountPaise: rpcData.discount_paise,
        appliedCode: rpcData.applied_code,
        paymentId: rpcData.payment_id,
        orderId,
        referralCode: rpcData.referral_code,
        startsAt: rpcData.subscription_starts_at,
        endsAt: rpcData.subscription_ends_at,
      },
    })
  }

  return json({ ok: false, error: 'invalid_action' }, 400)
}))
