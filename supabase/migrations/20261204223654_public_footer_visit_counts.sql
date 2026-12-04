-- The footer exposes two public aggregate numbers. Visitor rows stay private.
create schema footer_metrics;
revoke all on schema footer_metrics from public;
grant usage on schema footer_metrics to anon, authenticated, service_role;

create function footer_metrics.snapshot() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'total', (select public.site_visitors()),
    'online', (select count(*) from public.site_presence where last_seen > now() - interval '60 seconds')
  );
$$;
revoke all on function footer_metrics.snapshot() from public;
grant execute on function footer_metrics.snapshot() to anon, authenticated, service_role;

create function public.footer_visit_counts() returns jsonb
language sql stable security invoker set search_path = ''
as $$ select footer_metrics.snapshot(); $$;
revoke all on function public.footer_visit_counts() from public;
grant execute on function public.footer_visit_counts() to anon, authenticated, service_role;

