-- Active subscriptions lead every board. Remaining domains follow the full bid ranking.
create function public.tt_promotion_band(p_board text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with promoted as materialized (
    select public.tt_promotion_list() as items
  ), bids as (
    select b.domain, (array_agg(b.company order by b.paid_at, b.session_id))[1] as company,
           sum(b.cents) as total, max(b.paid_at) as reached_at
    from public.topten_bid_payments b
    where b.board = p_board
    group by b.domain
  )
  select (select items from promoted) || coalesce(jsonb_agg(
    jsonb_build_object('company', b.company, 'domain', b.domain, 'country', p_board)
    order by b.total desc, b.reached_at, b.domain
  ), '[]'::jsonb)
  from bids b
  where not exists (
    select from promoted p, jsonb_array_elements(p.items) as ad(item)
    where ad.item->>'domain' = b.domain
  )
$$;
revoke execute on function public.tt_promotion_band(text) from public, anon, authenticated, service_role;
grant execute on function public.tt_promotion_band(text) to service_role;
