-- A payment stays on its original board. Global reads each confirmed session once.
-- Both the Top 10 and the unbounded banner use the same domain totals.
create function public.tt_bid_totals(p_board text)
returns table(company text, domain text, cents bigint, reached_at timestamptz, country text)
language sql stable security invoker set search_path = '' as $$
  with payments as (
    select b.*, sum(b.cents) over (partition by b.domain, b.board) as board_total
    from public.topten_bid_payments b
    where p_board = 'GLOBAL' or b.board = p_board
  )
  select (array_agg(p.company order by p.paid_at, p.session_id))[1],
         p.domain, sum(p.cents), max(p.paid_at),
         -- Prefer the strongest national board for the flag. A global-only bid has no country.
         coalesce((array_agg(p.board order by p.board_total desc, p.paid_at, p.session_id)
                   filter (where p.board <> 'GLOBAL'))[1], 'GLOBAL')
  from payments p
  group by p.domain
$$;
revoke execute on function public.tt_bid_totals(text) from public, anon, authenticated;
grant execute on function public.tt_bid_totals(text) to service_role;

create or replace function public.topten_ranking(p_board text)
returns table(company text, domain text, cents bigint)
language sql stable security invoker set search_path = '' as $$
  select b.company, b.domain, b.cents
  from public.tt_bid_totals(p_board) b
  order by b.cents desc, b.reached_at, b.domain
  limit 10
$$;

create or replace function public.tt_promotion_band(p_board text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with promoted as materialized (
    select public.tt_promotion_list() as items
  )
  select (select items from promoted) || coalesce(jsonb_agg(
    jsonb_build_object('company', b.company, 'domain', b.domain, 'country', b.country)
    order by b.cents desc, b.reached_at, b.domain
  ), '[]'::jsonb)
  from public.tt_bid_totals(p_board) b
  where not exists (
    select from promoted p, jsonb_array_elements(p.items) as ad(item)
    where ad.item->>'domain' = b.domain
  )
$$;
