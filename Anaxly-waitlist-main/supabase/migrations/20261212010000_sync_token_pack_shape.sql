-- Sync waitlist_orders product-shape validation with the token pack IDs already sold in production.
--
-- Root cause of the 23514 deploy failure: 20261129010000_pricing_wallets.sql (still replayed by CI)
-- re-adds waitlist_orders_product_shape_check allowing only the four legacy pack IDs, while live
-- orders already use starter_25, booster_60, sprint_150 and vault_350. This forward migration is the
-- single source of truth for the current allowed pack IDs. It never edits or deletes order rows.

do $$
declare
  v_bad integer;
  v_sample text;
begin
  select count(*),
         string_agg(order_id || ' [' || coalesce(product_type, 'null') || '/' || coalesce(plan, 'null') || '/' ||
                    coalesce(billing_cycle, 'null') || '/' || coalesce(token_pack_id, 'null') || ']', ', ')
    into v_bad, v_sample
  from (
    select order_id, product_type, plan, billing_cycle, token_pack_id
    from public.waitlist_orders
    where not (
      (product_type = 'subscription' and plan in ('scholar', 'topper', 'mastery') and billing_cycle in ('monthly', 'annual') and token_pack_id is null)
      or (product_type = 'crash_course' and plan in ('crash9', 'crash10', 'crash11', 'crash12') and billing_cycle in ('monthly', 'annual') and token_pack_id is null)
      or (product_type = 'token_pack' and plan is null and billing_cycle is null
          and token_pack_id in ('quick_doubt', 'chapter_finisher', 'exam_sprint', 'board_topper_vault',
                                'starter_25', 'booster_60', 'sprint_150', 'vault_350'))
    )
    limit 20
  ) offenders;

  if v_bad > 0 then
    raise exception 'waitlist_orders has % row(s) outside the product shape (review against purchase records, do not delete): %', v_bad, v_sample;
  end if;

  alter table public.waitlist_orders drop constraint if exists waitlist_orders_product_shape_check;
  alter table public.waitlist_orders
    add constraint waitlist_orders_product_shape_check check (
      (product_type = 'subscription' and plan in ('scholar', 'topper', 'mastery') and billing_cycle in ('monthly', 'annual') and token_pack_id is null)
      or
      (product_type = 'crash_course' and plan in ('crash9', 'crash10', 'crash11', 'crash12') and billing_cycle in ('monthly', 'annual') and token_pack_id is null)
      or
      (product_type = 'token_pack' and plan is null and billing_cycle is null
        and token_pack_id in ('quick_doubt', 'chapter_finisher', 'exam_sprint', 'board_topper_vault',
                              'starter_25', 'booster_60', 'sprint_150', 'vault_350'))
    );
end $$;

-- Grants also gained source types in production (crash_course, admin_grant) that the first migration never declared.
do $$
begin
  alter table public.waitlist_token_grants drop constraint if exists waitlist_token_grants_source_type_check;
  alter table public.waitlist_token_grants
    add constraint waitlist_token_grants_source_type_check
    check (source_type in ('free_trial', 'subscription', 'token_pack', 'crash_course', 'admin_grant'));
end $$;
