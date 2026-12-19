-- The public visitor total froze on 2026-12-13: it counts public.site_visits,
-- and since 2026-12-14 visits are recorded in tt_private.visit_pages instead
-- (through the Cloudflare /visit endpoint). The total now adds the new
-- record to the old one, so the number on the site keeps growing.
--
-- tt_private.visit_pages.visitor is a one-way daily digest (HMAC of day, IP
-- and user agent), so the new part counts unique visitors per day. "Online"
-- is the visitors with a visible page in the last 60 seconds. Only the two
-- aggregate numbers leave the database; no row does.
create or replace function footer_metrics.snapshot() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'total', (select public.site_visitors())
           + (select count(distinct visitor) from tt_private.visit_pages),
    'online', (select count(distinct visitor) from tt_private.visit_pages
               where visible and last_seen > now() - interval '60 seconds')
  );
$$;
revoke all on function footer_metrics.snapshot() from public;
grant execute on function footer_metrics.snapshot() to anon, authenticated, service_role;
