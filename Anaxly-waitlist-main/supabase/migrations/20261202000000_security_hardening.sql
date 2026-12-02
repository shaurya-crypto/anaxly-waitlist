-- Security hardening: fixed-window rate limiting for public edge functions.

create table if not exists public.edge_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

alter table public.edge_rate_limits enable row level security;
revoke all on public.edge_rate_limits from public, anon, authenticated;

-- Atomically records one hit for p_bucket in the current window and reports whether it is within p_limit.
create or replace function public.edge_rate_limit_hit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.edge_rate_limits(bucket, window_start, hits)
  values (p_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = public.edge_rate_limits.hits + 1
  returning hits into v_hits;

  -- Opportunistic cleanup of stale windows.
  if random() < 0.01 then
    delete from public.edge_rate_limits where window_start < now() - interval '1 day';
  end if;

  return v_hits <= p_limit;
end;
$$;

revoke all on function public.edge_rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.edge_rate_limit_hit(text, integer, integer) to service_role;

-- Refuse to activate a zero-amount (100% promo) order when the promo code has no uses left,
-- so concurrent free checkouts cannot exceed a single-use or capped code. Paid orders keep the
-- existing behaviour (the customer has already paid; the order is only flagged).
create or replace function public.complete_waitlist_payment(
  p_order_id text,
  p_payment_id text,
  p_signature text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.waitlist_orders%rowtype;
  v_waitlist public.waitlist%rowtype;
  v_ref_exists boolean := false;
  v_promo_updated text;
  v_sub_start timestamptz;
  v_sub_end timestamptz;
  v_count integer;
  v_idx integer;
  v_grant_start timestamptz;
  v_grant_end timestamptz;
  v_grant_id uuid;
  v_tokens integer;
  v_pack_name text;
begin
  select * into v_order from public.waitlist_orders where order_id = p_order_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'order_not_found'); end if;

  if v_order.status = 'paid' then
    select * into v_waitlist from public.waitlist where email = v_order.email;
    if v_order.product_type = 'token_pack' then
      return jsonb_build_object('ok', true, 'already_paid', true, 'product_type', 'token_pack', 'email', v_order.email,
        'token_pack_id', v_order.token_pack_id, 'tokens_granted', case v_order.token_pack_id
          when 'quick_doubt' then 100 when 'chapter_finisher' then 250 when 'exam_sprint' then 600 else 1500 end,
        'payment_id', coalesce(v_order.razorpay_payment_id, p_payment_id), 'order_id', v_order.order_id);
    end if;
    return jsonb_build_object('ok', true, 'already_paid', true, 'product_type', v_order.product_type, 'email', v_order.email,
      'plan', v_order.plan, 'billing_cycle', v_order.billing_cycle, 'amount_paid_paise', v_order.final_amount_paise,
      'discount_paise', v_order.discount_paise, 'applied_code', v_order.applied_code,
      'applied_code_type', v_order.applied_code_type,
      'payment_id', coalesce(v_order.razorpay_payment_id, p_payment_id), 'order_id', v_order.order_id,
      'referral_code', v_waitlist.referral_code, 'subscription_starts_at', v_waitlist.subscription_starts_at,
      'subscription_ends_at', v_waitlist.subscription_ends_at,
      'subscription_email_sent_at', v_waitlist.subscription_email_sent_at);
  end if;

  if v_order.product_type = 'token_pack' then
    v_tokens := case v_order.token_pack_id when 'quick_doubt' then 100 when 'chapter_finisher' then 250 when 'exam_sprint' then 600 else 1500 end;
    v_pack_name := case v_order.token_pack_id when 'quick_doubt' then 'Quick Doubt Pack'
      when 'chapter_finisher' then 'Chapter Finisher Pack' when 'exam_sprint' then 'Exam Sprint Pack' else 'Board Topper Vault' end;
    insert into public.waitlist_token_grants(email, source_type, source_key, source_order_id, token_pack_id,
      tokens_total, tokens_remaining, status)
    values (v_order.email, 'token_pack', 'order:' || v_order.order_id, v_order.order_id, v_order.token_pack_id,
      v_tokens, v_tokens, 'available') returning id into v_grant_id;
    insert into public.waitlist_token_transactions(email, grant_id, transaction_type, token_delta, idempotency_key, metadata)
    values (v_order.email, v_grant_id, 'grant', v_tokens, 'order:' || v_order.order_id || ':grant', jsonb_build_object('pack_id', v_order.token_pack_id))
    on conflict (idempotency_key) do nothing;
    update public.waitlist_orders set status = 'paid', razorpay_payment_id = p_payment_id,
      razorpay_signature = coalesce(p_signature, razorpay_signature), paid_at = now(), updated_at = now()
      where id = v_order.id;
    return jsonb_build_object('ok', true, 'already_paid', false, 'product_type', 'token_pack', 'email', v_order.email,
      'token_pack_id', v_order.token_pack_id, 'pack_name', v_pack_name, 'tokens_granted', v_tokens,
      'payment_id', p_payment_id, 'order_id', v_order.order_id, 'amount_paid_paise', v_order.final_amount_paise);
  end if;

  -- Serialize a user's renewals so early payments extend the current end date without losing a grant.
  perform pg_advisory_xact_lock(hashtextextended(v_order.email, 0));
  select * into v_waitlist from public.waitlist where email = v_order.email for update;
  if v_order.product_type = 'subscription' and found and v_waitlist.subscription_ends_at > now()
    and (v_waitlist.plan <> v_order.plan or v_waitlist.billing_cycle <> v_order.billing_cycle) then
    return jsonb_build_object('ok', false, 'error', 'active_plan_change_unavailable');
  end if;

  if v_order.applied_code is not null then
    insert into public.waitlist_code_redemptions(email, code, code_type, order_id, discount_paise)
    values (v_order.email, v_order.applied_code, v_order.applied_code_type, v_order.order_id, v_order.discount_paise)
    on conflict (email) do nothing;
    if v_order.applied_code_type = 'promo' then
      update public.waitlist_promo_codes set uses_count = uses_count + 1
      where code = v_order.applied_code and active = true and (expires_at is null or expires_at > now())
        and (max_uses is null or uses_count < max_uses) and (not is_single_use or uses_count = 0)
      returning code into v_promo_updated;
      if v_promo_updated is null and v_order.final_amount_paise = 0 then
        -- Rolls back the whole call (including the redemption row): a free order needs a live promo use.
        raise exception 'promo_exhausted' using errcode = 'P0001';
      elsif v_promo_updated is null then
        update public.waitlist_orders set metadata = metadata || '{"promo_race_exhausted":true}'::jsonb where id = v_order.id;
      end if;
    elsif v_order.applied_code_type = 'referral' then
      select exists(select 1 from public.waitlist where referral_code = v_order.applied_code) into v_ref_exists;
    end if;
  end if;

  v_sub_start := greatest(now(), coalesce(v_waitlist.subscription_ends_at, now()));
  v_sub_end := case
    when v_order.product_type = 'crash_course' then v_sub_start + interval '60 days'
    when v_order.billing_cycle = 'annual' then v_sub_start + interval '1 year'
    else v_sub_start + interval '1 month'
  end;
  update public.waitlist_orders set status = 'paid', razorpay_payment_id = p_payment_id,
    razorpay_signature = coalesce(p_signature, razorpay_signature), paid_at = now(), updated_at = now()
    where id = v_order.id;

  insert into public.waitlist(email, plan, billing_cycle, email_verified, email_verified_at, approved, payment_status,
    paid_at, amount_paid_paise, currency, applied_code, applied_code_type, discount_paise, referred_by,
    razorpay_order_id, razorpay_payment_id, subscription_starts_at, subscription_ends_at)
  values (v_order.email, v_order.plan, v_order.billing_cycle, true, now(), true, 'paid', now(),
    v_order.final_amount_paise, v_order.currency, v_order.applied_code, v_order.applied_code_type,
    v_order.discount_paise,
    case when v_order.applied_code_type = 'referral' and v_ref_exists then v_order.applied_code else null end,
    v_order.order_id, p_payment_id, v_sub_start, v_sub_end)
  on conflict (email) do update set plan = excluded.plan, billing_cycle = excluded.billing_cycle,
    email_verified = true, email_verified_at = coalesce(public.waitlist.email_verified_at, now()), approved = true,
    payment_status = 'paid', paid_at = now(), amount_paid_paise = excluded.amount_paid_paise,
    currency = excluded.currency, applied_code = coalesce(public.waitlist.applied_code, excluded.applied_code),
    applied_code_type = coalesce(public.waitlist.applied_code_type, excluded.applied_code_type),
    discount_paise = excluded.discount_paise,
    subscription_email_sent_at = null,
    referred_by = case when v_order.applied_code_type = 'referral' and v_ref_exists then v_order.applied_code
      when v_order.applied_code_type = 'promo' then null else public.waitlist.referred_by end,
    razorpay_order_id = excluded.razorpay_order_id, razorpay_payment_id = excluded.razorpay_payment_id,
    subscription_starts_at = excluded.subscription_starts_at, subscription_ends_at = excluded.subscription_ends_at,
    updated_at = now()
  returning * into v_waitlist;

  if v_order.product_type = 'subscription' then
    v_count := case when v_order.billing_cycle = 'annual' then 12 else 1 end;
    for v_idx in 0..(v_count - 1) loop
      v_grant_start := v_sub_start + make_interval(months => v_idx);
      v_grant_end := v_sub_start + make_interval(months => v_idx + 1);
      insert into public.waitlist_token_grants(email, source_type, source_key, source_order_id, plan,
        tokens_total, tokens_remaining, available_at, expires_at, status, period_index)
      values (v_order.email, 'subscription', 'order:' || v_order.order_id || ':month:' || v_idx,
        v_order.order_id, v_order.plan, case v_order.plan when 'scholar' then 300 when 'topper' then 500 else 790 end,
        case v_order.plan when 'scholar' then 300 when 'topper' then 500 else 790 end,
        v_grant_start, v_grant_end, case when v_grant_start <= now() then 'available' else 'scheduled' end, v_idx)
      on conflict (source_key) do nothing returning id into v_grant_id;
      if v_grant_id is not null and v_grant_start <= now() then
        insert into public.waitlist_token_transactions(email, grant_id, transaction_type, token_delta, idempotency_key, metadata)
        values (v_order.email, v_grant_id, 'grant', case v_order.plan when 'scholar' then 300 when 'topper' then 500 else 790 end,
          'order:' || v_order.order_id || ':month:' || v_idx || ':grant', jsonb_build_object('plan', v_order.plan))
        on conflict (idempotency_key) do nothing;
        perform public.add_waitlist_plan_entitlements(v_order.email, v_order.plan,
          'order:' || v_order.order_id || ':month:' || v_idx, v_order.order_id, v_grant_start, v_grant_end);
      end if;
      v_grant_id := null;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'already_paid', false, 'product_type', v_order.product_type,
    'email', v_waitlist.email, 'plan', v_waitlist.plan, 'billing_cycle', v_waitlist.billing_cycle,
    'amount_paid_paise', v_order.final_amount_paise, 'discount_paise', v_order.discount_paise,
    'applied_code', v_order.applied_code, 'applied_code_type', v_order.applied_code_type,
    'payment_id', p_payment_id, 'order_id', v_order.order_id, 'referral_code', v_waitlist.referral_code,
    'subscription_starts_at', v_waitlist.subscription_starts_at, 'subscription_ends_at', v_waitlist.subscription_ends_at,
    'subscription_email_sent_at', v_waitlist.subscription_email_sent_at,
    'tokens_granted', case when v_order.product_type = 'subscription' and v_sub_start <= now()
      then case v_order.plan when 'scholar' then 300 when 'topper' then 500 else 790 end else 0 end);
end;
$$;

revoke all on function public.complete_waitlist_payment(text, text, text) from public, anon, authenticated;
grant execute on function public.complete_waitlist_payment(text, text, text) to service_role;
