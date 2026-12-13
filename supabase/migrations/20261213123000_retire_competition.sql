-- A single statement. Any error rolls the entire retirement back.
do $retire$
declare
  finalizer_id bigint;
  finalizer_command text;
begin
  -- Fail if row security would hide any rows from the checks below.
  set local row_security = off;
  lock table public.editions, public.entries, public.clip_votes,
             public.edition_results, public.clip_reports, public.clip_audit
    in access exclusive mode nowait;

  if (select count(*) from public.editions) <> 2
     or (select count(*) from public.clip_audit) <> 2
     or exists (select 1 from public.entries)
     or exists (select 1 from public.clip_votes)
     or exists (select 1 from public.edition_results)
     or exists (select 1 from public.clip_reports) then
    raise exception 'Competition counts have changed. Retirement cancelled.';
  end if;

  -- The existing account is shared. Check only the count and leave it intact.
  if (select count(*) from auth.users) <> 1 then
    raise exception 'Account count has changed. Retirement cancelled.';
  end if;

  -- Migration 0030 registered this job only on installations with pg_cron.
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    select jobid, command into strict finalizer_id, finalizer_command
      from cron.job where jobname = 'topten-clip-finalize';
    if finalizer_command is distinct from 'select public.clip_finalize_due()' then
      raise exception 'Unexpected finalizer command. Retirement cancelled.';
    end if;
    if cron.unschedule(finalizer_id) is not true then
      raise exception 'Could not unschedule competition finalizer.';
    end if;
  end if;

  drop trigger clip_players_only on public.entries restrict;
  drop trigger clip_players_only on public.clip_votes restrict;
  drop trigger clip_players_only on public.clip_reports restrict;

  drop function
    public.clip_players_only(),
    public.clip_admin_accounts(),
    public.clip_admin_visitors(),
    public.clip_am_i_admin(),
    public.clip_board(text),
    public.clip_archive(),
    public.clip_get(text),
    public.clip_my(text),
    public.clip_submit(text, text, text, text, boolean, text, boolean),
    public.clip_withdraw(text),
    public.clip_vote(text, boolean),
    public.clip_report(text, text),
    public.clip_admin_overview(),
    public.clip_admin_moderate(text, text, text),
    public.clip_admin_save_edition(jsonb),
    public.clip_admin_set_poster(text, integer, text),
    public.clip_admin_resolve_report(bigint, text),
    public.clip_finalize_due(),
    public.clip_finalize(uuid),
    public.clip_edition_json(public.editions),
    public.clip_state(public.editions),
    public.clip_require_admin(),
    public.clip_is_admin(),
    public.clip_sunday_close(timestamptz)
  restrict;

  -- The mutual references between entries and editions are internal to this set.
  drop table public.clip_reports, public.clip_votes, public.edition_results,
             public.clip_audit, public.entries, public.editions restrict;
end;
$retire$;
