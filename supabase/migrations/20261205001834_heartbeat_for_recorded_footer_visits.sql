-- A visible browser can renew a recorded visit without reading visitor rows.
create function footer_metrics.heartbeat(p_session uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_session is null or not exists (
    select 1 from public.site_visits where session_id = p_session::text
  ) then
    return;
  end if;

  insert into public.site_presence as presence (session_id, last_seen)
  values (p_session::text, now())
  on conflict (session_id) do update set last_seen = excluded.last_seen
    where presence.last_seen < now() - interval '10 seconds';

  if random() < 0.02 then
    delete from public.site_presence where last_seen < now() - interval '1 hour';
  end if;
end;
$$;
revoke all on function footer_metrics.heartbeat(uuid) from public;
grant execute on function footer_metrics.heartbeat(uuid) to anon, authenticated, service_role;

create function public.footer_visit_heartbeat(p_session uuid) returns void
language sql volatile security invoker set search_path = ''
as $$ select footer_metrics.heartbeat(p_session); $$;
revoke all on function public.footer_visit_heartbeat(uuid) from public;
grant execute on function public.footer_visit_heartbeat(uuid) to anon, authenticated, service_role;
