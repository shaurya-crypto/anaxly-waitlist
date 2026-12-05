-- Shared 20-customer launch coupon pool for ANAXLYP200, ANAXLYY500, and ANAXLYT800
create table if not exists public.waitlist_promo_pools (
  id text primary key,
  max_uses integer not null check (max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0),
  created_at timestamptz not null default now()
);

insert into public.waitlist_promo_pools (id, max_uses, uses_count)
values ('launch_20', 20, 0)
on conflict (id) do nothing;

alter table public.waitlist_promo_codes
  add column if not exists shared_pool_id text references public.waitlist_promo_pools(id);

insert into public.waitlist_promo_codes (
  code,
  discount_type,
  discount_value,
  max_uses,
  is_single_use,
  active,
  shared_pool_id
)
values
  ('ANAXLYP200', 'fixed', 200, 20, false, true, 'launch_20'),
  ('ANAXLYY500', 'fixed', 500, 20, false, true, 'launch_20'),
  ('ANAXLYT800', 'fixed', 800, 20, false, true, 'launch_20')
on conflict (code) do update
set
  discount_type = excluded.discount_type,
  discount_value = excluded.discount_value,
  max_uses = excluded.max_uses,
  is_single_use = false,
  shared_pool_id = 'launch_20';

-- Atomically enforce the combined 20-use cap whenever any pooled coupon is redeemed
create or replace function public.enforce_shared_promo_pool()
returns trigger
language plpgsql
security definer
as $$
declare
  updated_uses integer;
  pool_max integer;
begin
  if new.shared_pool_id is not null and new.uses_count > old.uses_count then
    update public.waitlist_promo_pools
    set uses_count = uses_count + (new.uses_count - old.uses_count)
    where id = new.shared_pool_id
      and uses_count + (new.uses_count - old.uses_count) <= max_uses
    returning uses_count, max_uses into updated_uses, pool_max;

    if not found then
      raise exception 'promo_exhausted';
    end if;

    if updated_uses >= pool_max then
      update public.waitlist_promo_codes
      set active = false
      where shared_pool_id = new.shared_pool_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_shared_promo_pool on public.waitlist_promo_codes;
create trigger trg_enforce_shared_promo_pool
  before update of uses_count on public.waitlist_promo_codes
  for each row
  execute function public.enforce_shared_promo_pool();
