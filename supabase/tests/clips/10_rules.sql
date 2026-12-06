-- The rules of the clip competition, asked of the database rather than read
-- off the page. Runs after 00_env.sql and migration 0030.
--
-- Every line prints "ok — …" or "FAILED — …"; the runner fails on the latter.

create or replace function public.t_u(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
insert into auth.users (id, email)
  select public.t_u(n), 'player' || n || '@example.test' from generate_series(1, 20) n
  on conflict do nothing;
insert into auth.users (id, email) values (public.t_u(99), 'owner@example.test') on conflict do nothing;
-- Everybody above signed up with Google. Number 21 did not: an address and a
-- password, typed straight at the auth API.
insert into auth.identities (user_id, provider)
  select id, 'google' from auth.users on conflict do nothing;
insert into auth.users (id, email) values (public.t_u(21), 'throwaway21@example.test') on conflict do nothing;
insert into auth.identities (user_id, provider) values (public.t_u(21), 'email') on conflict do nothing;

-- ------------------------------------------------------------ the clock --
do $$
begin
  perform public.t_ok(public.clip_sunday_close('2026-11-28 12:00+01') = '2026-11-29 20:00+01',
    'a Saturday closes the next day, Sunday 20:00 Zurich');
  perform public.t_ok(public.clip_sunday_close('2026-11-29 20:00+01') = '2026-12-06 20:00+01',
    'at the stroke of the close, the next close is a week on');
  perform public.t_ok(public.clip_sunday_close('2027-03-24 12:00+01') = '2027-03-28 18:00+00',
    'the Sunday the clocks go forward: 20:00 CEST is 18:00 UTC');
  perform public.t_ok(public.clip_sunday_close('2027-03-17 12:00+01') = '2027-03-21 19:00+00',
    'the Sunday before it: 20:00 CET is 19:00 UTC');
  perform public.t_ok(public.clip_sunday_close('2027-10-27 12:00+02') = '2027-10-31 19:00+00',
    'the Sunday the clocks go back: 20:00 CET is 19:00 UTC');
  perform public.t_ok(public.clip_sunday_close('2027-10-20 12:00+02') = '2027-10-24 18:00+00',
    'the Sunday before that: 20:00 CEST is 18:00 UTC');
  perform public.t_ok(
    public.t_err($q$insert into public.editions (number, slug, title, brief, opens_at, closes_at)
      values (50, 'bad-close', 'Bad close', 'A challenge that closes on a Monday.', now(), '2027-01-04 20:00+01')$q$)
      like '%editions_close_sunday_2000_zurich%',
    'an edition that does not close on Sunday 20:00 Zurich cannot be saved');
end $$;

-- ------------------------------------------------- the edition it ships with --
do $$
declare b jsonb;
begin
  perform public.t_as(null);
  b := public.clip_board(null);
  perform public.t_ok(b #>> '{edition,slug}' = 'the-cleanest-landing', 'the front page is the opening edition');
  perform public.t_ok(b #>> '{edition,state}' = 'open', 'and it is open');
  perform public.t_ok(jsonb_array_length(b -> 'entries') = 0, 'with no participants at all');
  perform public.t_ok((select count(*) from public.entries) = 0 and (select count(*) from public.clip_votes) = 0,
    'the migration seeds no entry and no vote');
  perform public.t_ok((b #>> '{edition,closes_at}')::timestamptz >= now() + interval '5 days',
    'it stays open at least five days');
end $$;

-- ------------------------------------------------------------- entering --
do $$
declare r jsonb; c1 text; c2 text;
begin
  perform public.t_as(null);
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','Nova','ps5','Roof to road',false,'AAAAAAAAAA1',true)$q$)
    = 'sign_in_required', 'nobody enters without an account');

  perform public.t_as(public.t_u(1));
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','Nova','ps5','Roof to road',false,'AAAAAAAAAA1',false)$q$)
    = 'rights_required', 'nor without declaring the clip is theirs to publish');
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','Nova','pc','Roof to road',false,'AAAAAAAAAA1',true)$q$)
    = 'bad_platform', 'the platform is PS5 or Xbox');
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','Nova','ps5','Roof to road',false,'not-an-id',true)$q$)
    = 'bad_link', 'a video id that is not one is refused');
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','<b>x</b>','ps5','Roof to road',false,'AAAAAAAAAA1',true)$q$)
    = 'bad_handle', 'a handle with markup in it is refused');

  r := public.clip_submit('the-cleanest-landing', '  Nova  ', 'ps5', 'Roof to road', false, 'AAAAAAAAAA1', true);
  c1 := r ->> 'code';
  perform public.t_ok(r ->> 'status' = 'pending', 'an entry starts as pending');
  perform public.t_ok(public.clip_my('the-cleanest-landing') #>> '{entry,status}' = 'pending', 'and its author can see that');
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','Nova2','ps5','Again',false,'AAAAAAAAAA2',true)$q$)
    = 'already_entered', 'one eligible entry per participant and edition');

  perform public.t_as(public.t_u(2));
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','Other','xbox','Same clip',false,'AAAAAAAAAA1',true)$q$)
    = 'clip_taken', 'the same clip cannot be entered twice');
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','NOVA','xbox','My own',false,'AAAAAAAAAA2',true)$q$)
    = 'handle_taken', 'nor two players under one name');
  r := public.clip_submit('the-cleanest-landing', 'Kestrel', 'xbox', 'Pier jump', true, 'AAAAAAAAAA2', true);
  c2 := r ->> 'code';

  perform public.t_as(null);
  perform public.t_ok(jsonb_array_length(public.clip_board(null) -> 'entries') = 0, 'a pending clip is not on the board');
  perform public.t_ok(public.clip_get(c1) ->> 'status' = 'pending' and public.clip_get(c1) -> 'entry' = 'null'::jsonb,
    'and its link says pending without showing it');
  perform public.t_ok(public.clip_get('nope') is null, 'a link to nothing is nothing');
end $$;

-- ------------------------------------------------------------ moderating --
do $$
declare c1 text; c2 text; c3 text; r jsonb;
begin
  select code into c1 from public.entries where handle = 'Nova';
  select code into c2 from public.entries where handle = 'Kestrel';

  perform public.t_as(public.t_u(3));
  perform public.t_ok(public.t_err(format($q$select public.clip_admin_moderate(%L,'approved')$q$, c1)) = 'admin_required',
    'a signed-in stranger cannot moderate');
  perform public.t_ok(public.t_err($q$select public.clip_admin_overview()$q$) = 'admin_required', 'nor read the queue');
  perform public.t_as(public.t_u(99), 'owner@example.test', false);
  perform public.t_ok(public.t_err(format($q$select public.clip_admin_moderate(%L,'approved')$q$, c1)) = 'admin_required',
    'the owner''s address on a session not made by Google is refused too');

  perform public.t_as(public.t_u(99), 'owner@example.test', true);
  perform public.clip_admin_moderate(c1, 'approved');
  perform pg_sleep(0.01);
  perform public.t_ok(public.t_err(format($q$select public.clip_admin_moderate(%L,'rejected')$q$, c2)) = 'reason_required',
    'a rejection has to say why');
  perform public.clip_admin_moderate(c2, 'rejected', 'Longer than 30 seconds.');
  perform public.t_ok((select count(*) from public.clip_audit where action in ('entry.approved', 'entry.rejected')) = 2,
    'both decisions are in the audit trail');

  -- the way back after a rejection
  perform public.t_as(public.t_u(2));
  perform public.t_ok(public.clip_my('the-cleanest-landing') #>> '{entry,reason}' = 'Longer than 30 seconds.',
    'the author is told why');
  r := public.clip_submit('the-cleanest-landing', 'Kestrel', 'xbox', 'Pier jump, trimmed', true, 'AAAAAAAAAA3', true);
  c3 := r ->> 'code';
  perform public.t_ok(c3 is not null, 'and can send another clip');
  perform public.t_as(public.t_u(99), 'owner@example.test', true);
  perform public.clip_admin_moderate(c3, 'approved');

  perform public.t_as(null);
  perform public.t_ok(jsonb_array_length(public.clip_board(null) -> 'entries') = 2,
    'two approved clips, two rows: no place is invented');
end $$;

-- ----------------------------------------------------------------- voting --
do $$
declare c1 text; c3 text; r jsonb; b jsonb;
begin
  select code into c1 from public.entries where handle = 'Nova';
  select code into c3 from public.entries where handle = 'Kestrel' and status = 'approved';

  perform public.t_as(null);
  perform public.t_ok(public.t_err(format($q$select public.clip_vote(%L,true)$q$, c1)) = 'sign_in_required',
    'a visitor can look but not vote');
  perform public.t_as(public.t_u(1));
  perform public.t_ok(public.t_err(format($q$select public.clip_vote(%L,true)$q$, c1)) = 'own_clip',
    'nobody votes for their own clip');

  perform public.t_as(public.t_u(3));
  r := public.clip_vote(c3, true);
  r := public.clip_vote(c3, true);
  r := public.clip_vote(c3, true);
  perform public.t_ok((r ->> 'votes')::int = 1 and (r ->> 'voted')::boolean,
    'three clicks by one account are one vote');
  r := public.clip_vote(c1, true);
  perform public.t_ok((r ->> 'votes')::int = 1, 'the same account may vote for a second clip');

  -- Nova 1, Kestrel 1: a tie. Nova was approved first.
  b := public.clip_board(null);
  perform public.t_ok(b #>> '{entries,0,handle}' = 'Nova' and (b #>> '{entries,0,rank}')::int = 1,
    'on a tie the clip approved first stands above');

  perform public.t_as(public.t_u(4));
  perform public.clip_vote(c3, true);
  b := public.clip_board(null);
  perform public.t_ok(b #>> '{entries,0,handle}' = 'Kestrel' and (b #>> '{entries,0,votes}')::int = 2,
    'one more vote and the order changes');

  r := public.clip_vote(c3, false);
  r := public.clip_vote(c3, false);
  perform public.t_ok((r ->> 'votes')::int = 1 and not (r ->> 'voted')::boolean,
    'a vote can be taken back, and taking it back twice is not an error');
  perform public.t_ok(public.clip_my('the-cleanest-landing') -> 'votes' = '[]'::jsonb, 'and it is gone from that account''s votes');
  perform public.clip_vote(c3, true);

  perform public.t_ok(public.t_err($q$select public.clip_vote('nope',true)$q$) = 'clip_unavailable', 'there is no voting for a clip that is not there');
  perform public.t_ok(public.t_err(format($q$select public.clip_vote(%L,true)$q$,
    (select code from public.entries where status = 'rejected' limit 1))) = 'clip_unavailable',
    'nor for one that was rejected');
end $$;

-- --------------------------------------------- what the publishable key can do --
do $$
begin
  perform public.t_ok(not has_table_privilege('anon', 'public.entries', 'select')
                  and not has_table_privilege('authenticated', 'public.clip_votes', 'insert')
                  and not has_table_privilege('authenticated', 'public.editions', 'update'),
    'no client role can touch a table directly');
  perform public.t_ok(not has_function_privilege('anon', 'public.clip_vote(text,boolean)', 'execute')
                  and not has_function_privilege('anon', 'public.clip_submit(text,text,text,text,boolean,text,boolean)', 'execute'),
    'the anonymous key cannot call a writer');
  perform public.t_ok(not has_function_privilege('authenticated', 'public.clip_finalize(uuid)', 'execute')
                  and not has_function_privilege('anon', 'public.clip_finalize_due()', 'execute'),
    'nobody outside can run the closing');
  perform public.t_ok(has_function_privilege('anon', 'public.clip_board(text)', 'execute'),
    'anyone can read the board');
  perform public.t_ok((select bool_and(c.relrowsecurity) from pg_class c
      where c.oid in ('public.editions'::regclass, 'public.entries'::regclass, 'public.clip_votes'::regclass,
                      'public.edition_results'::regclass, 'public.clip_reports'::regclass, 'public.clip_audit'::regclass)),
    'row level security is on for all six tables');
end $$;

-- ------------------------------------------------- the close and the archive --
do $$
declare c1 text; c3 text; b jsonb; b2 jsonb; a jsonb; n int; r jsonb;
begin
  select code into c1 from public.entries where handle = 'Nova';
  select code into c3 from public.entries where handle = 'Kestrel' and status = 'approved';

  -- a third player, approved, never voted for
  perform public.t_as(public.t_u(5));
  perform public.clip_submit('the-cleanest-landing', 'Marlow', 'ps5', 'Bridge gap', false, 'AAAAAAAAAA5', true);
  perform public.t_as(public.t_u(99), 'owner@example.test', true);
  perform public.clip_admin_moderate((select code from public.entries where handle = 'Marlow'), 'approved');

  -- Sunday 20:00 Zurich arrives.
  update public.editions set opens_at = '2026-11-16 12:00+01', closes_at = '2026-11-22 20:00+01'
    where slug = 'the-cleanest-landing';

  perform public.t_as(public.t_u(6));
  perform public.t_ok(public.t_err(format($q$select public.clip_vote(%L,true)$q$, c1)) = 'edition_not_open',
    'after the close a vote is refused');
  perform public.t_ok(public.t_err(format($q$select public.clip_vote(%L,false)$q$, c3)) = 'edition_not_open',
    'and so is taking one back');
  perform public.t_ok(public.t_err($q$select public.clip_submit('the-cleanest-landing','Late','ps5','Too late',false,'AAAAAAAAAA9',true)$q$)
    = 'edition_not_open', 'and so is a new entry');

  perform public.t_as(null);
  b := public.clip_board('the-cleanest-landing');
  perform public.t_ok((b ->> 'final')::boolean and b #>> '{edition,state}' = 'final',
    'the first read after the close saves the result');
  perform public.t_ok(b #>> '{entries,0,handle}' = 'Kestrel' and b #>> '{entries,1,handle}' = 'Nova'
                  and b #>> '{entries,2,handle}' = 'Marlow' and jsonb_array_length(b -> 'entries') = 3,
    'the final order: 2 votes, 1 vote, 0 votes');
  perform public.t_ok(b #>> '{edition,winner}' = c3, 'and the winner is recorded on the edition');

  select count(*) into n from public.edition_results;
  perform public.clip_finalize_due();
  perform public.clip_finalize((select id from public.editions where slug = 'the-cleanest-landing'));
  b2 := public.clip_board('the-cleanest-landing');
  perform public.t_ok((select count(*) from public.edition_results) = n
                  and (select count(*) from public.clip_audit where action = 'edition.finalized') = 1
                  and b2 -> 'entries' = b -> 'entries' and b2 -> 'calculated_at' = b -> 'calculated_at',
    'closing it again changes nothing: one result, one audit row, the same timestamp');

  -- a takedown after the close keeps the place and hides the clip
  perform public.t_as(public.t_u(99), 'owner@example.test', true);
  perform public.clip_admin_moderate(c1, 'withdrawn', 'Removed at the uploader''s request.');
  perform public.t_as(null);
  b2 := public.clip_board('the-cleanest-landing');
  perform public.t_ok((b2 #>> '{entries,1,removed}')::boolean and b2 #> '{entries,1,youtube_id}' = 'null'::jsonb
                  and (b2 #>> '{entries,1,rank}')::int = 2,
    'a clip retired after the close keeps its place and loses its video');
  perform public.t_ok(public.clip_get(c1) ->> 'status' = 'approved' and (public.clip_get(c1) #>> '{entry,removed}')::boolean,
    'and its link still opens, on the edition it belonged to');

  -- the poster
  perform public.t_as(public.t_u(99), 'owner@example.test', true);
  r := public.clip_admin_set_poster('the-cleanest-landing', 11, null);
  perform public.t_ok((r ->> 'decisive_seconds')::int = 11, 'the decisive frame is saved with the edition');
  perform public.t_ok(public.t_err($q$select public.clip_admin_set_poster('the-cleanest-landing', 11, 'https://evil.example/x.jpg')$q$)
    like '%poster_url%', 'a poster image from an unknown host is refused');

  -- the next edition opens; the old one becomes the first piece of the archive
  r := public.clip_admin_save_edition(jsonb_build_object(
    'slug', 'funniest-npc-encounter', 'title', 'Funniest NPC Encounter',
    'brief', 'One GTA VI clip, 30 seconds at most, of an NPC doing something nobody scripted.',
    'opens_at', now() - interval '1 hour', 'published', true));
  perform public.t_ok(extract(isodow from ((r ->> 'closes_at')::timestamptz at time zone 'Europe/Zurich')) = 7
                  and ((r ->> 'closes_at')::timestamptz at time zone 'Europe/Zurich')::time = time '20:00',
    'a new edition closes on Sunday 20:00 Zurich without being told to');
  perform public.t_ok(public.t_err($q$select public.clip_admin_save_edition(jsonb_build_object(
    'slug','overlapping','title','Overlapping','brief','An edition that runs at the same time as another.',
    'opens_at', now(), 'published', true))$q$) = 'edition_overlap', 'two published editions cannot run at once');

  perform public.t_as(null);
  perform public.t_ok(public.clip_board(null) #>> '{edition,slug}' = 'funniest-npc-encounter',
    'the open edition takes the front page');
  a := public.clip_archive();
  perform public.t_ok(a #>> '{0,edition,slug}' = 'the-cleanest-landing' and a #>> '{0,winner,handle}' = 'Kestrel'
                  and (a #>> '{0,edition,decisive_seconds}')::int = 11,
    'and the winner''s poster is the first piece of the archive');
  perform public.t_ok(public.clip_get(c3) #>> '{edition,slug}' = 'the-cleanest-landing'
                  and (public.clip_get(c3) #>> '{entry,rank}')::int = 1 and (public.clip_get(c3) ->> 'final')::boolean,
    'an old winner link opens its own edition, with the final place');
  perform public.t_ok(jsonb_array_length(public.clip_board(null) -> 'entries') = 0,
    'an edition with no entries is an empty board, not an error');

  -- the report queue
  perform public.t_as(public.t_u(7));
  perform public.clip_report(c3, 'This is not GTA VI footage.');
  perform public.clip_report(c3, 'This is not GTA VI footage.');
  perform public.t_as(public.t_u(99), 'owner@example.test', true);
  a := public.clip_admin_overview();
  perform public.t_ok(jsonb_array_length(a -> 'reports') = 1, 'a report reaches the admin once, however often it is sent');
  perform public.clip_admin_resolve_report((a #>> '{reports,0,id}')::bigint, 'Checked: it is.');
  perform public.t_ok((select count(*) from public.clip_audit where action = 'report.resolved') = 1, 'and resolving it is audited');
  perform public.t_as(null);
end $$;

-- the old product is where it was
do $$
begin
  perform public.t_ok(not exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'clip_votes' and column_name ilike '%payment%'),
    'a clip vote has nothing to do with a payment');
end $$;

-- ------------------------------------------- only a Google account plays --
-- (migration 0031; edition 2, "funniest-npc-encounter", is open and empty)
do $$
declare c text; i int;
begin
  perform public.t_as(public.t_u(21));
  perform public.t_ok(public.t_err($q$select public.clip_submit('funniest-npc-encounter','Throwaway','ps5','Not from Google',false,'BBBBBBBBB21',true)$q$)
    = 'google_required', 'an account made with an address and a password cannot enter');

  perform public.t_as(public.t_u(10));
  c := public.clip_submit('funniest-npc-encounter', 'Tenth', 'ps5', 'A real entry', false, 'BBBBBBBBB10', true) ->> 'code';
  perform public.t_as(public.t_u(99), 'owner@example.test', true);
  perform public.clip_admin_moderate(c, 'approved');

  perform public.t_as(public.t_u(21));
  perform public.t_ok(public.t_err(format($q$select public.clip_vote(%L,true)$q$, c)) = 'google_required',
    'nor vote');
  perform public.t_ok(public.t_err(format($q$select public.clip_report(%L,'Spam from a throwaway.')$q$, c)) = 'google_required',
    'nor report');
  perform public.t_as(public.t_u(11), null, false);
  perform public.t_ok(public.t_err(format($q$select public.clip_vote(%L,true)$q$, c)) = 'google_required',
    'a Google account on a session that was not made by Google is refused too');
  perform public.t_as(public.t_u(11));
  perform public.t_ok((public.clip_vote(c, true) ->> 'votes')::int = 1, 'and signed in with Google, the same account votes');
  perform public.t_ok((select count(*) from public.clip_votes v join public.entries x on x.id = v.entry_id where x.code = c) = 1,
    'none of the refused attempts left a row behind');

  -- withdrawing and entering again, over and over
  perform public.t_as(public.t_u(12));
  for i in 1..5 loop
    perform public.clip_withdraw(public.clip_submit('funniest-npc-encounter', 'Twelfth', 'xbox', 'Attempt ' || i, false, 'CCCCCCCCC0' || i, true) ->> 'code');
  end loop;
  perform public.t_ok(public.t_err($q$select public.clip_submit('funniest-npc-encounter','Twelfth','xbox','Attempt 6',false,'CCCCCCCCC06',true)$q$)
    = 'too_many_entries', 'a sixth entry by one player in one edition is refused');
  perform public.t_as(null);
end $$;

-- ------------------------------------------- the admin's Accounts tab --
-- (migration 20261206230000) Number 22 signed in with Google and did nothing
-- else: that account has to be on the list too, with zeros.
insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at)
  values (public.t_u(22), 'lurker22@example.test', '{"full_name":"Lurker <b>Two</b>"}', now())
  on conflict do nothing;
insert into auth.identities (user_id, provider) values (public.t_u(22), 'google') on conflict do nothing;
do $$
declare a jsonb; me jsonb; one jsonb;
begin
  perform public.t_as(public.t_u(3));
  perform public.t_ok(public.t_err($q$select public.clip_admin_accounts()$q$) = 'admin_required',
    'a signed-in stranger cannot list the accounts');
  perform public.t_as(public.t_u(99), 'owner@example.test', false);
  perform public.t_ok(public.t_err($q$select public.clip_admin_accounts()$q$) = 'admin_required',
    'nor the owner''s address on a session not made by Google');
  perform public.t_as(null);
  perform public.t_ok(public.t_err($q$select public.clip_admin_accounts()$q$) = 'admin_required',
    'nor somebody signed out');
  perform public.t_ok(not has_function_privilege('anon', 'public.clip_admin_accounts()', 'execute'),
    'the anonymous key cannot even call it');

  perform public.t_as(public.t_u(99), 'owner@example.test', true);
  a := public.clip_admin_accounts();
  perform public.t_ok(jsonb_array_length(a) = (select count(*) from auth.users),
    'the administrator gets one row per account');
  select x into me from jsonb_array_elements(a) x where x ->> 'email' = 'lurker22@example.test';
  perform public.t_ok(me ->> 'name' = 'Lurker <b>Two</b>' and me ->> 'provider' = 'google'
                  and (me ->> 'clips')::int = 0 and (me ->> 'votes')::int = 0 and (me ->> 'reports')::int = 0
                  and me ->> 'last_sign_in_at' is not null,
    'an account that signed in and did nothing is listed, with its name, provider and zeros');
  select x into one from jsonb_array_elements(a) x where x ->> 'email' = 'player1@example.test';
  perform public.t_ok((one ->> 'clips')::int = (select count(*) from public.entries where user_id = public.t_u(1))
                  and (one ->> 'votes')::int = (select count(*) from public.clip_votes where user_id = public.t_u(1))
                  and (one ->> 'clips')::int > 0,
    'a player''s clips and votes are counted');
  perform public.t_ok((select (x ->> 'admin')::boolean from jsonb_array_elements(a) x where x ->> 'email' = 'owner@example.test')
                  and not (one ->> 'admin')::boolean,
    'the administrator''s own account is marked as such, nobody else''s');
  perform public.t_ok((select x ->> 'provider' from jsonb_array_elements(a) x where x ->> 'email' = 'throwaway21@example.test') = 'email',
    'an address-and-password account says so');
  perform public.t_as(null);
end $$;
