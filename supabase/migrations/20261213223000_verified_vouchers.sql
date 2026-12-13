-- Keep tt_private outside PostgREST's exposed schemas. Only public invokers are RPC endpoints.
create schema tt_private;
revoke all on schema tt_private from public, anon, authenticated, service_role;
grant usage on schema tt_private to anon, authenticated, service_role;

-- No application fields can be edited by callers. Only state and issued count change.
create table tt_private.offers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  applicant_email text not null,
  submitted_at timestamptz not null default now(),
  company text not null check (length(company) between 1 and 80 and company ~ '[^[:space:]]'),
  domain text not null,
  country text not null check (country in ('AL','DZ','AD','AG','AR','AM','AU','AT','AZ','BS','BH','BB','BE','BZ','BA','BW','BR','BN','BG','CV','CA','CL','CN','CO','CR','HR','CY','CZ','DK','DO','EC','EE','FI','FR','GE','DE','GR','GD','GY','HU','IS','ID','IE','IL','IT','JM','JP','KZ','KW','LV','LI','LT','LU','MY','MV','MT','MU','MX','MD','MC','ME','NR','NL','NZ','MK','NO','OM','PW','PA','PY','PE','PH','PL','PT','QA','RO','SM','SA','RS','SC','SG','SK','SI','ZA','KR','ES','KN','LC','VC','SE','CH','TH','TT','TR','UA','AE','GB','US','UY','VN')),
  city text not null check (length(city) between 1 and 80 and city ~ '[^[:space:]]'),
  description text not null check (length(description) between 1 and 1000 and description ~ '[^[:space:]]'),
  code text not null check (code ~ '^[A-Z0-9_-]{1,32}$'),
  percent integer not null check (percent between 1 and 100),
  cap integer not null check (cap > 0),
  consent boolean not null check (consent),
  issued integer not null default 0 check (issued between 0 and cap),
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended'))
);
create unique index offers_live_code on tt_private.offers(domain,country,code) where status = 'approved';
create index offers_owner on tt_private.offers(owner_id);
create index offers_market on tt_private.offers(status,country);

create table tt_private.reviews (
  offer_id uuid not null references tt_private.offers(id),
  reviewed_at timestamptz not null default clock_timestamp(),
  status text not null check (status in ('approved','rejected','suspended')),
  evidence text not null check (evidence ~ '[^[:space:]]'),
  company_verified boolean not null,
  representative_verified boolean not null,
  mandate_verified boolean not null,
  primary key (offer_id, reviewed_at),
  check (status <> 'approved' or (company_verified and representative_verified and mandate_verified))
);

create table tt_private.vouchers (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references tt_private.offers(id),
  customer_id uuid references auth.users(id) on delete set null,
  token uuid not null unique default gen_random_uuid(),
  reference text not null unique default upper(left(replace(gen_random_uuid()::text,'-',''),16)),
  claimed_at timestamptz not null default now(),
  used_at timestamptz,
  unique (offer_id,customer_id)
);
create index vouchers_customer on tt_private.vouchers(customer_id);
alter table tt_private.offers enable row level security;
alter table tt_private.reviews enable row level security;
alter table tt_private.vouchers enable row level security;

create view tt_private.verified as
  select id, lower(email) as email from auth.users
  where email_confirmed_at is not null and email is not null and deleted_at is null
    and (banned_until is null or banned_until <= now());

create function tt_private.actor() returns uuid
language plpgsql stable set search_path = '' as $$
declare actor_id uuid := auth.uid();
begin
  if not exists (select from tt_private.verified where id = actor_id) then
    raise exception 'verified_email_required';
  end if;
  return actor_id;
end $$;

-- Explicit allowlist for data returned to a browser. A changed owner email stops the offer.
create view tt_private.listings as
  select o.id, o.owner_id, o.country, o.submitted_at, o.status = 'approved' and u.id is not null as live,
    jsonb_build_object('id',o.id,'company',o.company,'domain',o.domain,'country',o.country,
      'city',o.city,'description',o.description,'code',o.code,'percent',o.percent,
      'cap',o.cap,'issued',o.issued,'status',
      case when o.status = 'approved' and u.id is null then 'suspended' else o.status end) as data
  from tt_private.offers o
  left join tt_private.verified u on u.id = o.owner_id and u.email = o.applicant_email;

create view tt_private.receipts as
  select v.id, v.customer_id, v.claimed_at,
    (l.data - 'cap' - 'issued') || jsonb_build_object(
      'id',v.id,'offer_id',v.offer_id,'token',v.token,'reference',v.reference,'used_at',v.used_at,
      'status',case when v.used_at is not null then 'used' when l.live then 'active' else 'inactive' end) as data
  from tt_private.vouchers v join tt_private.listings l on l.id = v.offer_id;

create function tt_private.submit_offer(p_company text,p_domain text,p_country text,p_city text,
  p_description text,p_code text,p_percent integer,p_cap integer,p_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := tt_private.actor();
  mail text;
  host text := regexp_replace(lower(trim(p_domain)), '^(https?://)?(www\.)?', '');
  new_id uuid;
begin
  select email into strict mail from tt_private.verified where id = actor_id;
  host := split_part(host,'/',1);
  if host is null or length(host) > 253 or
     host !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$' or
     host ~ '\.(arpa|example|internal|invalid|lan|local|localhost|onion|test)$' then
    raise exception 'invalid_domain';
  end if;
  if split_part(mail,'@',-1) <> host then raise exception 'domain_mismatch'; end if;
  if p_consent is not true then raise exception 'consent_required'; end if;
  insert into tt_private.offers(owner_id,applicant_email,company,domain,country,city,description,code,percent,cap,consent)
    values(actor_id,mail,trim(p_company),host,p_country,trim(p_city),p_description,upper(trim(p_code)),p_percent,p_cap,p_consent)
    returning id into new_id;
  return to_jsonb(new_id);
exception when check_violation or not_null_violation then raise exception 'invalid_offer';
end $$;

create function tt_private.my_offers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor_id uuid := tt_private.actor();
begin
  return (select coalesce(jsonb_agg(data order by submitted_at desc),'[]')
          from tt_private.listings where owner_id = actor_id);
end $$;

create function tt_private.public_offers(p_country text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(data order by submitted_at desc),'[]')
  from tt_private.listings where live and (p_country = 'GLOBAL' or country = p_country)
$$;

-- Admin evidence references an independent review of this exact application and consent.
create function tt_private.review_offer(p_offer uuid,p_status text,p_evidence text,
  p_company_verified boolean,p_representative_verified boolean,p_mandate_verified boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from tt_private.offers where id = p_offer for update;
  if not found then raise exception 'offer_unavailable'; end if;
  if p_status = 'approved' and not exists (
    select from tt_private.offers o join tt_private.verified u on u.id = o.owner_id
    where o.id = p_offer and u.email = o.applicant_email
  ) then raise exception 'offer_unavailable'; end if;
  insert into tt_private.reviews(offer_id,status,evidence,company_verified,representative_verified,mandate_verified)
    values(p_offer,p_status,p_evidence,p_company_verified,p_representative_verified,p_mandate_verified);
  update tt_private.offers set status = p_status where id = p_offer;
  return to_jsonb(p_status);
end $$;

create function tt_private.claim(p_offer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := tt_private.actor(); voucher_id uuid;
begin
  -- One lock coordinates claim retries, the final slot and administrative suspension.
  perform 1 from tt_private.offers where id = p_offer for update;
  if not exists (select from tt_private.listings where id = p_offer and live) then
    raise exception 'offer_unavailable';
  end if;
  select id into voucher_id from tt_private.vouchers where offer_id = p_offer and customer_id = actor_id;
  if not found then
    update tt_private.offers set issued = issued + 1 where id = p_offer and issued < cap;
    if not found then raise exception 'sold_out'; end if;
    insert into tt_private.vouchers(offer_id,customer_id) values(p_offer,actor_id) returning id into voucher_id;
  end if;
  return (select data from tt_private.receipts where id = voucher_id);
end $$;

create function tt_private.wallet() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor_id uuid := tt_private.actor();
begin
  return (select coalesce(jsonb_agg(data order by claimed_at desc),'[]')
          from tt_private.receipts where customer_id = actor_id);
end $$;

create function tt_private.check_voucher(p_token text,p_redeem boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := tt_private.actor(); voucher_id uuid; application_id uuid;
begin
  select v.id, o.id into voucher_id, application_id
  from tt_private.vouchers v join tt_private.offers o on o.id = v.offer_id
  where o.owner_id = actor_id and (v.token::text = lower(trim(p_token)) or v.reference = upper(trim(p_token)))
  for update of o,v;
  if not found then raise exception 'voucher_not_found'; end if;
  if not exists (select from tt_private.listings where id = application_id and live) then
    raise exception 'offer_unavailable';
  end if;
  if p_redeem then
    update tt_private.vouchers set used_at = clock_timestamp() where id = voucher_id and used_at is null;
    if not found then raise exception 'already_used'; end if;
  end if;
  return (select data from tt_private.receipts where id = voucher_id);
end $$;

revoke all on all tables in schema tt_private from public, anon, authenticated, service_role;
revoke execute on all functions in schema tt_private from public, anon, authenticated, service_role;

create function public.tt_submit_offer(p_company text,p_domain text,p_country text,p_city text,p_description text,p_code text,p_percent integer,p_cap integer,p_consent boolean) returns jsonb
language sql security invoker set search_path = '' as $$
  select tt_private.submit_offer(p_company,p_domain,p_country,p_city,p_description,p_code,p_percent,p_cap,p_consent)
$$;
revoke execute on function public.tt_submit_offer(text,text,text,text,text,text,integer,integer,boolean) from public, anon, authenticated, service_role;
grant execute on function tt_private.submit_offer(text,text,text,text,text,text,integer,integer,boolean), public.tt_submit_offer(text,text,text,text,text,text,integer,integer,boolean) to authenticated;

create function public.tt_my_offers() returns jsonb
language sql security invoker set search_path = '' as $$
  select tt_private.my_offers()
$$;
revoke execute on function public.tt_my_offers() from public, anon, authenticated, service_role;
grant execute on function tt_private.my_offers(), public.tt_my_offers() to authenticated;

create function public.tt_public_offers(p_country text) returns jsonb
language sql security invoker set search_path = '' as $$
  select tt_private.public_offers(p_country)
$$;
revoke execute on function public.tt_public_offers(text) from public, anon, authenticated, service_role;
grant execute on function tt_private.public_offers(text), public.tt_public_offers(text) to anon, authenticated;

create function public.tt_claim(p_offer uuid) returns jsonb
language sql security invoker set search_path = '' as $$
  select tt_private.claim(p_offer)
$$;
revoke execute on function public.tt_claim(uuid) from public, anon, authenticated, service_role;
grant execute on function tt_private.claim(uuid), public.tt_claim(uuid) to authenticated;

create function public.tt_wallet() returns jsonb
language sql security invoker set search_path = '' as $$
  select tt_private.wallet()
$$;
revoke execute on function public.tt_wallet() from public, anon, authenticated, service_role;
grant execute on function tt_private.wallet(), public.tt_wallet() to authenticated;

create function public.tt_check(p_token text,p_redeem boolean) returns jsonb
language sql security invoker set search_path = '' as $$
  select tt_private.check_voucher(p_token,p_redeem)
$$;
revoke execute on function public.tt_check(text,boolean) from public, anon, authenticated, service_role;
grant execute on function tt_private.check_voucher(text,boolean), public.tt_check(text,boolean) to authenticated;

create function public.tt_review_offer(p_offer uuid,p_status text,p_evidence text,p_company_verified boolean,p_representative_verified boolean,p_mandate_verified boolean) returns jsonb
language sql security invoker set search_path = '' as $$
  select tt_private.review_offer(p_offer,p_status,p_evidence,p_company_verified,p_representative_verified,p_mandate_verified)
$$;
revoke execute on function public.tt_review_offer(uuid,text,text,boolean,boolean,boolean) from public, anon, authenticated, service_role;
grant execute on function tt_private.review_offer(uuid,text,text,boolean,boolean,boolean), public.tt_review_offer(uuid,text,text,boolean,boolean,boolean) to service_role;
