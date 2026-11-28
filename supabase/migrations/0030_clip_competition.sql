-- The weekly clip competition.
--
-- TOPTEN.ONE becomes a weekly gameplay-clip challenge for Grand Theft Auto VI
-- players: one challenge a week, ten places on the board, an archive of
-- winners. This file is the whole of the database side of that.
--
-- It is ADDITIVE. Nothing that exists is altered, moved or dropped: listings,
-- payments, the visit log, the admin gate and every function of the paid
-- rankings are exactly as they were, and the old pages keep reading them.
-- Clip votes live in their own table and have nothing to do with `payments`;
-- no historical vote or payment is carried over to a GTA VI participant.
--
-- Rolling it back is the block at the very bottom of this file.
--
-- How the browser reaches it: only through the functions below. Every table
-- has RLS on and no policy, so the publishable key can read and write nothing
-- directly; each function is SECURITY DEFINER with an empty search_path and
-- decides for itself who is asking.
--
-- (The live database carries a migration named 0029 that the repository never
-- got, which is why this one is 0030.)

-- ------------------------------------------------------------ the tables --

create table if not exists public.editions (
  id                uuid primary key default gen_random_uuid(),
  number            integer not null unique check (number > 0),
  slug              text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  title             text not null check (char_length(title) between 3 and 60),
  -- The requirement, in one sentence, shown before anybody signs in.
  brief             text not null check (char_length(brief) between 10 and 240),
  rules             jsonb not null default '[]'::jsonb check (jsonb_typeof(rules) = 'array'),
  opens_at          timestamptz not null,
  -- Sunday, 20:00, Europe/Zurich. Said here rather than trusted to a form: an
  -- edition that closes at any other moment cannot be saved at all, and the
  -- zone arithmetic means "20:00" stays 20:00 across both clock changes.
  closes_at         timestamptz not null,
  published         boolean not null default false,
  cover             text not null default 'landing' check (cover ~ '^[a-z0-9-]{2,40}$'),
  accent            text check (accent is null or accent ~ '^#[0-9A-Fa-f]{6}$'),
  -- Written once, by clip_finalize(), and never again.
  finalized_at      timestamptz,
  winner_entry_id   uuid,
  -- The decisive frame: an editor's choice, saved with the edition.
  decisive_seconds  integer check (decisive_seconds is null or decisive_seconds between 0 and 600),
  poster_url        text check (poster_url is null or poster_url ~ '^(/assets/|https://topten\.one/|https://i\.ytimg\.com/)'),
  is_test           boolean not null default false,
  created_at        timestamptz not null default now(),
  constraint editions_window check (closes_at > opens_at),
  constraint editions_close_sunday_2000_zurich check (
    extract(isodow from (closes_at at time zone 'Europe/Zurich')) = 7
    and (closes_at at time zone 'Europe/Zurich')::time = time '20:00')
);

create table if not exists public.entries (
  id              uuid primary key default gen_random_uuid(),
  -- What a share link carries. Short, random, and not the row id.
  code            text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  edition_id      uuid not null references public.editions(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  handle          text not null check (handle ~ '^[A-Za-z0-9][A-Za-z0-9_. -]{1,23}$'),
  platform        text not null check (platform in ('ps5', 'xbox')),
  title           text not null check (char_length(title) between 3 and 80),
  spoiler         boolean not null default false,
  youtube_id      text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  -- The participant's own declaration that the clip is theirs to publish. A
  -- row cannot exist without it.
  rights_declared boolean not null check (rights_declared),
  status          text not null default 'pending'
                    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  status_reason   text check (status_reason is null or char_length(status_reason) <= 280),
  approved_at     timestamptz,
  moderated_at    timestamptz,
  moderated_by    text,
  is_test         boolean not null default false,
  created_at      timestamptz not null default now()
);

-- One eligible entry per participant and edition. "Eligible" is pending or
-- approved: somebody whose clip was rejected, or who withdrew it, may send
-- another, which is the path back the page offers them.
create unique index if not exists entries_one_live_per_user
  on public.entries (edition_id, user_id) where status in ('pending', 'approved');
-- The same clip cannot stand twice in one edition, nor two people under one name.
create unique index if not exists entries_one_live_per_clip
  on public.entries (edition_id, youtube_id) where status in ('pending', 'approved');
create unique index if not exists entries_one_live_per_handle
  on public.entries (edition_id, lower(handle)) where status in ('pending', 'approved');
create index if not exists entries_board_idx on public.entries (edition_id, status);

alter table public.editions
  drop constraint if exists editions_winner_fk,
  add constraint editions_winner_fk foreign key (winner_entry_id)
    references public.entries(id) on delete set null;

-- A vote. The primary key is the rule: one account, one clip, once. A double
-- click, a retry and two requests racing each other all meet the same index
-- and exactly one of them inserts a row.
create table if not exists public.clip_votes (
  entry_id    uuid not null references public.entries(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  edition_id  uuid not null references public.editions(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (entry_id, user_id)
);
create index if not exists clip_votes_user_idx on public.clip_votes (user_id, edition_id);

-- The final result, as it stood at the close. Written once per edition.
create table if not exists public.edition_results (
  edition_id  uuid not null references public.editions(id) on delete cascade,
  entry_id    uuid not null references public.entries(id) on delete cascade,
  rank        integer not null check (rank > 0),
  votes       integer not null check (votes >= 0),
  primary key (edition_id, entry_id),
  unique (edition_id, rank)
);

create table if not exists public.clip_reports (
  id           bigint generated always as identity primary key,
  entry_id     uuid not null references public.entries(id) on delete cascade,
  reporter_id  uuid references auth.users(id) on delete set null,
  reason       text not null check (char_length(reason) between 3 and 500),
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  text,
  resolution   text check (resolution is null or char_length(resolution) <= 280)
);
create unique index if not exists clip_reports_one_open
  on public.clip_reports (entry_id, reporter_id) where resolved_at is null;

-- Who did what. Append-only: no function in this file updates or deletes it.
create table if not exists public.clip_audit (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  actor   text not null,
  action  text not null,
  target  text,
  detail  jsonb not null default '{}'::jsonb
);

alter table public.editions        enable row level security;
alter table public.entries         enable row level security;
alter table public.clip_votes      enable row level security;
alter table public.edition_results enable row level security;
alter table public.clip_reports    enable row level security;
alter table public.clip_audit      enable row level security;

revoke all on public.editions, public.entries, public.clip_votes,
              public.edition_results, public.clip_reports, public.clip_audit
  from public, anon, authenticated;

-- --------------------------------------------------------------- helpers --

-- The first Sunday 20:00 Europe/Zurich strictly after a moment. The week is
-- cut in Zurich's own wall-clock time and only then turned back into an
-- instant, so the answer is 20:00 local on both sides of a clock change.
create or replace function public.clip_sunday_close(p_after timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  with w as (
    select date_trunc('week', p_after at time zone 'Europe/Zurich') + interval '6 days 20 hours' as sunday
  )
  select case when (sunday at time zone 'Europe/Zurich') > p_after
              then sunday at time zone 'Europe/Zurich'
              else (sunday + interval '7 days') at time zone 'Europe/Zurich' end
  from w;
$$;

-- The same gate the existing dashboard stands behind: the address on the
-- signed token is in admin_emails, and the session was made by Google.
create or replace function public.clip_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
           select 1 from public.admin_emails a
           where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
     and coalesce(public.session_made_by_oauth(nullif(auth.jwt() ->> 'session_id', '')::uuid), false);
$$;

create or replace function public.clip_require_admin()
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.clip_is_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  return lower(auth.jwt() ->> 'email');
end $$;

create or replace function public.clip_state(e public.editions)
returns text language sql stable set search_path = '' as $$
  select case
    when not e.published            then 'draft'
    when now() < e.opens_at         then 'scheduled'
    when now() < e.closes_at        then 'open'
    when e.finalized_at is null     then 'closing'
    else 'final' end;
$$;

create or replace function public.clip_edition_json(e public.editions)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'number', e.number, 'slug', e.slug, 'title', e.title, 'brief', e.brief,
    'rules', e.rules, 'opens_at', e.opens_at, 'closes_at', e.closes_at,
    'state', public.clip_state(e), 'cover', e.cover, 'accent', e.accent,
    'finalized_at', e.finalized_at, 'decisive_seconds', e.decisive_seconds,
    'poster_url', e.poster_url, 'is_test', e.is_test,
    'winner', (select x.code from public.entries x where x.id = e.winner_entry_id));
$$;

-- ---------------------------------------------------------- the closing --

-- Save the final result. Idempotent by construction: the edition row is
-- locked, a finalized edition returns at once, and the snapshot is keyed on
-- (edition, entry) so a second run could add nothing even if it got that far.
--
-- The order is the order the page shows all week: valid votes, then whoever
-- was approved first, then the row id -- so a tie always has one answer and it
-- is the same answer every time it is asked.
create or replace function public.clip_finalize(p_edition uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  e public.editions;
begin
  select * into e from public.editions where id = p_edition for update;
  if not found or e.finalized_at is not null or e.closes_at > clock_timestamp() then
    return false;
  end if;

  insert into public.edition_results (edition_id, entry_id, rank, votes)
  select e.id, r.id, r.rank, r.votes
  from (
    select x.id,
           count(v.user_id)::int as votes,
           row_number() over (order by count(v.user_id) desc, x.approved_at asc, x.id asc)::int as rank
    from public.entries x
    left join public.clip_votes v on v.entry_id = x.id
    where x.edition_id = e.id and x.status = 'approved'
    group by x.id
  ) r
  on conflict do nothing;

  update public.editions set
    finalized_at = now(),
    winner_entry_id = (select entry_id from public.edition_results where edition_id = e.id and rank = 1)
  where id = e.id;

  insert into public.clip_audit (actor, action, target, detail)
  values ('system', 'edition.finalized', e.slug,
          jsonb_build_object('entries', (select count(*) from public.edition_results where edition_id = e.id)));
  return true;
end $$;

create or replace function public.clip_finalize_due()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select id from public.editions where finalized_at is null and closes_at <= now() order by closes_at loop
    if public.clip_finalize(r.id) then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------- what anyone sees --

-- The board of one edition. With no slug: the edition the front page shows --
-- the one open now; failing that the most recently closed (its winner is the
-- poster); failing that the next one scheduled.
create or replace function public.clip_board(p_slug text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e public.editions;
  rows jsonb;
begin
  if p_slug is null then
    select * into e from public.editions
      where published and opens_at <= now() and closes_at > now() order by opens_at desc limit 1;
    if not found then
      select * into e from public.editions
        where published and closes_at <= now() order by closes_at desc limit 1;
    end if;
    if not found then
      select * into e from public.editions
        where published and opens_at > now() order by opens_at asc limit 1;
    end if;
  else
    select * into e from public.editions
      where slug = p_slug and (published or public.clip_is_admin());
  end if;
  if not found then return null; end if;

  -- The archive does not wait for a scheduler: the first reader after the
  -- close saves the result, and every later one finds it saved.
  if e.closes_at <= now() and e.finalized_at is null then
    perform public.clip_finalize(e.id);
    select * into e from public.editions where id = e.id;
  end if;

  if e.finalized_at is not null then
    select jsonb_agg(jsonb_build_object(
             'code', x.code, 'rank', r.rank, 'votes', r.votes, 'handle', x.handle,
             'platform', x.platform, 'removed', x.status <> 'approved',
             'title', case when x.status = 'approved' then x.title end,
             'spoiler', x.spoiler,
             'youtube_id', case when x.status = 'approved' then x.youtube_id end)
           order by r.rank)
      into rows
      from public.edition_results r join public.entries x on x.id = r.entry_id
      where r.edition_id = e.id;
  else
    select jsonb_agg(jsonb_build_object(
             'code', q.code, 'rank', q.rank, 'votes', q.votes, 'handle', q.handle,
             'platform', q.platform, 'removed', false, 'title', q.title,
             'spoiler', q.spoiler, 'youtube_id', q.youtube_id)
           order by q.rank)
      into rows
      from (
        select x.code, x.handle, x.platform, x.title, x.spoiler, x.youtube_id,
               count(v.user_id)::int as votes,
               row_number() over (order by count(v.user_id) desc, x.approved_at asc, x.id asc)::int as rank
        from public.entries x
        left join public.clip_votes v on v.entry_id = x.id
        where x.edition_id = e.id and x.status = 'approved'
        group by x.id
      ) q;
  end if;

  return jsonb_build_object(
    'edition', public.clip_edition_json(e),
    'now', now(),
    'final', e.finalized_at is not null,
    'calculated_at', coalesce(e.finalized_at, now()),
    'entries', coalesce(rows, '[]'::jsonb));
end $$;

-- Every finished edition, newest first, each with its winner.
create or replace function public.clip_archive()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'edition', public.clip_edition_json(e),
      'entries', (select count(*) from public.edition_results r where r.edition_id = e.id),
      'winner', (select jsonb_build_object(
                   'code', x.code, 'handle', x.handle, 'platform', x.platform,
                   'title', x.title, 'youtube_id', x.youtube_id, 'spoiler', x.spoiler,
                   'votes', r.votes)
                 from public.edition_results r join public.entries x on x.id = r.entry_id
                 where r.edition_id = e.id and r.rank = 1 and x.status = 'approved'))
    order by e.closes_at desc), '[]'::jsonb)
  from public.editions e
  where e.published and e.finalized_at is not null;
$$;

-- One clip, by the code its link carries. An old link opens the clip inside
-- the edition it was entered in, whichever edition is current.
create or replace function public.clip_get(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  x public.entries;
  board jsonb;
  item jsonb;
begin
  select * into x from public.entries where code = p_code;
  if not found then return null; end if;
  select public.clip_board(e.slug) into board from public.editions e where e.id = x.edition_id and e.published;
  if board is null then return null; end if;
  select i into item from jsonb_array_elements(board -> 'entries') i where i ->> 'code' = p_code;
  if item is null then
    -- Not on the board: pending, rejected or withdrawn. Say which, show nothing.
    return jsonb_build_object('edition', board -> 'edition', 'entry', null,
      'status', case when x.status = 'pending' then 'pending' else 'unavailable' end);
  end if;
  return jsonb_build_object('edition', board -> 'edition', 'entry', item, 'status', 'approved',
    'final', board -> 'final', 'calculated_at', board -> 'calculated_at',
    'total', jsonb_array_length(board -> 'entries'));
end $$;

-- --------------------------------------------------- what a participant does --

create or replace function public.clip_my(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  e public.editions;
begin
  if uid is null then return null; end if;
  select * into e from public.editions where slug = p_slug;
  if not found then return jsonb_build_object('admin', public.clip_is_admin()); end if;
  return jsonb_build_object(
    'admin', public.clip_is_admin(),
    'entry', (select jsonb_build_object('code', x.code, 'status', x.status, 'reason', x.status_reason,
                       'handle', x.handle, 'platform', x.platform, 'title', x.title,
                       'spoiler', x.spoiler, 'youtube_id', x.youtube_id, 'created_at', x.created_at)
              from public.entries x where x.edition_id = e.id and x.user_id = uid
              order by (x.status in ('pending', 'approved')) desc, x.created_at desc limit 1),
    'votes', coalesce((select jsonb_agg(x.code) from public.clip_votes v
                       join public.entries x on x.id = v.entry_id
                       where v.user_id = uid and v.edition_id = e.id), '[]'::jsonb));
end $$;

create or replace function public.clip_submit(
  p_slug text, p_handle text, p_platform text, p_title text,
  p_spoiler boolean, p_youtube_id text, p_rights boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  e public.editions;
  v_handle text := btrim(regexp_replace(coalesce(p_handle, ''), '\s+', ' ', 'g'));
  v_title  text := btrim(regexp_replace(coalesce(p_title, ''), '[[:cntrl:]]', '', 'g'));
  v_code text;
  v_con text;
begin
  if uid is null then raise exception 'sign_in_required' using errcode = '28000'; end if;
  select * into e from public.editions where slug = p_slug and published for share;
  if not found then raise exception 'edition_not_found'; end if;
  if public.clip_state(e) <> 'open' or clock_timestamp() >= e.closes_at then
    raise exception 'edition_not_open';
  end if;
  if v_handle !~ '^[A-Za-z0-9][A-Za-z0-9_. -]{1,23}$' then raise exception 'bad_handle'; end if;
  if p_platform is null or p_platform not in ('ps5', 'xbox') then raise exception 'bad_platform'; end if;
  if char_length(v_title) not between 3 and 80 then raise exception 'bad_title'; end if;
  if coalesce(p_youtube_id, '') !~ '^[A-Za-z0-9_-]{11}$' then raise exception 'bad_link'; end if;
  if p_rights is not true then raise exception 'rights_required'; end if;

  begin
    insert into public.entries (edition_id, user_id, handle, platform, title, spoiler, youtube_id, rights_declared, is_test)
    values (e.id, uid, v_handle, p_platform, v_title, coalesce(p_spoiler, false), p_youtube_id, true, e.is_test)
    returning code into v_code;
  exception when unique_violation then
    get stacked diagnostics v_con = constraint_name;
    raise exception '%', case v_con
      when 'entries_one_live_per_user' then 'already_entered'
      when 'entries_one_live_per_clip' then 'clip_taken'
      when 'entries_one_live_per_handle' then 'handle_taken'
      else 'already_entered' end;
  end;
  return jsonb_build_object('code', v_code, 'status', 'pending');
end $$;

create or replace function public.clip_withdraw(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  x public.entries;
begin
  if uid is null then raise exception 'sign_in_required' using errcode = '28000'; end if;
  select * into x from public.entries where code = p_code and user_id = uid for update;
  if not found then raise exception 'clip_unavailable'; end if;
  if x.status not in ('pending', 'approved') then raise exception 'clip_unavailable'; end if;
  update public.entries set status = 'withdrawn', moderated_at = now(), moderated_by = 'author' where id = x.id;
  insert into public.clip_audit (actor, action, target) values ('author', 'entry.withdrawn', x.code);
  return jsonb_build_object('code', x.code, 'status', 'withdrawn');
end $$;

-- Cast a vote, or take it back. Both directions are idempotent: asking twice
-- for the state you are already in changes nothing and is not an error.
create or replace function public.clip_vote(p_code text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  x public.entries;
  e public.editions;
begin
  if uid is null then raise exception 'sign_in_required' using errcode = '28000'; end if;
  select * into x from public.entries where code = p_code;
  if not found or x.status <> 'approved' then raise exception 'clip_unavailable'; end if;
  -- Shared with every other voter, exclusive against the closing: a vote that
  -- holds this lock is counted, and one that gets it after the close is told
  -- the edition has ended. There is no moment in between.
  select * into e from public.editions where id = x.edition_id for share;
  if e.finalized_at is not null or not e.published
     or clock_timestamp() < e.opens_at or clock_timestamp() >= e.closes_at then
    raise exception 'edition_not_open';
  end if;
  if x.user_id = uid then raise exception 'own_clip'; end if;

  if coalesce(p_on, true) then
    insert into public.clip_votes (entry_id, user_id, edition_id)
    values (x.id, uid, x.edition_id) on conflict do nothing;
  else
    delete from public.clip_votes where entry_id = x.id and user_id = uid;
  end if;

  return jsonb_build_object(
    'code', x.code,
    'voted', exists (select 1 from public.clip_votes where entry_id = x.id and user_id = uid),
    'votes', (select count(*) from public.clip_votes where entry_id = x.id));
end $$;

create or replace function public.clip_report(p_code text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  x public.entries;
begin
  if uid is null then raise exception 'sign_in_required' using errcode = '28000'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then raise exception 'bad_reason'; end if;
  select * into x from public.entries where code = p_code and status = 'approved';
  if not found then raise exception 'clip_unavailable'; end if;
  insert into public.clip_reports (entry_id, reporter_id, reason)
  values (x.id, uid, btrim(p_reason)) on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------ what an admin does --

create or replace function public.clip_admin_overview()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor text := public.clip_require_admin();
begin
  perform public.clip_finalize_due();
  return jsonb_build_object(
    'admin', actor, 'now', now(),
    'next_close', public.clip_sunday_close(now()),
    'editions', coalesce((select jsonb_agg(public.clip_edition_json(e) || jsonb_build_object(
        'published', e.published,
        'pending',  (select count(*) from public.entries x where x.edition_id = e.id and x.status = 'pending'),
        'approved', (select count(*) from public.entries x where x.edition_id = e.id and x.status = 'approved'),
        'votes',    (select count(*) from public.clip_votes v where v.edition_id = e.id))
        order by e.number desc) from public.editions e), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(jsonb_build_object(
        'code', x.code, 'edition', e.slug, 'edition_title', e.title, 'handle', x.handle,
        'platform', x.platform, 'title', x.title, 'spoiler', x.spoiler, 'youtube_id', x.youtube_id,
        'status', x.status, 'reason', x.status_reason, 'created_at', x.created_at,
        'approved_at', x.approved_at, 'email', u.email, 'is_test', x.is_test,
        'votes', (select count(*) from public.clip_votes v where v.entry_id = x.id))
        order by (x.status = 'pending') desc, x.created_at desc)
      from public.entries x join public.editions e on e.id = x.edition_id
      left join auth.users u on u.id = x.user_id), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'code', x.code, 'handle', x.handle, 'title', x.title, 'reason', r.reason,
        'created_at', r.created_at, 'resolved_at', r.resolved_at, 'resolution', r.resolution,
        'entry_status', x.status)
        order by (r.resolved_at is null) desc, r.created_at desc)
      from public.clip_reports r join public.entries x on x.id = r.entry_id), '[]'::jsonb),
    'audit', coalesce((select jsonb_agg(to_jsonb(a) order by a.id desc)
      from (select * from public.clip_audit order by id desc limit 100) a), '[]'::jsonb));
end $$;

-- Approve, reject, retire, or send back to the queue.
create or replace function public.clip_admin_moderate(p_code text, p_status text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor text := public.clip_require_admin();
  x public.entries;
  e public.editions;
  v_con text;
begin
  if p_status not in ('pending', 'approved', 'rejected', 'withdrawn') then raise exception 'bad_status'; end if;
  select * into x from public.entries where code = p_code for update;
  if not found then raise exception 'clip_unavailable'; end if;
  select * into e from public.editions where id = x.edition_id for share;
  -- A finished edition can lose a clip (a takedown) but cannot gain one: the
  -- result was saved at the close and is not rewritten.
  if e.finalized_at is not null and p_status in ('approved', 'pending') and x.status <> p_status
     and not exists (select 1 from public.edition_results r where r.entry_id = x.id) then
    raise exception 'edition_final';
  end if;
  if p_status in ('rejected', 'withdrawn') and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason_required';
  end if;
  begin
    update public.entries set
      status = p_status,
      status_reason = nullif(btrim(coalesce(p_reason, '')), ''),
      -- The moment of the decision itself, not of the transaction around it:
      -- this is the tie-break, and two approvals made in one batch must not
      -- come out as the same instant.
      approved_at = case when p_status = 'approved' and x.status <> 'approved' then clock_timestamp()
                         else approved_at end,
      moderated_at = now(), moderated_by = actor
    where id = x.id;
  exception when unique_violation then
    get stacked diagnostics v_con = constraint_name;
    raise exception '%', case v_con
      when 'entries_one_live_per_clip' then 'clip_taken'
      when 'entries_one_live_per_handle' then 'handle_taken'
      else 'already_entered' end;
  end;
  insert into public.clip_audit (actor, action, target, detail)
  values (actor, 'entry.' || p_status, x.code,
          jsonb_build_object('from', x.status, 'reason', nullif(btrim(coalesce(p_reason, '')), '')));
  return jsonb_build_object('code', x.code, 'status', p_status);
end $$;

-- Create or reschedule an edition. p_closes_at may be left out, in which case
-- it is the first Sunday 20:00 Zurich after the opening.
create or replace function public.clip_admin_save_edition(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor text := public.clip_require_admin();
  old public.editions;
  v_slug   text := p ->> 'slug';
  v_opens  timestamptz := (p ->> 'opens_at')::timestamptz;
  v_closes timestamptz := coalesce((p ->> 'closes_at')::timestamptz, public.clip_sunday_close((p ->> 'opens_at')::timestamptz));
  v_pub    boolean := coalesce((p ->> 'published')::boolean, false);
  v_rules  jsonb := coalesce(p -> 'rules', '[]'::jsonb);
  v_id uuid;
begin
  if v_slug is null or v_opens is null then raise exception 'bad_edition'; end if;
  select * into old from public.editions where slug = v_slug for update;
  if found and old.finalized_at is not null
     and (old.closes_at <> v_closes or old.opens_at <> v_opens or old.published <> v_pub) then
    raise exception 'edition_final';
  end if;
  if v_pub and exists (
       select 1 from public.editions o
       where o.published and o.slug <> v_slug
         and tstzrange(o.opens_at, o.closes_at) && tstzrange(v_opens, v_closes)) then
    raise exception 'edition_overlap';
  end if;

  insert into public.editions (number, slug, title, brief, rules, opens_at, closes_at, published, cover, accent, is_test)
  values (coalesce((p ->> 'number')::int, (select coalesce(max(number), 0) + 1 from public.editions)),
          v_slug, p ->> 'title', p ->> 'brief', v_rules, v_opens, v_closes, v_pub,
          coalesce(p ->> 'cover', 'landing'), nullif(p ->> 'accent', ''), coalesce((p ->> 'is_test')::boolean, false))
  on conflict (slug) do update set
    title = excluded.title, brief = excluded.brief, rules = excluded.rules,
    opens_at = excluded.opens_at, closes_at = excluded.closes_at,
    published = excluded.published, cover = excluded.cover, accent = excluded.accent
  returning id into v_id;

  insert into public.clip_audit (actor, action, target, detail)
  values (actor, case when old.id is null then 'edition.created' else 'edition.updated' end, v_slug,
          jsonb_build_object('opens_at', v_opens, 'closes_at', v_closes, 'published', v_pub));
  return (select public.clip_edition_json(e) from public.editions e where e.id = v_id);
end $$;

-- The decisive frame and the authorised poster image of a finished edition.
create or replace function public.clip_admin_set_poster(p_slug text, p_seconds integer, p_poster_url text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor text := public.clip_require_admin();
  e public.editions;
begin
  select * into e from public.editions where slug = p_slug for update;
  if not found then raise exception 'edition_not_found'; end if;
  if e.finalized_at is null then raise exception 'edition_not_final'; end if;
  update public.editions set decisive_seconds = p_seconds, poster_url = nullif(btrim(coalesce(p_poster_url, '')), '')
  where id = e.id;
  insert into public.clip_audit (actor, action, target, detail)
  values (actor, 'edition.poster', e.slug, jsonb_build_object('seconds', p_seconds, 'poster_url', p_poster_url));
  return (select public.clip_edition_json(x) from public.editions x where x.id = e.id);
end $$;

create or replace function public.clip_admin_resolve_report(p_id bigint, p_resolution text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor text := public.clip_require_admin();
begin
  update public.clip_reports set resolved_at = now(), resolved_by = actor,
         resolution = nullif(btrim(coalesce(p_resolution, '')), '')
  where id = p_id and resolved_at is null;
  if not found then raise exception 'report_not_found'; end if;
  insert into public.clip_audit (actor, action, target, detail)
  values (actor, 'report.resolved', p_id::text, jsonb_build_object('resolution', p_resolution));
  return jsonb_build_object('ok', true);
end $$;

-- ----------------------------------------------------------------- grants --

do $$
declare f text;
begin
  for f in
    select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'clip\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

grant execute on function public.clip_board(text)   to anon, authenticated;
grant execute on function public.clip_archive()     to anon, authenticated;
grant execute on function public.clip_get(text)     to anon, authenticated;
grant execute on function public.clip_my(text)      to authenticated;
grant execute on function public.clip_submit(text, text, text, text, boolean, text, boolean) to authenticated;
grant execute on function public.clip_withdraw(text)        to authenticated;
grant execute on function public.clip_vote(text, boolean)   to authenticated;
grant execute on function public.clip_report(text, text)    to authenticated;
grant execute on function public.clip_admin_overview()                       to authenticated;
grant execute on function public.clip_admin_moderate(text, text, text)       to authenticated;
grant execute on function public.clip_admin_save_edition(jsonb)              to authenticated;
grant execute on function public.clip_admin_set_poster(text, integer, text)  to authenticated;
grant execute on function public.clip_admin_resolve_report(bigint, text)     to authenticated;

-- ------------------------------------------------------- the first edition --

-- The one row production starts with: the opening challenge, no participants.
-- It opens when this migration runs and closes on the first Sunday 20:00
-- Zurich that leaves it at least five full days.
insert into public.editions (number, slug, title, brief, rules, opens_at, closes_at, published, cover, accent)
values (
  1, 'the-cleanest-landing', 'The Cleanest Landing',
  'One GTA VI clip, 30 seconds at most, showing the jump, the landing and three more seconds of unbroken gameplay.',
  jsonb_build_array(
    'Your own gameplay, captured on PS5 or Xbox Series X|S.',
    '30 seconds or less, uploaded to YouTube (Shorts are fine) as public or unlisted, with embedding allowed.',
    'Show the jump, the landing, and three more seconds of continuous gameplay. No cuts between them.',
    'One entry per player. A moderator checks length, theme and your publishing declaration before it appears.',
    'Voting is free: one vote per account per clip, and you can take it back until the edition closes.',
    'Closes Sunday at 20:00 Zurich time. The ten clips with the most votes make the final board.'),
  now(), public.clip_sunday_close(now() + interval '5 days'), true, 'landing', '#3FD6C6')
on conflict do nothing;

-- The closing, on a clock as well as on the first read after it.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'topten-clip-finalize';
    perform cron.schedule('topten-clip-finalize', '*/5 * * * *', 'select public.clip_finalize_due()');
  end if;
end $$;

-- --------------------------------------------------------------- rollback --
-- Nothing above touches an existing object, so undoing it is removing it:
--
--   select cron.unschedule('topten-clip-finalize');
--   drop function if exists public.clip_board(text), public.clip_archive(), public.clip_get(text),
--     public.clip_my(text), public.clip_submit(text,text,text,text,boolean,text,boolean),
--     public.clip_withdraw(text), public.clip_vote(text,boolean), public.clip_report(text,text),
--     public.clip_admin_overview(), public.clip_admin_moderate(text,text,text),
--     public.clip_admin_save_edition(jsonb), public.clip_admin_set_poster(text,integer,text),
--     public.clip_admin_resolve_report(bigint,text), public.clip_finalize_due(),
--     public.clip_finalize(uuid), public.clip_edition_json(public.editions),
--     public.clip_state(public.editions), public.clip_require_admin(), public.clip_is_admin(),
--     public.clip_sunday_close(timestamptz);
--   drop table if exists public.clip_audit, public.clip_reports, public.edition_results,
--     public.clip_votes, public.entries, public.editions cascade;
--
-- That deletes entries and votes with it. To take the competition off the
-- site and keep the data, revert the front-end commit instead and leave this.
