-- Only a one-way digest of the dedicated Cloudflare ingestion key is stored here.
create table tt_private.visit_gate (
  singleton boolean primary key default true check (singleton),
  key_hash bytea not null,
  started_at timestamptz not null default now()
);
create table tt_private.visit_pages (
  visitor text not null,
  page_id uuid not null,
  seq int not null,
  elapsed_ms int not null,
  visible boolean not null,
  country text,
  city text,
  source text,
  started_at timestamptz not null,
  last_seen timestamptz not null,
  primary key(visitor,page_id)
);
create index visit_pages_started on tt_private.visit_pages(started_at);
alter table tt_private.visit_gate enable row level security;
alter table tt_private.visit_pages enable row level security;
revoke all on tt_private.visit_gate,tt_private.visit_pages from public,anon,authenticated,service_role;

create function tt_private.visit_ping(p_key text,p_visitor text,p_page uuid,p_seq integer,p_elapsed integer,
  p_visible boolean,p_country text,p_city text,p_source text) returns void
language plpgsql security definer set search_path = '' as $$
declare stamp timestamptz:=clock_timestamp();
begin
  if not exists (select from tt_private.visit_gate where key_hash=sha256(convert_to(p_key,'UTF8'))) then
    raise exception 'unavailable' using errcode='42501';
  end if;
  if p_visitor is null or p_visitor !~ '^[a-f0-9]{64}$' or p_page is null
     or p_seq is null or p_seq<1 or p_visible is null or p_elapsed is null or p_elapsed not between 0 and 86400000
     or p_country !~ '^[A-Z]{2}$' or length(p_city)>100 or length(p_source)>253
     or p_source !~ '^[a-z0-9.-]+$' then raise exception 'invalid_visit'; end if;
  insert into tt_private.visit_pages as v
    (visitor,page_id,seq,elapsed_ms,visible,country,city,source,started_at,last_seen)
  values (p_visitor,p_page,p_seq,least(p_elapsed,30000),p_visible,p_country,p_city,p_source,
          stamp-least(p_elapsed,30000)*interval '1 millisecond',stamp)
  on conflict(visitor,page_id) do update set
    seq=excluded.seq, visible=excluded.visible, last_seen=stamp,
    elapsed_ms=greatest(v.elapsed_ms,least(p_elapsed,
      floor(extract(epoch from (stamp-v.started_at))*1000+2000)::bigint))
  where excluded.seq>v.seq;
end $$;

create function public.tt_visit_ping(p_key text,p_visitor text,p_page uuid,p_seq integer,p_elapsed integer,
  p_visible boolean,p_country text,p_city text,p_source text) returns void
language sql security invoker set search_path = '' as $$
  select tt_private.visit_ping(p_key,p_visitor,p_page,p_seq,p_elapsed,p_visible,p_country,p_city,p_source)
$$;
revoke execute on function tt_private.visit_ping(text,text,uuid,integer,integer,boolean,text,text,text),
 public.tt_visit_ping(text,text,uuid,integer,integer,boolean,text,text,text) from public,anon,authenticated,service_role;
grant execute on function tt_private.visit_ping(text,text,uuid,integer,integer,boolean,text,text,text),
 public.tt_visit_ping(text,text,uuid,integer,integer,boolean,text,text,text) to anon;

create function tt_private.admin_visits(p_days integer,p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz;
begin
  if not tt_private.admin_allowed() then raise exception 'admin_forbidden' using errcode='42501'; end if;
  if p_days is null or p_days not in (1,7,30,90) or p_page is null or p_page<0 then raise exception 'invalid_page'; end if;
  since:=((now() at time zone 'Europe/Zurich')::date-(p_days-1))::timestamp at time zone 'Europe/Zurich';
  return (
    with events as (
      select v.*,max(last_seen) over(partition by visitor order by started_at,page_id
        rows between unbounded preceding and 1 preceding) as previous_end
      from tt_private.visit_pages v where started_at>=since
    ), grouped as (
      select e.*,count(*) filter(where previous_end is null or started_at-previous_end>=interval '30 minutes')
        over(partition by visitor order by started_at,page_id) as session_no from events e
    ), visits as materialized (
      select visitor,session_no,min(started_at) started_at,max(last_seen) last_seen,
        (array_agg(country order by started_at,page_id))[1] country,
        (array_agg(city order by started_at,page_id))[1] city,
        (array_agg(source order by started_at,page_id))[1] source,
        count(*) pages, bool_or(visible and last_seen>now()-interval '60 seconds') online,
        least(sum(elapsed_ms),floor(extract(epoch from max(last_seen)-min(started_at))*1000+2000)) as duration_ms
      from grouped group by visitor,session_no
    )
    select jsonb_build_object(
      'since',(select started_at from tt_private.visit_gate),
      'visitors',count(distinct visitor),'visits',count(*),'online',count(distinct visitor) filter(where online),
      'average_ms',round(avg(duration_ms)),
      'items',(select coalesce(jsonb_agg(x),'[]') from (
        select started_at,last_seen,country,city,source,duration_ms,online,pages
        from visits order by started_at desc,visitor,session_no limit 20 offset p_page::bigint*20
      ) x),
      'countries',(select coalesce(jsonb_agg(y),'[]') from (
        select country,count(*) visits from visits group by country order by count(*) desc,country limit 5
      ) y)
    ) from visits
  );
end $$;
create function public.tt_admin_visits(p_days integer default 1,p_page integer default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select tt_private.admin_visits(p_days,p_page)
$$;
revoke execute on function tt_private.admin_visits(integer,integer),public.tt_admin_visits(integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function tt_private.admin_visits(integer,integer),public.tt_admin_visits(integer,integer) to authenticated;

select cron.schedule('tt-visit-retention','15 * * * *',
  $job$delete from tt_private.visit_pages where started_at<now()-interval '90 days'$job$);
