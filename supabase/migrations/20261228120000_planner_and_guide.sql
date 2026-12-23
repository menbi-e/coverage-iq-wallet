-- Campaign planner and the guide.
--
-- The planner has no money logic of its own. It calls request_story once per
-- story inside one transaction, so all stories are requested or none.

-- The discount each of the next 5 requests would get, in order. The planner
-- shows prices with it. request_story works it out again for every story.
create function public.my_next_discounts()
returns integer[]
language sql
stable
security invoker
set search_path = ''
as $$
  select array_agg(
    case
      when recent.requests + n >= s.volume_discount_from_placement
        then least(s.volume_discount_bps, s.max_discount_bps)
      else 0
    end order by n
  )
  from public.settings s
  cross join lateral (
    select count(*) as requests from public.stories
    where company_id = (select private.my_company_id())
      and status not in ('draft', 'cancelled')
      and free_feature_tier is null
      and requested_at > now() - make_interval(days => s.volume_discount_window_days)
  ) recent
  cross join generate_series(1, 5) n;
$$;

-- p_stories: [{id, publication_id, title, description, expected_charge_fils}].
-- Any problem raises an error, which undoes every story and hold in the plan.
create function public.request_plan(p_user_id uuid, p_budget_fils bigint, p_stories jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  client_company_id uuid := private.require_client(p_user_id);
  wanted integer;
  sent integer;
  ready bigint;
  total bigint := 0;
  item record;
  story public.stories;
begin
  -- A second click waits here until the first one has finished.
  perform private.lock_wallet(client_company_id);
  perform private.expire_wallet(client_company_id);

  if jsonb_typeof(p_stories) is distinct from 'array'
    or jsonb_array_length(p_stories) not between 1 and 5
    or p_budget_fils is null or p_budget_fils <= 0
    or exists (
      select 1
      from jsonb_to_recordset(p_stories) as x(id uuid, publication_id uuid)
      having count(distinct x.id) < count(*) or count(distinct x.publication_id) < count(*)
    ) then
    raise exception 'invalid_plan';
  end if;
  wanted := jsonb_array_length(p_stories);

  -- The same plan sent twice changes nothing. The same ids with other stories
  -- are an old page, and never count as sent.
  select count(*) into sent
  from jsonb_to_recordset(p_stories) as x(id uuid)
  join public.stories s on s.id = x.id and s.company_id = client_company_id and s.status <> 'draft';
  if sent > 0 then
    if wanted = (
      select count(*)
      from jsonb_to_recordset(p_stories) as x(id uuid, publication_id uuid, title text, description text)
      join public.stories s on s.id = x.id and s.company_id = client_company_id
        and s.status <> 'draft' and s.publication_id = x.publication_id
        and s.title = btrim(x.title) and s.description = btrim(x.description)
    ) then
      return wanted;
    end if;
    raise exception 'plan_already_sent';
  end if;

  select coalesce(sum(available_fils), 0) into ready
  from public.credit_parts where company_id = client_company_id;
  if p_budget_fils > ready then
    raise exception 'plan_over_balance';
  end if;

  for item in
    select x.* from rows from (
      jsonb_to_recordset(p_stories)
        as (id uuid, publication_id uuid, title text, description text, expected_charge_fils bigint)
    ) with ordinality as x(id, publication_id, title, description, expected_charge_fils, place)
    order by x.place
  loop
    story := public.request_story(
      p_user_id, item.id, item.publication_id, item.title, item.description,
      null, null, null, item.expected_charge_fils
    );
    -- request_story keeps a draft when there isn't enough credit. A plan doesn't.
    if story.status <> 'requested' then
      raise exception 'plan_over_balance';
    end if;
    total := total + story.charge_fils;
    if total > p_budget_fils then
      raise exception 'plan_over_budget';
    end if;
  end loop;
  return wanted;
end;
$$;

-- The guide can be turned off by each person.
alter table public.profiles add column guide_on boolean not null default true;
grant update (guide_on) on public.profiles to authenticated;

revoke all on function
  public.my_next_discounts(),
  public.request_plan(uuid, bigint, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.my_next_discounts() to authenticated;
-- Server only (the secret key).
grant execute on function public.request_plan(uuid, bigint, jsonb) to service_role;
