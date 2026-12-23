-- Companies and user profiles, created automatically at sign up.

-- Helpers live in a schema that the API does not expose.
create schema if not exists private;
revoke all on schema private from public;

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete restrict,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  -- Copy of the login email, kept in step by a trigger below.
  email text not null,
  role text not null default 'client' check (role in ('client', 'admin')),
  created_at timestamptz not null default now()
);

create index profiles_company_id_idx on public.profiles (company_id);

-- Sign up ---------------------------------------------------------------------

-- Always creates a new company and always a client. The role is never read from
-- the sign-up data, because the person signing up controls that data.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_company_id uuid;
begin
  insert into public.companies (name)
  values (
    coalesce(nullif(left(btrim(new.raw_user_meta_data ->> 'company_name'), 120), ''), 'My company')
  )
  returning id into new_company_id;

  insert into public.profiles (id, company_id, full_name, email)
  values (
    new.id,
    new_company_id,
    coalesce(nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 120), ''), 'New user'),
    coalesce(new.email, '')
  );

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- Row Level Security ----------------------------------------------------------

-- These run with the owner's rights so the policies on profiles do not call
-- themselves in a loop.
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

create function private.my_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select company_id from public.profiles where id = (select auth.uid());
$$;

alter table public.companies enable row level security;
alter table public.profiles enable row level security;

create policy "Read own company, admins read all"
  on public.companies for select to authenticated
  using (id = (select private.my_company_id()) or (select private.is_admin()));

create policy "Rename own company"
  on public.companies for update to authenticated
  using (id = (select private.my_company_id()))
  with check (id = (select private.my_company_id()));

create policy "Read own profile, admins read all"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "Edit own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Admin client list -----------------------------------------------------------

-- Runs with the caller's rights, so Row Level Security still applies.
create function public.search_clients(
  search text default '',
  page_size integer default 25,
  page_number integer default 1
)
returns table (
  id uuid,
  full_name text,
  email text,
  company_name text,
  created_at timestamptz,
  total_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.full_name, p.email, c.name, p.created_at, count(*) over ()
  from public.profiles p
  join public.companies c on c.id = p.company_id
  where (select private.is_admin())
    and p.role = 'client'
    and (
      strpos(lower(c.name), lower(btrim(search))) > 0
      or strpos(lower(p.full_name), lower(btrim(search))) > 0
      or strpos(lower(p.email), lower(btrim(search))) > 0
    )
  order by p.created_at desc, p.id
  limit least(greatest(page_size, 1), 100)
  offset (greatest(page_number, 1)::bigint - 1) * least(greatest(page_size, 1), 100);
$$;

-- Grants ----------------------------------------------------------------------

-- Start from nothing, then allow only what the app uses. Logged-out visitors
-- (anon) get nothing. Only the two name columns can be edited, so nobody can
-- change a role through the API.
revoke all on public.companies, public.profiles from public, anon, authenticated;
grant select on public.companies, public.profiles to authenticated;
grant update (name) on public.companies to authenticated;
grant update (full_name) on public.profiles to authenticated;

revoke all on function public.search_clients(text, integer, integer) from public, anon, authenticated;
grant execute on function public.search_clients(text, integer, integer) to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_admin(), private.my_company_id() to authenticated;
