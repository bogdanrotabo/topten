-- A single paid promotion covers the exact website verified by the work email.
-- The existing Stripe invoice webhook owns the paid period and its cancellation.
create function tt_private.has_plan(p_domain text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select from public.tt_active_promotions where domain = p_domain)
$$;
revoke execute on function tt_private.has_plan(text) from public, anon, authenticated, service_role;

create function tt_private.issuer_subscribed() returns boolean
language sql stable security definer set search_path = '' as $$
  select tt_private.has_plan(split_part(email,'@',-1))
  from tt_private.verified where id = tt_private.actor()
$$;
create function public.tt_issuer_subscribed() returns boolean
language sql stable security invoker set search_path = '' as $$
  select tt_private.issuer_subscribed()
$$;
revoke execute on function tt_private.issuer_subscribed(), public.tt_issuer_subscribed()
  from public, anon, authenticated, service_role;
grant execute on function tt_private.issuer_subscribed(), public.tt_issuer_subscribed() to authenticated;

-- Applications can be saved before Checkout. Require payment for approval and
-- each new issue. Existing receipts and their single-use redemption stay intact.
create function tt_private.require_issuer_plan() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (new.status = 'approved' and old.status <> 'approved' or new.issued > old.issued)
     and not tt_private.has_plan(new.domain) then
    raise exception 'subscription_required';
  end if;
  return new;
end $$;
revoke execute on function tt_private.require_issuer_plan() from public, anon, authenticated, service_role;
create trigger require_issuer_plan before update of status,issued on tt_private.offers
for each row execute function tt_private.require_issuer_plan();

create or replace function tt_private.public_offers(p_country text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(data order by submitted_at desc),'[]')
  from tt_private.listings
  where live and (p_country = 'GLOBAL' or country = p_country)
    and tt_private.has_plan(data->>'domain')
$$;
