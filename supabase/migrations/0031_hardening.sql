-- Hardening, after the first audit of the live competition (28 Nov 2026).
--
-- Four things, none of which changes what an honest visitor can do.
--
-- 1. Only a Google account may enter, vote or report.
--    The site offers Google and nothing else, but the project's auth service
--    also accepts sign-ups by email and through GitHub, straight at its API
--    with the publishable key. One person with a hundred throwaway addresses
--    was a hundred voters. The rule is now in the database, on the three
--    tables a player writes to, so it holds whatever the auth settings are
--    and whatever function does the writing.
--
-- 2. A player cannot fill the entries table by withdrawing and re-entering.
--
-- 3. The visit log bounds every column it accepts, not five of the eleven.
--
-- 4. The paid rankings are closed, and so is their public surface: the
--    functions the old pages called can no longer be called from outside.
--    Nothing is dropped. The Stripe webhook uses the service role and is
--    not affected.
--
-- Rolling back: the block at the bottom.

-- ------------------------------------------------ 1 + 2. who may write --

create or replace function public.clip_players_only()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  -- No signed token at all: a migration, the SQL editor, the service role.
  -- Those are not visitors and are not what this guards against.
  if uid is null then return new; end if;

  if not coalesce(public.session_made_by_oauth(nullif(auth.jwt() ->> 'session_id', '')::uuid), false)
     or not exists (select 1 from auth.identities i where i.user_id = uid and i.provider = 'google') then
    raise exception 'google_required' using errcode = '42501';
  end if;

  if tg_table_name = 'entries' then
    if (select count(*) from public.entries x
        where x.edition_id = new.edition_id and x.user_id = new.user_id) >= 5 then
      raise exception 'too_many_entries';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.clip_players_only() from public, anon, authenticated;

drop trigger if exists clip_players_only on public.entries;
create trigger clip_players_only before insert on public.entries
  for each row execute function public.clip_players_only();
drop trigger if exists clip_players_only on public.clip_votes;
create trigger clip_players_only before insert on public.clip_votes
  for each row execute function public.clip_players_only();
drop trigger if exists clip_players_only on public.clip_reports;
create trigger clip_players_only before insert on public.clip_reports
  for each row execute function public.clip_players_only();

-- ------------------------------------------------------ 3. the visit log --

do $$
begin
  if to_regclass('public.site_visits') is null then return; end if;
  -- The columns the newer pages send; older test databases lack some.
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'site_visits' and column_name = 'user_agent') then
    return;
  end if;
  drop policy if exists "a visit has to look like a visit" on public.site_visits;
  create policy "a visit has to look like a visit" on public.site_visits
    for insert to anon, authenticated
    with check (
      session_id ~ '^[0-9a-f-]{36}$'
      and char_length(path) between 1 and 400
      and (country is null or country ~ '^[A-Z]{2}$')
      and (referrer is null or char_length(referrer) <= 400)
      and (language is null or char_length(language) <= 35)
      and (utm_source is null or char_length(utm_source) <= 120)
      and (utm_medium is null or char_length(utm_medium) <= 120)
      and (utm_campaign is null or char_length(utm_campaign) <= 120)
      and (user_agent is null or char_length(user_agent) <= 300)
      and (device is null or device in ('mobile', 'desktop')));
end $$;

-- ------------------------------------- 4. the closed product's surface --

do $$
declare
  f text;
begin
  for f in
    select p.oid::regprocedure::text
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('create_listing', 'update_listing', 'lookup_listing', 'market', 'payment_result',
                        'alerta_plata', 'site_numbers', 'site_pulse', 'site_presence_ping', 'site_visitors',
                        'admin_dashboard_summary')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;

  -- Nothing on the site records an event or reads the arena's candidates.
  if to_regclass('public.site_events') is not null then
    drop policy if exists "anyone can record a site event" on public.site_events;
  end if;
  if to_regclass('public.arena_candidates') is not null then
    drop policy if exists "arena candidates are public" on public.arena_candidates;
  end if;
end $$;

-- --------------------------------------------------------------- rollback --
--   drop trigger clip_players_only on public.entries;
--   drop trigger clip_players_only on public.clip_votes;
--   drop trigger clip_players_only on public.clip_reports;
--   drop function public.clip_players_only();
--   grant execute on function public.create_listing(text,text,text,text,text), public.market(), ... to anon, authenticated;
--   (the two dropped policies are in migration 0026 and the arena migration)
