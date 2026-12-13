create table public.topten_bid_payments (
  session_id text primary key,
  request_id uuid not null unique,
  board text not null check (board in ('GLOBAL','AL','DZ','AD','AG','AR','AM','AU','AT','AZ','BS','BH','BB','BE','BZ','BA','BW','BR','BN','BG','CV','CA','CL','CN','CO','CR','HR','CY','CZ','DK','DO','EC','EE','FI','FR','GE','DE','GR','GD','GY','HU','IS','ID','IE','IL','IT','JM','JP','KZ','KW','LV','LI','LT','LU','MY','MV','MT','MU','MX','MD','MC','ME','NR','NL','NZ','MK','NO','OM','PW','PA','PY','PE','PH','PL','PT','QA','RO','SM','SA','RS','SC','SG','SK','SI','ZA','KR','ES','KN','LC','VC','SE','CH','TH','TT','TR','UA','AE','GB','US','UY','VN')),
  domain text not null check (length(domain) between 3 and 253),
  company text not null check (length(company) between 1 and 80),
  cents integer not null check (cents between 100 and 999900),
  paid_at timestamptz not null default now()
);
alter table public.topten_bid_payments enable row level security;
revoke all on public.topten_bid_payments from public, anon, authenticated;
grant select, insert on public.topten_bid_payments to service_role;
create index topten_board_domains on public.topten_bid_payments(board,domain,paid_at);
create function public.topten_ranking(p_board text)
returns table(company text, domain text, cents bigint)
language sql stable security invoker set search_path=''
as $$
  select (array_agg(b.company order by b.paid_at, b.session_id))[1], b.domain, sum(b.cents)
  from public.topten_bid_payments b where b.board = p_board
  group by b.domain order by sum(b.cents) desc, max(b.paid_at), b.domain
  limit 10;
$$;
revoke all on function public.topten_ranking(text) from public, anon, authenticated;
grant execute on function public.topten_ranking(text) to service_role;
