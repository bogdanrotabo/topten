create or replace function public.topten_ranking(p_board text)
returns table(company text, domain text, cents bigint)
language sql stable security invoker set search_path = '' as $$
  select b.company, b.domain, b.cents
  from public.tt_bid_totals(p_board) b
  order by b.cents desc, b.reached_at, b.domain
  limit 100
$$;
