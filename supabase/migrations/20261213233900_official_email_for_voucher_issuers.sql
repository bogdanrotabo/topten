-- Only new applications are checked. Existing campaigns and customer wallets are unaffected.
create function tt_private.require_business_domain() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if lower(new.domain) in (
    'privaterelay.appleid.com', 'icloud.com', 'me.com', 'mac.com', 'gmail.com',
    'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com',
    'msn.com', 'ymail.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me',
    'mail.com', 'gmx.com', 'gmx.de', 'web.de'
  ) then
    raise exception 'business_email_required';
  end if;
  return new;
end $$;
revoke execute on function tt_private.require_business_domain() from public, anon, authenticated, service_role;

create trigger require_business_domain before insert on tt_private.offers
for each row execute function tt_private.require_business_domain();
