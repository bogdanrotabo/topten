-- The signed webhook validates the Stripe price, currency and subscription metadata.
-- Immutable receipts let replays and delayed notifications converge in any order.
create table public.tt_promotion_events (
  event_id text primary key check (event_id ~ '^evt_[A-Za-z0-9_-]{1,251}$'),
  subscription_id text not null check (subscription_id ~ '^sub_[A-Za-z0-9_-]{1,251}$'),
  action text not null,
  created_at bigint not null check (created_at between 1 and 253402300799),
  domain text,
  company text,
  country text,
  paid_until bigint,
  check (
    (action = 'ended' and paid_until is null) or
    (action = 'paid' and paid_until is not null and paid_until between 1 and 253402300799
      and domain is not null and length(domain) <= 253
      and domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$'
      and domain !~ '^www\.|\.(arpa|example|internal|invalid|lan|local|localhost|onion|test)$'
      and company is not null and length(company) between 1 and 80
      and company ~ '[^[:space:]]' and company !~ '[[:cntrl:]<>]'
      and country is not null and country in ('AL','DZ','AD','AG','AR','AM','AU','AT','AZ','BS','BH','BB','BE','BZ','BA','BW','BR','BN','BG','CV','CA','CL','CN','CO','CR','HR','CY','CZ','DK','DO','EC','EE','FI','FR','GE','DE','GR','GD','GY','HU','IS','ID','IE','IL','IT','JM','JP','KZ','KW','LV','LI','LT','LU','MY','MV','MT','MU','MX','MD','MC','ME','NR','NL','NZ','MK','NO','OM','PW','PA','PY','PE','PH','PL','PT','QA','RO','SM','SA','RS','SC','SG','SK','SI','ZA','KR','ES','KN','LC','VC','SE','CH','TH','TT','TR','UA','AE','GB','US','UY','VN'))
  )
);
alter table public.tt_promotion_events enable row level security;
revoke all on public.tt_promotion_events from public, anon, authenticated, service_role;
create index tt_promotion_paid_until on public.tt_promotion_events(paid_until) where action = 'paid';
create index tt_promotion_subscription on public.tt_promotion_events(subscription_id, action);

-- Each subscription contributes its longest unexpired term. Any deletion is final,
-- even when it was received before the first paid invoice for that subscription.
create view public.tt_active_promotions with (security_invoker = true) as
  select distinct on (p.subscription_id)
    p.subscription_id, p.domain, p.company, p.country, p.created_at, p.event_id
  from public.tt_promotion_events p
  where p.action = 'paid' and p.paid_until > floor(extract(epoch from now()))::bigint
    and not exists (
      select from public.tt_promotion_events e
      where e.subscription_id = p.subscription_id and e.action = 'ended'
    )
  order by p.subscription_id, p.paid_until desc, p.created_at desc, p.event_id desc;
revoke all on public.tt_active_promotions from public, anon, authenticated, service_role;

create function public.tt_promotion_event(
  p_event text, p_subscription text, p_action text, p_created bigint,
  p_domain text, p_company text, p_country text, p_until bigint
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.tt_promotion_events
    (event_id,subscription_id,action,created_at,domain,company,country,paid_until)
  values (p_event,p_subscription,p_action,p_created,
    case when p_action = 'paid' then p_domain end,
    case when p_action = 'paid' then p_company end,
    case when p_action = 'paid' then p_country end,p_until)
  on conflict (event_id) do nothing;
  return true;
end $$;

create function public.tt_promotion_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('company',company,'domain',domain,'country',country)
    order by created_at, domain
  ), '[]'::jsonb)
  from (
    select distinct on (domain) company,domain,country,created_at
    from public.tt_active_promotions
    order by domain, created_at desc, event_id desc
  ) newest
$$;

create function public.tt_promotion_confirmed(p_subscription text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.tt_active_promotions where subscription_id = p_subscription)
$$;

revoke execute on function
  public.tt_promotion_event(text,text,text,bigint,text,text,text,bigint),
  public.tt_promotion_list(), public.tt_promotion_confirmed(text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.tt_promotion_event(text,text,text,bigint,text,text,text,bigint),
  public.tt_promotion_list(), public.tt_promotion_confirmed(text)
  to service_role;
