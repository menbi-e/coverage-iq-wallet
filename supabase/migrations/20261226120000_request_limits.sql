-- Limits on repeated requests: logging in, signing up, requests, promo codes.
-- Moves no money and changes no existing data.

create table public.request_counts (
  -- What is counted and for whom. People and addresses only as a hash.
  key text primary key check (char_length(key) <= 200),
  tries integer not null,
  ends_at timestamptz not null
);
create index request_counts_ends_idx on public.request_counts (ends_at);

-- Counts one try. False when there were too many in this time window.
create function public.count_try(p_key text, p_max integer, p_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  counted integer;
begin
  -- Now and then, forget what is over.
  if random() < 0.02 then
    delete from public.request_counts
    where key in (
      select c.key from public.request_counts c
      where c.ends_at < now() - interval '1 hour'
      limit 1000
      for update skip locked
    );
  end if;

  insert into public.request_counts as c (key, tries, ends_at)
  values (p_key, 1, now() + make_interval(secs => p_seconds))
  on conflict (key) do update
  set tries = case when c.ends_at <= now() then 1 else least(c.tries, 1000000) + 1 end,
      ends_at = case when c.ends_at <= now() then excluded.ends_at else c.ends_at end
  returning tries into counted;
  return counted <= p_max;
end;
$$;

-- As before, but nobody can guess codes one after another: after 20 wrong ones
-- in 10 minutes every code gets the same answer. This is in the database, because
-- clients can also call this function directly.
drop function public.check_promo(text);
create function public.check_promo(p_code text)
returns table (code text, percent_bps integer, problem text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  counter constant text := 'wrong-code:' || (select auth.uid());
begin
  if exists (
    select 1 from public.request_counts c
    where c.key = counter and c.tries >= 20 and c.ends_at > now()
  ) then
    return query select upper(btrim(left(p_code, 40))), null::integer, 'too_many_tries'::text;
    return;
  end if;

  select upper(btrim(left(p_code, 40))),
    case when c.problem is null then least(p.percent_bps, s.max_discount_bps) end,
    c.problem
  into check_promo.code, check_promo.percent_bps, check_promo.problem
  from public.settings s
  left join public.promo_codes p on p.code = upper(btrim(left(p_code, 40)))
  cross join lateral (
    select private.promo_problem(p.id, private.my_company_id()) as problem
  ) c;
  if check_promo.problem = 'promo_not_found' and counter is not null then
    perform public.count_try(counter, 20, 600);
  end if;
  return next;
end;
$$;

-- No policy and no grant on the table on purpose: only these functions use it.
alter table public.request_counts enable row level security;
revoke all on public.request_counts from public, anon, authenticated, service_role;
revoke all on function public.count_try(text, integer, integer), public.check_promo(text)
  from public, anon, authenticated, service_role;
grant execute on function public.check_promo(text) to authenticated;
-- Server only (the secret key).
grant execute on function public.count_try(text, integer, integer) to service_role;
