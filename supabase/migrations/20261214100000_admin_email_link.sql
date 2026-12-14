-- The owner signs in to the admin panel only with an email link sent to the
-- owner address. Google sign-in no longer authorizes this panel.
create or replace function tt_private.admin_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from tt_private.admin_owner a
    join tt_private.verified u on u.id = a.user_id and u.email = a.email
    join auth.sessions s on s.user_id = u.id and s.id::text = (auth.jwt()->>'session_id')
      and s.oauth_client_id is null and (s.not_after is null or s.not_after > now())
    join auth.mfa_amr_claims c on c.session_id = s.id and c.authentication_method in ('otp','magiclink')
    where a.user_id = auth.uid() and lower(auth.jwt()->>'email') = a.email
      and not exists (select 1 from auth.identities other
        where other.user_id = u.id and other.provider not in ('google','email'))
  )
$$;
