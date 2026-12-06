-- Who came, when and from where, for the admin's Visitors tab (owner's call,
-- 2026-12-06). The 300 most recent page loads from site_visits, newest first.
-- Locked like every other admin call: clip_is_admin() or an exception.
-- plpgsql so the body is not checked against site_visits when it is created,
-- which keeps the local preview database (which has no such table) loading.
create or replace function public.clip_admin_visitors()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if not public.clip_is_admin() then
    raise exception 'admin_required';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'at', v.created_at, 'path', v.path, 'country', v.country,
             'device', v.device, 'referrer', v.referrer) order by v.created_at desc)
    from (select created_at, path, country, device, referrer
            from public.site_visits
           order by created_at desc
           limit 300) v
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.clip_admin_visitors() from public, anon;
grant execute on function public.clip_admin_visitors() to authenticated;
