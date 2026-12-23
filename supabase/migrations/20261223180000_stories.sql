-- Publications, story requests, refund requests and client notifications.
--
-- Credit is only ever moved by the wallet functions (hold_credit, release_hold,
-- deduct_hold), called from inside the functions below. That way a story and its
-- money always change together, or not at all.

-- Publications ----------------------------------------------------------------

create table public.publications (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  tier text not null check (tier in ('tier_1', 'business', 'digital')),
  price_fils bigint not null check (price_fils > 0),
  turnaround_days integer not null check (turnaround_days > 0),
  audience text not null check (btrim(audience) <> ''),
  sectors text[] not null check (cardinality(sectors) > 0),
  markets text[] not null check (cardinality(markets) > 0),
  languages text[] not null check (cardinality(languages) > 0),
  -- Hidden publications can't be requested. Existing stories keep going.
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Sample prices.
insert into public.publications
  (name, tier, price_fils, turnaround_days, audience, sectors, markets, languages)
values
  ('The National', 'tier_1', 750000, 14,
   'Decision makers, professionals and residents who follow UAE and world news.',
   '{Business,Government,Technology,Energy,Culture}', '{UAE}', '{English}'),
  ('Gulf News', 'tier_1', 700000, 12,
   'A broad mix of UAE residents, families and working professionals.',
   '{Business,Property,Retail,Education,Lifestyle}', '{UAE}', '{English}'),
  ('Khaleej Times', 'tier_1', 650000, 12,
   'UAE residents and business owners looking for daily news and practical information.',
   '{Business,Property,Finance,Education,Lifestyle}', '{UAE}', '{English}'),
  ('Al Bayan', 'tier_1', 600000, 14,
   'Arabic-speaking readers in the UAE, including government and business leaders.',
   '{Government,Business,Finance,Culture}', '{UAE}', '{Arabic}'),
  ('Arab News', 'tier_1', 700000, 14,
   'English-speaking readers in Saudi Arabia who follow national, business and regional news.',
   '{Business,Government,Energy,Culture}', '{KSA}', '{English}'),
  ('Arabian Business', 'business', 450000, 10,
   'Company owners, senior managers and investors across the Gulf.',
   '{Business,Finance,Property,Technology}', '{UAE,KSA}', '{English}'),
  ('Gulf Business', 'business', 400000, 10,
   'Executives and professionals who follow companies and the economy in the Gulf.',
   '{Business,Finance,Energy,Technology}', '{UAE,KSA}', '{English}'),
  ('Entrepreneur Middle East', 'business', 400000, 14,
   'Founders, small business owners and people planning to start a company.',
   '{Startups,Business,Technology}', '{UAE,KSA}', '{English}'),
  ('Campaign Middle East', 'business', 350000, 7,
   'People who work in advertising, marketing, media and communications.',
   '{Marketing,Media}', '{UAE,KSA}', '{English}'),
  ('Argaam', 'business', 400000, 7,
   'Investors and finance professionals who follow Saudi companies and markets.',
   '{Finance,Business,Energy}', '{KSA}', '{Arabic,English}'),
  ('Caterer Middle East', 'business', 300000, 10,
   'Chefs, restaurant owners, hotel teams and food suppliers.',
   '{Hospitality,"Food and drink"}', '{UAE,KSA}', '{English}'),
  ('Lovin Dubai', 'digital', 200000, 3,
   'Dubai residents who like local news, places to go and stories to share.',
   '{Lifestyle,"Food and drink",Events}', '{UAE}', '{English}'),
  ('What''s On', 'digital', 220000, 5,
   'Residents and visitors looking for restaurants, events and weekend plans.',
   '{Events,"Food and drink",Hospitality,Lifestyle}', '{UAE}', '{English}'),
  ('Savoir Flair', 'digital', 260000, 7,
   'Readers who follow fashion, beauty and luxury in the Middle East.',
   '{Fashion,Beauty,Lifestyle}', '{UAE,KSA}', '{English}'),
  ('Wamda', 'digital', 250000, 7,
   'Startup founders, investors and people who support new companies in the region.',
   '{Startups,Technology,Finance}', '{UAE,KSA}', '{English}');

-- Stories ---------------------------------------------------------------------

create table public.stories (
  -- Made when the request page opens. Sending the same page twice sends the same
  -- id, which is how a double click is recognised.
  id uuid primary key,
  company_id uuid not null references public.companies (id) on delete restrict,
  created_by uuid not null,
  publication_id uuid not null references public.publications (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null check (char_length(btrim(description)) between 1 and 1000),
  files_url text check (files_url ~* '^https?://[^\s]+$' and char_length(files_url) <= 500),
  included_item text check (included_item in ('press_release', 'bio')),

  status text not null default 'draft'
    check (status in ('draft', 'requested', 'pitching', 'secured', 'live', 'cancelled')),

  -- Fixed at request time, so a later price change never touches the story.
  publication_name text,
  publication_tier text,
  turnaround_days integer,
  price_fils bigint,
  discount_bps integer,
  discount_fils bigint,
  discount_reason text check (discount_reason in ('volume')),
  charge_fils bigint,
  hold_id uuid unique references public.holds (id) on delete restrict,

  live_url text check (live_url ~* '^https://[^\s/]+\.[^\s]+$' and char_length(live_url) <= 500),

  -- Who ended it: the client, the agency, or the outlet by not publishing.
  ended_by text check (ended_by in ('client', 'agency', 'outlet')),
  end_reason text check (char_length(end_reason) <= 500),
  -- What the client chose after the outlet didn't publish.
  next_choice text check (next_choice in ('another_outlet', 'keep_credit', 'refund')),
  replaces_story_id uuid references public.stories (id) on delete restrict,

  created_at timestamptz not null default now(),
  requested_at timestamptz,
  pitching_at timestamptz,
  secured_at timestamptz,
  live_at timestamptz,
  cancelled_at timestamptz,

  constraint requested_has_price_and_hold check (
    (status = 'draft') = (hold_id is null)
    and (status = 'draft') = (requested_at is null)
    and (status = 'draft' or (
      publication_name is not null and publication_tier is not null
      and turnaround_days is not null and price_fils is not null
      and discount_bps is not null and discount_fils is not null and charge_fils is not null
      and charge_fils = price_fils - discount_fils and charge_fils > 0
      and (discount_fils > 0) = (discount_reason is not null)
    ))
  ),
  constraint live_has_link check ((status = 'live') = (live_url is not null)),
  constraint cancelled_has_end check (
    (status = 'cancelled') = (ended_by is not null)
    and (ended_by is null or ended_by = 'client' or coalesce(btrim(end_reason), '') <> '')
  ),
  constraint choice_only_after_outlet check (next_choice is null or ended_by = 'outlet')
);

create index stories_company_idx on public.stories (company_id, created_at desc);
create index stories_status_idx on public.stories (status, requested_at);
create index stories_publication_idx on public.stories (publication_id);
create index stories_replaces_idx on public.stories (replaces_story_id);

-- Refund requests -------------------------------------------------------------

create table public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  story_id uuid not null unique references public.stories (id) on delete restrict,
  -- Paid credit only. Bonus credit is never paid out.
  paid_fils bigint not null check (paid_fils > 0),
  status text not null default 'open' check (status in ('open', 'handled')),
  note text check (char_length(note) <= 500),
  handled_by uuid,
  handled_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint handled_has_note check (
    (status = 'handled') = (handled_at is not null)
    and (status = 'open' or coalesce(btrim(note), '') <> '')
  )
);

create index refund_requests_company_idx on public.refund_requests (company_id);
create index refund_requests_open_idx on public.refund_requests (created_at) where status = 'open';

-- Notifications ---------------------------------------------------------------

create table public.notifications (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete restrict,
  story_id uuid not null references public.stories (id) on delete restrict,
  kind text not null check (kind in (
    'requested', 'pitching', 'secured', 'live',
    'cancelled_by_client', 'cancelled_by_agency', 'not_published', 'refund_handled'
  )),
  -- Credit held, charged or released. Empty when no credit moved.
  amount_fils bigint check (amount_fils > 0),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_company_idx on public.notifications (company_id, id desc);
create index notifications_unread_idx on public.notifications (company_id) where read_at is null;
create index notifications_story_idx on public.notifications (story_id);

-- Inner helpers ---------------------------------------------------------------

create function private.format_aed(fils bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(fils / 100, 'FM999,999,999,990')
    || case when fils % 100 = 0 then '' else '.' || lpad((fils % 100)::text, 2, '0') end
    || ' AED';
$$;

create function private.require_admin(p_user_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = p_user_id and role = 'admin') then
    raise exception 'admin_only';
  end if;
end;
$$;

-- The client's company.
create function private.require_client(p_user_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  result uuid;
begin
  select company_id into result from public.profiles where id = p_user_id and role = 'client';
  if not found then
    raise exception 'not_a_client';
  end if;
  return result;
end;
$$;

-- Locks the wallet and then the story, always in that order, and returns the
-- story as it is now.
create function private.lock_story(p_story_id uuid)
returns public.stories
language plpgsql
set search_path = ''
as $$
declare
  story public.stories;
begin
  select * into story from public.stories where id = p_story_id;
  if not found then
    raise exception 'story_not_found';
  end if;
  perform private.lock_wallet(story.company_id);
  select * into story from public.stories where id = p_story_id for update;
  if not found then
    raise exception 'story_not_found';
  end if;
  return story;
end;
$$;

create function private.notify(p_story public.stories, p_kind text, p_amount_fils bigint default null)
returns void
language sql
set search_path = ''
as $$
  insert into public.notifications (company_id, story_id, kind, amount_fils)
  values ((p_story).company_id, (p_story).id, p_kind, p_amount_fils);
$$;

-- What the company's next request gets: its discount, and how many included
-- press releases and bios are left. A cancelled story gives its item back.
create function private.story_terms(
  p_company_id uuid,
  out discount_bps integer,
  out press_releases_left integer,
  out bios_left integer
)
language sql
stable
set search_path = ''
as $$
  select
    case
      when recent.requests + 1 >= s.volume_discount_from_placement
        then least(s.volume_discount_bps, s.max_discount_bps)
      else 0
    end,
    greatest(included.press_releases - used.press_releases, 0)::integer,
    greatest(included.bios - used.bios, 0)::integer
  from public.settings s
  cross join lateral (
    select count(*) as requests from public.stories
    where company_id = p_company_id
      and status not in ('draft', 'cancelled')
      and requested_at > now() - make_interval(days => s.volume_discount_window_days)
  ) recent
  cross join (
    select coalesce(sum(press_releases), 0) as press_releases, coalesce(sum(bios), 0) as bios
    from public.topups where company_id = p_company_id and status = 'paid'
  ) included
  cross join (
    select
      count(*) filter (where included_item = 'press_release') as press_releases,
      count(*) filter (where included_item = 'bio') as bios
    from public.stories
    where company_id = p_company_id and status not in ('draft', 'cancelled')
  ) used;
$$;

-- Ends a story that isn't live and gives the full hold back.
create function private.end_story(
  p_story public.stories,
  p_ended_by text,
  p_reason text,
  p_user_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.stories
  set status = 'cancelled', cancelled_at = now(), ended_by = p_ended_by, end_reason = p_reason
  where id = (p_story).id;

  perform public.release_hold((p_story).hold_id, p_user_id);
  perform private.notify(
    p_story,
    case p_ended_by
      when 'client' then 'cancelled_by_client'
      when 'agency' then 'cancelled_by_agency'
      else 'not_published'
    end,
    (p_story).charge_fils
  );
end;
$$;

-- Client actions --------------------------------------------------------------

-- Requests a story and holds its credit. With too little credit it saves a draft
-- instead, and returns it with the status 'draft'. Sending the same id again
-- returns the story that already exists and holds nothing more.
create function public.request_story(
  p_user_id uuid,
  p_story_id uuid,
  p_publication_id uuid,
  p_title text,
  p_description text,
  p_files_url text,
  p_included_item text,
  p_replaces_story_id uuid,
  p_expected_charge_fils bigint
)
returns public.stories
language plpgsql
security definer
set search_path = ''
as $$
declare
  client_company_id uuid := private.require_client(p_user_id);
  existing public.stories;
  publication public.publications;
  terms record;
  discount bigint;
  charge bigint;
  ready bigint;
  new_hold_id uuid;
  result public.stories;
begin
  -- From here on, only one request per company runs at a time. That keeps the
  -- discount count, the included items and the balance right.
  perform private.lock_wallet(client_company_id);
  perform private.expire_wallet(client_company_id);

  select * into existing from public.stories where id = p_story_id for update;
  if found then
    if existing.company_id <> client_company_id then
      raise exception 'story_not_found';
    end if;
    if existing.status <> 'draft' then
      return existing;
    end if;
  end if;

  select * into publication from public.publications
  where id = p_publication_id and is_active for share;
  if not found then
    raise exception 'publication_unavailable';
  end if;

  if p_replaces_story_id is not null and not exists (
    select 1 from public.stories
    where id = p_replaces_story_id and company_id = client_company_id and ended_by = 'outlet'
  ) then
    raise exception 'story_not_found';
  end if;

  select * into terms from private.story_terms(client_company_id);
  if (p_included_item = 'press_release' and terms.press_releases_left < 1)
    or (p_included_item = 'bio' and terms.bios_left < 1) then
    raise exception 'nothing_included_left';
  end if;

  discount := publication.price_fils * terms.discount_bps / 10000;
  charge := publication.price_fils - discount;
  if charge is distinct from p_expected_charge_fils then
    raise exception 'price_changed';
  end if;

  -- Saved as a draft first. It only becomes a request once the credit is held.
  insert into public.stories (
    id, company_id, created_by, publication_id, title, description, files_url,
    included_item, replaces_story_id
  )
  values (
    p_story_id, client_company_id, p_user_id, publication.id, btrim(p_title),
    btrim(p_description), p_files_url, p_included_item, p_replaces_story_id
  )
  on conflict (id) do update
  set publication_id = excluded.publication_id,
      title = excluded.title,
      description = excluded.description,
      files_url = excluded.files_url,
      included_item = excluded.included_item,
      replaces_story_id = excluded.replaces_story_id
  where stories.company_id = excluded.company_id and stories.status = 'draft'
  returning * into result;
  if not found then
    raise exception 'story_not_found';
  end if;

  select coalesce(sum(available_fils), 0) into ready
  from public.credit_parts where company_id = client_company_id;
  if ready < charge then
    return result;
  end if;

  new_hold_id := public.hold_credit(
    client_company_id,
    charge,
    publication.name || ': ' || result.title || case
      when discount > 0 then format(
        ' (%s%% discount: %s off)',
        trim_scale(terms.discount_bps / 100.0), private.format_aed(discount)
      )
      else ''
    end,
    p_user_id
  );

  update public.stories
  set status = 'requested',
      requested_at = now(),
      publication_name = publication.name,
      publication_tier = publication.tier,
      turnaround_days = publication.turnaround_days,
      price_fils = publication.price_fils,
      discount_bps = terms.discount_bps,
      discount_fils = discount,
      discount_reason = case when discount > 0 then 'volume' end,
      charge_fils = charge,
      hold_id = new_hold_id
  where id = result.id
  returning * into result;

  update public.stories
  set next_choice = 'another_outlet'
  where id = p_replaces_story_id and next_choice is null;

  perform private.notify(result, 'requested', charge);
  return result;
end;
$$;

create function public.delete_draft(p_user_id uuid, p_story_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.stories
  where id = p_story_id
    and company_id = private.require_client(p_user_id)
    and status = 'draft';
end;
$$;

-- Clients can cancel only while the story is still 'requested'.
create function public.cancel_story(p_user_id uuid, p_story_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  client_company_id uuid := private.require_client(p_user_id);
  story public.stories := private.lock_story(p_story_id);
begin
  if story.company_id <> client_company_id then
    raise exception 'story_not_found';
  end if;
  if story.status <> 'requested' then
    raise exception 'too_late_to_cancel';
  end if;
  perform private.end_story(story, 'client', null, p_user_id);
end;
$$;

-- After the outlet didn't publish: keep the credit, or ask for a refund. The
-- third choice, another outlet, is saved by request_story.
create function public.choose_after_not_published(p_user_id uuid, p_story_id uuid, p_choice text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  client_company_id uuid := private.require_client(p_user_id);
  story public.stories := private.lock_story(p_story_id);
  paid bigint;
begin
  if story.company_id <> client_company_id then
    raise exception 'story_not_found';
  end if;
  if p_choice is null or p_choice not in ('keep_credit', 'refund') then
    raise exception 'invalid_choice';
  end if;
  if story.ended_by is distinct from 'outlet' or story.next_choice is not null then
    raise exception 'already_chosen';
  end if;

  update public.stories set next_choice = p_choice where id = story.id;

  if p_choice = 'refund' then
    select coalesce(sum(hp.amount_fils), 0) into paid
    from public.hold_parts hp
    join public.credit_parts cp on cp.id = hp.credit_part_id
    where hp.hold_id = story.hold_id and cp.kind = 'paid';
    if paid = 0 then
      raise exception 'only_bonus';
    end if;
    insert into public.refund_requests (company_id, story_id, paid_fils, created_by)
    values (story.company_id, story.id, paid, p_user_id);
  end if;
end;
$$;

-- Admin actions ---------------------------------------------------------------

-- Moves a story exactly one step forward. Going live charges the held credit in
-- the same transaction, so a story is never live without being charged.
create function public.advance_story(
  p_admin_id uuid,
  p_story_id uuid,
  p_to text,
  p_live_url text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  story public.stories;
begin
  perform private.require_admin(p_admin_id);
  story := private.lock_story(p_story_id);

  if (story.status, p_to) not in (
    ('requested', 'pitching'), ('pitching', 'secured'), ('secured', 'live')
  ) or p_to is null then
    raise exception 'wrong_step';
  end if;
  if p_to = 'live' and (p_live_url is null or p_live_url !~* '^https://[^\s/]+\.[^\s]+$') then
    raise exception 'live_link_required';
  end if;

  update public.stories
  set status = p_to,
      pitching_at = case when p_to = 'pitching' then now() else pitching_at end,
      secured_at = case when p_to = 'secured' then now() else secured_at end,
      live_at = case when p_to = 'live' then now() end,
      live_url = case when p_to = 'live' then p_live_url end
  where id = story.id;

  if p_to = 'live' then
    perform public.deduct_hold(story.hold_id, p_admin_id);
  end if;
  perform private.notify(story, p_to, case when p_to = 'live' then story.charge_fils end);
end;
$$;

-- Ends a story for the agency ('agency') or because the outlet didn't publish
-- ('outlet'). Always needs a reason, and always releases the full hold.
create function public.close_story(
  p_admin_id uuid,
  p_story_id uuid,
  p_ended_by text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  story public.stories;
begin
  perform private.require_admin(p_admin_id);
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason_required';
  end if;
  story := private.lock_story(p_story_id);

  if not coalesce(
    (p_ended_by = 'agency' and story.status in ('requested', 'pitching', 'secured'))
    or (p_ended_by = 'outlet' and story.status in ('pitching', 'secured')),
    false
  ) then
    raise exception 'wrong_step';
  end if;
  perform private.end_story(story, p_ended_by, btrim(p_reason), p_admin_id);
end;
$$;

-- Closes a refund request with a note for the client. It moves no money.
create function public.handle_refund_request(p_admin_id uuid, p_request_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  handled_story_id uuid;
  story public.stories;
begin
  perform private.require_admin(p_admin_id);
  if coalesce(btrim(p_note), '') = '' then
    raise exception 'reason_required';
  end if;

  update public.refund_requests
  set status = 'handled', note = btrim(p_note), handled_by = p_admin_id, handled_at = now()
  where id = p_request_id and status = 'open'
  returning story_id into handled_story_id;
  if not found then
    raise exception 'already_handled';
  end if;

  select * into strict story from public.stories where id = handled_story_id;
  perform private.notify(story, 'refund_handled');
end;
$$;

-- Reading ---------------------------------------------------------------------

-- The caller's own terms for the next request.
create function public.my_story_terms()
returns table (discount_bps integer, press_releases_left integer, bios_left integer)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.story_terms(private.my_company_id());
$$;

-- The admin story list. Runs with the caller's rights, and drafts stay private to
-- the client.
create function public.search_stories(
  search text default '',
  story_status text default null,
  story_tier text default null,
  page_size integer default 25,
  page_number integer default 1
)
returns table (
  id uuid,
  company_name text,
  title text,
  publication_name text,
  status text,
  ended_by text,
  charge_fils bigint,
  requested_at timestamptz,
  total_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id, c.name, s.title, s.publication_name, s.status, s.ended_by, s.charge_fils,
    s.requested_at, count(*) over ()
  from public.stories s
  join public.companies c on c.id = s.company_id
  where (select private.is_admin())
    and s.status <> 'draft'
    and (story_status is null or s.status = story_status)
    and (story_tier is null or s.publication_tier = story_tier)
    and (
      strpos(lower(c.name), lower(btrim(search))) > 0
      or strpos(lower(s.title), lower(btrim(search))) > 0
      or strpos(lower(s.publication_name), lower(btrim(search))) > 0
    )
  order by s.requested_at desc, s.id
  limit least(greatest(page_size, 1), 100)
  offset (greatest(page_number, 1)::bigint - 1) * least(greatest(page_size, 1), 100);
$$;

-- What the agency should do next, oldest first: new requests, stories past their
-- usual turnaround, and open refund requests.
create function public.stories_needing_action()
returns table (
  story_id uuid,
  company_name text,
  title text,
  publication_name text,
  action text,
  since timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select todo.story_id, c.name, s.title, s.publication_name, todo.action, todo.since
  from (
    select id as story_id, 'new' as action, requested_at as since
    from public.stories where status = 'requested'
    union all
    select id, 'late', requested_at + make_interval(days => turnaround_days)
    from public.stories
    where status in ('pitching', 'secured')
      and requested_at + make_interval(days => turnaround_days) < now()
    union all
    select r.story_id, 'refund', r.created_at
    from public.refund_requests r where r.status = 'open'
  ) todo
  join public.stories s on s.id = todo.story_id
  join public.companies c on c.id = s.company_id
  where (select private.is_admin())
  order by todo.since, todo.story_id;
$$;

-- Row Level Security ----------------------------------------------------------

alter table public.publications enable row level security;
alter table public.stories enable row level security;
alter table public.refund_requests enable row level security;
alter table public.notifications enable row level security;

create policy "Read active publications, admins read all"
  on public.publications for select to authenticated
  using (is_active or (select private.is_admin()));

create policy "Read own stories, admins read all but drafts"
  on public.stories for select to authenticated
  using (
    company_id = (select private.my_company_id())
    or (status <> 'draft' and (select private.is_admin()))
  );

create policy "Read own refund requests, admins read all"
  on public.refund_requests for select to authenticated
  using (company_id = (select private.my_company_id()) or (select private.is_admin()));

create policy "Read own notifications"
  on public.notifications for select to authenticated
  using (company_id = (select private.my_company_id()));

create policy "Mark own notifications as read"
  on public.notifications for update to authenticated
  using (company_id = (select private.my_company_id()))
  with check (company_id = (select private.my_company_id()));

-- Grants ----------------------------------------------------------------------

revoke all on
  public.publications, public.stories, public.refund_requests, public.notifications
  from public, anon, authenticated, service_role;
revoke all on sequence public.notifications_id_seq
  from public, anon, authenticated, service_role;

grant select on
  public.publications, public.stories, public.refund_requests, public.notifications
  to authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke all on function
  public.request_story(uuid, uuid, uuid, text, text, text, text, uuid, bigint),
  public.delete_draft(uuid, uuid),
  public.cancel_story(uuid, uuid),
  public.choose_after_not_published(uuid, uuid, text),
  public.advance_story(uuid, uuid, text, text),
  public.close_story(uuid, uuid, text, text),
  public.handle_refund_request(uuid, uuid, text),
  public.my_story_terms(),
  public.search_stories(text, text, text, integer, integer),
  public.stories_needing_action()
  from public, anon, authenticated, service_role;

grant execute on function
  public.my_story_terms(),
  public.search_stories(text, text, text, integer, integer),
  public.stories_needing_action()
  to authenticated;

-- Server only (the secret key).
grant execute on function
  public.request_story(uuid, uuid, uuid, text, text, text, text, uuid, bigint),
  public.delete_draft(uuid, uuid),
  public.cancel_story(uuid, uuid),
  public.choose_after_not_published(uuid, uuid, text),
  public.advance_story(uuid, uuid, text, text),
  public.close_story(uuid, uuid, text, text),
  public.handle_refund_request(uuid, uuid, text)
  to service_role;

revoke all on function
  private.format_aed(bigint),
  private.require_admin(uuid),
  private.require_client(uuid),
  private.lock_story(uuid),
  private.notify(public.stories, text, bigint),
  private.story_terms(uuid),
  private.end_story(public.stories, text, text, uuid)
  from public, anon, authenticated, service_role;
