-- The language of each client: English or Arabic. Empty until they choose one.
alter table public.profiles
  add column language text check (language in ('en', 'ar'));

-- People can change their own row only (the existing policy), and only these columns.
grant update (language) on public.profiles to authenticated;

-- Emails go out in the language of the person who gets them. Staff text and
-- everything an admin reads is English.
create function public.email_language(p_email_id bigint)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when p.role = 'client' and p.language = 'ar' then 'ar' else 'en' end
  from public.emails e
  join public.profiles p on p.id = e.user_id
  where e.id = p_email_id;
$$;

revoke execute on function public.email_language(bigint)
  from public, anon, authenticated, service_role;
-- Server only (the secret key).
grant execute on function public.email_language(bigint) to service_role;
