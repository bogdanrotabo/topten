-- Table privileges the client roles hold but never use (audit, 2026-12-06).
--
-- Nothing here is reachable today: every one of these tables has RLS on and no
-- policy that lets anon or authenticated read or change a row, so PostgREST
-- answers with an empty list or a refusal. But the grants are still there --
-- SELECT, INSERT, UPDATE, DELETE, TRUNCATE on admin_emails among them -- and
-- the only thing standing between the publishable key and the admin list is a
-- policy nobody may ever add by mistake. Taking the grants away makes the
-- table refuse on its own.
--
-- Every reader and writer of these tables is a SECURITY DEFINER function
-- (clip_is_admin, footer_metrics.heartbeat/snapshot, site_presence_ping,
-- site_pulse, admin_dashboard_summary), which runs as the owner and does not
-- need the client roles to hold anything.
--
-- site_visits keeps INSERT: the page records a visit straight into it, under
-- the policy "a visit has to look like a visit". Its other privileges go.
--
-- Guarded with to_regclass so the local test database, which has only some of
-- these tables, still loads it; safe to run twice.

do $$
declare t text;
begin
  foreach t in array array['public.admin_emails', 'public.arena_candidates', 'public.site_presence'] loop
    if to_regclass(t) is not null then
      execute format('revoke all on table %s from anon, authenticated', t);
    end if;
  end loop;

  if to_regclass('public.site_visits') is not null then
    revoke select, update, delete, truncate, references, trigger on table public.site_visits from anon, authenticated;
  end if;

  -- A security_invoker view over listings: reading it stays public, writing
  -- through it was only ever refused by the listings policy.
  if to_regclass('public.board') is not null then
    revoke insert, update, delete, truncate, references, trigger on table public.board from anon, authenticated;
  end if;
end $$;
