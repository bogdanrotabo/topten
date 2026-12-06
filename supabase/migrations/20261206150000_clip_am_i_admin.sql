-- Whether the signed-in caller is the administrator, and nothing else.
--
-- The header shows an Admin link to the operator on every page (owner's call,
-- 2026-12-06). clip_is_admin() is the lock and stays private; this only lets a
-- signed-in browser ask the yes-or-no it needs to draw one link, without
-- pulling the whole admin overview. It returns false for anyone else, so it
-- tells nobody anything about who the administrator is.
create or replace function public.clip_am_i_admin()
returns boolean
language sql
stable
security definer
set search_path to ''
as $$ select public.clip_is_admin(); $$;

revoke all on function public.clip_am_i_admin() from public, anon;
grant execute on function public.clip_am_i_admin() to authenticated;
