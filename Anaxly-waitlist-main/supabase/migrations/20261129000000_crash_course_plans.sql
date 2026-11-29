-- Allow one-time Crash Course plans (one per class) on the waitlist and payment orders.
alter table public.waitlist drop constraint if exists waitlist_plan_check;
alter table public.waitlist add constraint waitlist_plan_check
  check (plan in ('free', 'scholar', 'topper', 'mastery', 'crash9', 'crash10', 'crash11', 'crash12'));

alter table public.waitlist_orders drop constraint if exists waitlist_orders_plan_check;
alter table public.waitlist_orders add constraint waitlist_orders_plan_check
  check (plan in ('scholar', 'topper', 'mastery', 'crash9', 'crash10', 'crash11', 'crash12'));
