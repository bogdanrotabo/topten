-- The parts of a Supabase project the clip competition leans on, stood up on
-- a plain Postgres: the three roles, auth.uid()/auth.jwt(), auth.users, and
-- the two objects of the existing admin gate (migration 0008). Everything is
-- "if not exists", so it can follow supabase/tests/00_fixture.sql or stand alone.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text);
-- The columns the admin's Accounts tab reads, as Supabase names them.
alter table auth.users
  add column if not exists created_at timestamptz default now(),
  add column if not exists last_sign_in_at timestamptz,
  add column if not exists raw_user_meta_data jsonb,
  add column if not exists raw_app_meta_data jsonb;
-- Which provider each account signed up through. Migration 0031 reads it.
create table if not exists auth.identities (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  primary key (user_id, provider));
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid $$;

create table if not exists public.admin_emails (email text primary key);
alter table public.admin_emails enable row level security;
insert into public.admin_emails values ('owner@example.test') on conflict do nothing;

-- In production this reads auth.mfa_amr_claims. Here a session id that starts
-- with 0a is "made by Google" and any other is not.
create or replace function public.session_made_by_oauth(p_session uuid) returns boolean
language sql stable as $$ select p_session::text like '0a%' $$;

-- Become somebody for the statements that follow. null signs out.
drop function if exists public.t_as(uuid, text, boolean);
create or replace function public.t_as(p_user uuid, p_email text default null, p_oauth boolean default true)
returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object(
      'sub', p_user, 'email', coalesce(p_email, p_user::text || '@example.test'), 'role', 'authenticated',
      'session_id', case when p_oauth then '0a000000-0000-4000-8000-000000000000'
                         else '1b000000-0000-4000-8000-000000000000' end)::text end, false);
$$;

create or replace function public.t_ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if coalesce(p_cond, false) then raise notice 'ok — %', p_label;
  else raise notice 'FAILED — %', p_label; end if;
end $$;

-- What a function refuses with, or 'no error'.
create or replace function public.t_err(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'no error';
exception when others then return sqlerrm;
end $$;
