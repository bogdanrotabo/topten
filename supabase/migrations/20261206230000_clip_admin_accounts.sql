-- Every account, for the admin's Accounts tab (owner's call, 2026-12-06).
--
-- On rotabo.app somebody signed in, did nothing else, and showed up nowhere in
-- the admin: the owner had the "new sign-up" email and no row to match it.
-- Here the admin only ever saw people through their clips. This lists every
-- auth user instead -- name, address, how they signed in, when they came and
-- were last seen -- with what they have done: clips sent, clips approved,
-- votes cast, reports filed. A row of zeros is somebody who signed in and
-- nothing more.
--
-- Locked like every other admin call: clip_require_admin() or an exception.
-- plpgsql so the body is checked when it runs, not when it is created.
create or replace function public.clip_admin_accounts()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform public.clip_require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'name', nullif(btrim(coalesce(u.raw_user_meta_data ->> 'full_name',
                                           u.raw_user_meta_data ->> 'name', '')), ''),
             'email', u.email,
             'provider', coalesce(
               (select string_agg(distinct i.provider, ', ') from auth.identities i where i.user_id = u.id),
               u.raw_app_meta_data ->> 'provider'),
             'created_at', u.created_at,
             'last_sign_in_at', u.last_sign_in_at,
             'admin', exists (select 1 from public.admin_emails a where lower(a.email) = lower(u.email)),
             'clips',    (select count(*) from public.entries x where x.user_id = u.id),
             'approved', (select count(*) from public.entries x where x.user_id = u.id and x.status = 'approved'),
             'votes',    (select count(*) from public.clip_votes v where v.user_id = u.id),
             'reports',  (select count(*) from public.clip_reports r where r.reporter_id = u.id))
           order by u.created_at desc)
    from auth.users u
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.clip_admin_accounts() from public, anon;
grant execute on function public.clip_admin_accounts() to authenticated;

-- Rolling back: drop function if exists public.clip_admin_accounts();
