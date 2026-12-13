-- The payment and return URL keep the original board. Only the country code
-- reported by the gateway is needed to credit a direct global bid locally.
alter table public.topten_bid_payments add column origin_country text
  check (origin_country is null or (board = 'GLOBAL' and origin_country in ('AL','DZ','AD','AG','AR','AM','AU','AT','AZ','BS','BH','BB','BE','BZ','BA','BW','BR','BN','BG','CV','CA','CL','CN','CO','CR','HR','CY','CZ','DK','DO','EC','EE','FI','FR','GE','DE','GR','GD','GY','HU','IS','ID','IE','IL','IT','JM','JP','KZ','KW','LV','LI','LT','LU','MY','MV','MT','MU','MX','MD','MC','ME','NR','NL','NZ','MK','NO','OM','PW','PA','PY','PE','PH','PL','PT','QA','RO','SM','SA','RS','SC','SG','SK','SI','ZA','KR','ES','KN','LC','VC','SE','CH','TH','TT','TR','UA','AE','GB','US','UY','VN')));

create or replace function public.tt_bid_totals(p_board text)
returns table(company text, domain text, cents bigint, reached_at timestamptz, country text)
language sql stable security invoker set search_path = '' as $$
  with payments as (
    select b.company, b.domain, b.cents, b.paid_at, b.session_id,
           coalesce(b.origin_country,b.board) as board,
           sum(b.cents) over (partition by b.domain, coalesce(b.origin_country,b.board)) as board_total
    from public.topten_bid_payments b
    where p_board = 'GLOBAL' or b.board = p_board or b.origin_country = p_board
  )
  select (array_agg(p.company order by p.paid_at, p.session_id))[1],
         p.domain, sum(p.cents), max(p.paid_at),
         -- Prefer the strongest national board for the flag. An unsupported origin uses the globe.
         coalesce((array_agg(p.board order by p.board_total desc, p.paid_at, p.session_id)
                   filter (where p.board <> 'GLOBAL'))[1], 'GLOBAL')
  from payments p
  group by p.domain
$$;
