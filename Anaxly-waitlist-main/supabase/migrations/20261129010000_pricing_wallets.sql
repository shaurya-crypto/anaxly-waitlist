-- Token wallet, usage entitlements, manual renewals, and token-pack orders.

alter table public.waitlist_orders
  alter column plan drop not null,
  alter column billing_cycle drop not null,
  add column if not exists product_type text not null default 'subscription',
  add column if not exists token_pack_id text,
  add column if not exists receipt_email_sent_at timestamptz;

-- Preserve the product identity for any Crash Course orders created before this wallet migration.
update public.waitlist_orders
set product_type = 'crash_course'
where plan in ('crash9', 'crash10', 'crash11', 'crash12') and product_type = 'subscription';

do $$
begin
  alter table public.waitlist_orders drop constraint if exists waitlist_orders_plan_check;
  alter table public.waitlist_orders drop constraint if exists waitlist_orders_billing_cycle_check;
  alter table public.waitlist_orders drop constraint if exists waitlist_orders_product_type_check;
  alter table public.waitlist_orders drop constraint if exists waitlist_orders_product_shape_check;
  alter table public.waitlist_orders
    add constraint waitlist_orders_product_type_check check (product_type in ('subscription', 'token_pack', 'crash_course')),
    add constraint waitlist_orders_product_shape_check check (
      (product_type = 'subscription' and plan in ('scholar', 'topper', 'mastery') and billing_cycle in ('monthly', 'annual') and token_pack_id is null)
      or
      (product_type = 'crash_course' and plan in ('crash9', 'crash10', 'crash11', 'crash12') and billing_cycle in ('monthly', 'annual') and token_pack_id is null)
      or
      (product_type = 'token_pack' and plan is null and billing_cycle is null and token_pack_id in ('quick_doubt', 'chapter_finisher', 'exam_sprint', 'board_topper_vault'))
    );
end $$;

create table if not exists public.waitlist_token_grants (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email)),
  source_type text not null check (source_type in ('free_trial', 'subscription', 'token_pack')),
  source_key text not null unique,
  source_order_id text references public.waitlist_orders(order_id) on delete restrict,
  plan text check (plan is null or plan in ('scholar', 'topper', 'mastery')),
  token_pack_id text,
  tokens_total integer not null check (tokens_total > 0),
  tokens_remaining integer not null check (tokens_remaining >= 0 and tokens_remaining <= tokens_total),
  available_at timestamptz not null default now(),
  expires_at timestamptz,
  status text not null check (status in ('scheduled', 'available', 'expired')),
  period_index integer,
  created_at timestamptz not null default now(),
  check (expires_at is null or expires_at > available_at)
);

create index if not exists waitlist_token_grants_wallet_idx
  on public.waitlist_token_grants(email, status, expires_at, available_at);
create index if not exists waitlist_token_grants_due_idx
  on public.waitlist_token_grants(status, available_at) where status = 'scheduled';

create table if not exists public.waitlist_token_transactions (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email)),
  grant_id uuid not null references public.waitlist_token_grants(id) on delete restrict,
  transaction_type text not null check (transaction_type in ('grant', 'expire', 'spend', 'refund')),
  token_delta integer not null check (token_delta <> 0),
  idempotency_key text not null unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists waitlist_token_transactions_email_idx
  on public.waitlist_token_transactions(email, created_at desc);

create table if not exists public.waitlist_entitlements (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email)),
  source_key text not null,
  source_order_id text references public.waitlist_orders(order_id) on delete restrict,
  feature_key text not null,
  quantity integer not null check (quantity >= 0),
  starts_at timestamptz not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (source_key, feature_key),
  check (expires_at is null or expires_at > starts_at)
);

create index if not exists waitlist_entitlements_email_idx
  on public.waitlist_entitlements(email, feature_key, starts_at, expires_at);

alter table public.waitlist_token_grants enable row level security;
alter table public.waitlist_token_transactions enable row level security;
alter table public.waitlist_entitlements enable row level security;
revoke all on public.waitlist_token_grants, public.waitlist_token_transactions, public.waitlist_entitlements from anon, authenticated;

create or replace function public.add_waitlist_plan_entitlements(
  p_email text,
  p_plan text,
  p_source_key text,
  p_order_id text,
  p_starts_at timestamptz,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entitlements jsonb;
  v_feature text;
  v_quantity integer;
begin
  v_entitlements := case p_plan
    when 'scholar' then '{"camera_minutes":15,"avatar_minutes":0,"flashcard_decks":3,"summaries":3,"pyq_questions":5,"mock_exams":0,"exam_blitz":0,"clean_pdf_exports":1,"all_board_access":0,"parent_reports":0}'::jsonb
    when 'topper' then '{"camera_minutes":30,"avatar_minutes":5,"flashcard_decks":5,"summaries":5,"pyq_questions":10,"mock_exams":0,"exam_blitz":1,"clean_pdf_exports":1,"all_board_access":0,"parent_reports":0}'::jsonb
    when 'mastery' then '{"camera_minutes":45,"avatar_minutes":0,"flashcard_decks":10,"summaries":10,"pyq_questions":20,"mock_exams":1,"exam_blitz":1,"clean_pdf_exports":1,"all_board_access":1,"parent_reports":1}'::jsonb
    else '{}'::jsonb
  end;

  for v_feature, v_quantity in select key, value::integer from jsonb_each_text(v_entitlements)
  loop
    insert into public.waitlist_entitlements(email, source_key, source_order_id, feature_key, quantity, starts_at, expires_at)
    values (lower(p_email), p_source_key, p_order_id, v_feature, v_quantity, p_starts_at, p_expires_at)
    on conflict (source_key, feature_key) do nothing;
  end loop;
end;
$$;

create or replace function public.process_waitlist_token_grants()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_processed integer := 0;
begin
  for v_row in
    select * from public.waitlist_token_grants
    where status = 'available' and expires_at is not null and expires_at <= now()
    for update skip locked
  loop
    if v_row.tokens_remaining > 0 then
      insert into public.waitlist_token_transactions(email, grant_id, transaction_type, token_delta, idempotency_key, metadata)
      values (v_row.email, v_row.id, 'expire', -v_row.tokens_remaining, v_row.source_key || ':expire', jsonb_build_object('expired_at', now()))
      on conflict (idempotency_key) do nothing;
    end if;
    update public.waitlist_token_grants set status = 'expired', tokens_remaining = 0 where id = v_row.id;
    v_processed := v_processed + 1;
  end loop;

  for v_row in
    select * from public.waitlist_token_grants
    where status = 'scheduled' and expires_at is not null and expires_at <= now()
    for update skip locked
  loop
    -- A delayed scheduler must not activate an allowance after its full period has passed.
    update public.waitlist_token_grants set status = 'expired', tokens_remaining = 0 where id = v_row.id;
    v_processed := v_processed + 1;
  end loop;

  for v_row in
    select * from public.waitlist_token_grants
    where status = 'scheduled' and available_at <= now() and (expires_at is null or expires_at > now())
    for update skip locked
  loop
    update public.waitlist_token_grants set status = 'available' where id = v_row.id;
    insert into public.waitlist_token_transactions(email, grant_id, transaction_type, token_delta, idempotency_key, metadata)
    values (v_row.email, v_row.id, 'grant', v_row.tokens_total, v_row.source_key || ':grant', jsonb_build_object('source_type', v_row.source_type))
    on conflict (idempotency_key) do nothing;
    if v_row.plan is not null and v_row.source_order_id is not null then
      perform public.add_waitlist_plan_entitlements(
        v_row.email, v_row.plan, v_row.source_key, v_row.source_order_id,
        v_row.available_at, v_row.expires_at
      );
    end if;
    v_processed := v_processed + 1;
  end loop;
  return v_processed;
end;
$$;

create or replace function public.grant_free_waitlist_tokens(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.waitlist_token_grants(email, source_type, source_key, tokens_total, tokens_remaining, status)
  values (lower(trim(p_email)), 'free_trial', 'free:' || lower(trim(p_email)), 50, 50, 'available')
  on conflict (source_key) do nothing
  returning id into v_id;
  if v_id is null then return false; end if;
  insert into public.waitlist_token_transactions(email, grant_id, transaction_type, token_delta, idempotency_key, metadata)
  values (lower(trim(p_email)), v_id, 'grant', 50, 'free:' || lower(trim(p_email)) || ':grant', '{"trial":true}'::jsonb)
  on conflict (idempotency_key) do nothing;
  insert into public.waitlist_entitlements(email, source_key, feature_key, quantity, starts_at)
  values
    (lower(trim(p_email)), 'free:' || lower(trim(p_email)), 'camera_demo_minutes', 3, now()),
    (lower(trim(p_email)), 'free:' || lower(trim(p_email)), 'flashcard_decks', 2, now()),
    (lower(trim(p_email)), 'free:' || lower(trim(p_email)), 'summaries', 2, now()),
    (lower(trim(p_email)), 'free:' || lower(trim(p_email)), 'pyq_previews', 3, now())
  on conflict (source_key, feature_key) do nothing;
  return true;
end;
$$;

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
      if v_promo_updated is null then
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

revoke all on function public.add_waitlist_plan_entitlements(text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.add_waitlist_plan_entitlements(text, text, text, text, timestamptz, timestamptz) to service_role;
revoke all on function public.process_waitlist_token_grants() from public, anon, authenticated;
grant execute on function public.process_waitlist_token_grants() to service_role;
revoke all on function public.grant_free_waitlist_tokens(text) from public, anon, authenticated;
grant execute on function public.grant_free_waitlist_tokens(text) to service_role;
revoke all on function public.complete_waitlist_payment(text, text, text) from public, anon, authenticated;
grant execute on function public.complete_waitlist_payment(text, text, text) to service_role;

-- Existing Free waitlist records receive the one-time trial balance during rollout.
do $$
declare
  v_email text;
begin
  for v_email in select email from public.waitlist where plan = 'free' and payment_status is distinct from 'paid'
  loop
    perform public.grant_free_waitlist_tokens(v_email);
  end loop;
end $$;

-- Supabase PostgreSQL runs this daily to activate annual monthly grants and expire unused monthly grants.
create extension if not exists pg_cron;
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname = 'waitlist-token-grants';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule('waitlist-token-grants', '5 0 * * *', 'select public.process_waitlist_token_grants();');
end $$;
