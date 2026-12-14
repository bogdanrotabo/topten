-- The one owner is bound once from verified auth records, outside public site files.
create table tt_private.admin_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_id text not null,
  email text not null
);
alter table tt_private.admin_owner enable row level security;
revoke all on tt_private.admin_owner from public, anon, authenticated, service_role;

-- A linked Google identity alone is insufficient. Check the method of the
-- requesting session as well, so an email OTP cannot authorize this panel.
create function tt_private.admin_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from tt_private.admin_owner a
    join tt_private.verified u on u.id = a.user_id and u.email = a.email
    join auth.identities i on i.user_id = u.id and i.provider = 'google'
      and i.provider_id = a.provider_id and lower(i.email) = a.email
      and i.identity_data->>'email_verified' = 'true'
    join auth.sessions s on s.user_id = u.id and s.id::text = (auth.jwt()->>'session_id')
      and s.oauth_client_id is null and (s.not_after is null or s.not_after > now())
    join auth.mfa_amr_claims c on c.session_id = s.id and c.authentication_method = 'oauth'
    where a.user_id = auth.uid() and lower(auth.jwt()->>'email') = a.email
      and not exists (select 1 from auth.identities other
        where other.user_id = u.id and other.provider not in ('google','email'))
  )
$$;

create function tt_private.admin_data(p_tab text, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare items jsonb; total bigint; skip_rows bigint := p_page::bigint * 20;
begin
  if not tt_private.admin_allowed() then
    raise exception 'admin_forbidden' using errcode = '42501';
  end if;
  if p_page is null or p_page < 0 then raise exception 'invalid_page'; end if;
  case p_tab
    when 'overview' then
      return jsonb_build_object(
        'bid_count', (select count(*) from public.topten_bid_payments),
        'bid_cents', (select coalesce(sum(cents),0) from public.topten_bid_payments),
        'business_count', (select count(distinct domain) from public.topten_bid_payments),
        'plan_count', (select count(*) from public.tt_active_promotions),
        'pending_count', (select count(*) from tt_private.offers where status = 'pending'),
        'issued_count', (select count(*) from tt_private.vouchers),
        'used_count', (select count(used_at) from tt_private.vouchers),
        'top', (select coalesce(jsonb_agg(r), '[]') from
          (select company,domain,cents from public.topten_ranking('GLOBAL') limit 10) r)
      );
    when 'bids' then
      select count(*) into total from public.topten_bid_payments;
      select jsonb_agg(r) into items from (
        select company,domain,board,origin_country,cents,paid_at
        from public.topten_bid_payments order by paid_at desc,session_id
        limit 20 offset skip_rows
      ) r;
    when 'plans' then
      select count(*) into total from public.tt_active_promotions;
      select jsonb_agg(r) into items from (
        select a.domain,a.company,a.country,to_timestamp(e.paid_until) as paid_until
        from public.tt_active_promotions a join public.tt_promotion_events e using (event_id)
        order by e.paid_until,a.domain,a.event_id limit 20 offset skip_rows
      ) r;
    when 'offers' then
      select count(*) into total from tt_private.offers;
      select jsonb_agg(r) into items from (
        select o.id,o.submitted_at,o.company,o.domain,o.country,o.city,o.applicant_email,
          o.description,o.code,o.percent,o.cap,o.issued,o.status,o.consent,
          tt_private.has_plan(o.domain) as paid,
          exists (select 1 from tt_private.verified v
            where v.id = o.owner_id and v.email = o.applicant_email) as email_valid,
          (select count(used_at) from tt_private.vouchers where offer_id=o.id) as used
        from tt_private.offers o
        order by (o.status = 'pending') desc,o.submitted_at desc,o.id limit 20 offset skip_rows
      ) r;
    else raise exception 'invalid_tab';
  end case;
  return jsonb_build_object('total',total,'items',coalesce(items,'[]'));
end $$;

create function tt_private.admin_review(p_offer uuid,p_expected text,p_status text,p_evidence text,
  p_company_verified boolean,p_representative_verified boolean,p_mandate_verified boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare current_status text;
begin
  if not tt_private.admin_allowed() then
    raise exception 'admin_forbidden' using errcode = '42501';
  end if;
  select status into current_status from tt_private.offers where id = p_offer for update;
  if not found or current_status is distinct from p_expected then raise exception 'offer_changed'; end if;
  if p_status is null or not (
    (current_status='pending' and p_status in ('approved','rejected')) or
    (current_status='approved' and p_status='suspended') or
    (current_status='suspended' and p_status='approved')
  ) then raise exception 'invalid_transition'; end if;
  if p_evidence is null or length(btrim(p_evidence)) not between 1 and 300
    then raise exception 'invalid_evidence'; end if;
  if p_status='approved' and (p_company_verified and p_representative_verified and p_mandate_verified) is not true
    then raise exception 'verification_required'; end if;
  return tt_private.review_offer(p_offer,p_status,btrim(p_evidence),
    p_company_verified,p_representative_verified,p_mandate_verified);
end $$;

create function public.tt_admin_allowed() returns boolean
language sql stable security invoker set search_path = '' as $$
  select tt_private.admin_allowed()
$$;
create function public.tt_admin_data(p_tab text default 'overview',p_page integer default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select tt_private.admin_data(p_tab,p_page)
$$;
create function public.tt_admin_review(p_offer uuid,p_expected text,p_status text,p_evidence text,
  p_company_verified boolean,p_representative_verified boolean,p_mandate_verified boolean) returns jsonb
language sql security invoker set search_path = '' as $$
  select tt_private.admin_review(p_offer,p_expected,p_status,p_evidence,
    p_company_verified,p_representative_verified,p_mandate_verified)
$$;
revoke execute on function tt_private.admin_allowed(),public.tt_admin_allowed(),
  tt_private.admin_data(text,integer),public.tt_admin_data(text,integer),
  tt_private.admin_review(uuid,text,text,text,boolean,boolean,boolean),
  public.tt_admin_review(uuid,text,text,text,boolean,boolean,boolean)
  from public,anon,authenticated,service_role;
grant execute on function tt_private.admin_allowed(),public.tt_admin_allowed(),
  tt_private.admin_data(text,integer),public.tt_admin_data(text,integer),
  tt_private.admin_review(uuid,text,text,text,boolean,boolean,boolean),
  public.tt_admin_review(uuid,text,text,text,boolean,boolean,boolean)
  to authenticated;
