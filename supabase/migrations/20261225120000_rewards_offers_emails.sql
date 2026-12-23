-- Tiers and free features, promo codes and offers, nudges and emails.
--
-- Tier progress, used free features and used codes are always counted from the
-- stories, never stored. So a refund or a cancelled story corrects them at once.
-- Emails are only put in a queue here. Sending happens later, outside the
-- transaction, so it can never block or undo a money action.

-- Settings --------------------------------------------------------------------

alter table public.settings
  -- The most expensive story a free feature can be used for.
  add column free_digital_max_fils bigint not null default 260000 check (free_digital_max_fils > 0),
  add column free_business_max_fils bigint not null default 450000 check (free_business_max_fils > 0),
  add column offer_ending_hours integer not null default 48 check (offer_ending_hours > 0);

-- What clients want by email. Receipts and refunds are always sent.
alter table public.profiles
  add column email_story_updates boolean not null default true,
  add column email_reminders boolean not null default true,
  add column email_offers boolean not null default true;

-- Promo codes -----------------------------------------------------------------

create table public.promo_codes (
  id uuid primary key,
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  percent_bps integer not null check (percent_bps between 1 and 10000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  max_uses integer not null check (max_uses between 1 and 100000),
  max_uses_per_client integer not null check (max_uses_per_client between 1 and max_uses),
  is_active boolean not null default true,
  -- Offers are shown to every client on their home page, with a countdown.
  is_offer boolean not null default false,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  created_at timestamptz not null default now(),
  constraint ends_after_start check (ends_at > starts_at)
);

-- Stories ---------------------------------------------------------------------

alter table public.stories
  -- The code that gave the discount. On a draft: the code that was typed in.
  add column promo_code text check (char_length(promo_code) <= 20),
  add column promo_id uuid references public.promo_codes (id) on delete restrict,
  -- The tier whose free feature paid for this story.
  add column free_feature_tier text check (free_feature_tier in ('silver', 'gold', 'platinum')),
  drop constraint stories_discount_reason_check,
  drop constraint requested_has_price_and_hold,
  add constraint stories_discount_reason_check check (discount_reason in ('volume', 'promo')),
  add constraint promo_has_code check (
    coalesce(discount_reason = 'promo', false) = (promo_id is not null)
    and (promo_id is null or promo_code is not null)
  ),
  -- A free feature has a price but no charge, so it has no hold either.
  add constraint requested_has_price_and_hold check (
    (status = 'draft') = (requested_at is null)
    and (hold_id is null) = (status = 'draft' or free_feature_tier is not null)
    and (status <> 'draft' or (free_feature_tier is null and promo_id is null))
    and (status = 'draft' or (
      publication_name is not null and publication_tier is not null
      and turnaround_days is not null and price_fils is not null
      and discount_bps is not null and discount_fils is not null and charge_fils is not null
      and (discount_fils > 0) = (discount_reason is not null)
      and case
        when free_feature_tier is null
          then charge_fils = price_fils - discount_fils and charge_fils > 0
        else charge_fils = 0 and discount_fils = 0
      end
    ))
  );

create index stories_promo_idx on public.stories (promo_id) where promo_id is not null;

-- Tiers -----------------------------------------------------------------------

-- One line per tier. Progress is what was charged for live stories, minus
-- refunds. A free feature is available when its tier is reached now and it was
-- never used. A cancelled story gives its free feature back.
create function private.tier_status(p_company_id uuid)
returns table (
  tier text,
  from_fils bigint,
  progress_fils bigint,
  is_reached boolean,
  feature text,
  max_price_fils bigint,
  given integer,
  used integer,
  available integer,
  has_priority boolean
)
language sql
stable
set search_path = ''
as $$
  select t.tier, t.from_fils, p.fils, p.fils >= t.from_fils, t.feature, t.max_price_fils,
    t.given, u.used,
    case when p.fils >= t.from_fils then greatest(t.given - u.used, 0) else 0 end,
    t.has_priority
  from public.settings s
  cross join (
    select coalesce(sum(charge_fils - refunded_fils), 0)::bigint as fils
    from public.stories where company_id = p_company_id and status = 'live'
  ) p
  cross join lateral (values
    ('silver', s.silver_from_fils, 'digital', s.free_digital_max_fils, s.silver_free_digital_features, false),
    ('gold', s.gold_from_fils, 'digital', s.free_digital_max_fils, s.gold_free_digital_features, true),
    ('platinum', s.platinum_from_fils, 'business', s.free_business_max_fils, s.platinum_free_business_features, true)
  ) t (tier, from_fils, feature, max_price_fils, given, has_priority)
  cross join lateral (
    select count(*)::integer as used from public.stories
    where company_id = p_company_id and free_feature_tier = t.tier
      and status not in ('draft', 'cancelled')
  ) u
  order by t.from_fils;
$$;

-- For the admin lists. False for everyone who isn't an admin.
create function private.is_priority(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.is_admin()) and exists (
    select 1 from private.tier_status(p_company_id) t where t.is_reached and t.has_priority
  );
$$;

-- The client's own tiers. Admins can ask for any client.
create function public.client_rewards(p_company_id uuid)
returns table (
  tier text,
  from_fils bigint,
  progress_fils bigint,
  is_reached boolean,
  feature text,
  max_price_fils bigint,
  given integer,
  used integer,
  available integer,
  has_priority boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.* from private.tier_status(p_company_id) t
  where p_company_id = (select private.my_company_id()) or (select private.is_admin());
$$;

-- Using promo codes -----------------------------------------------------------

-- Why this company can't use the code now, or null if it can. Uses are counted
-- from the stories, so a cancelled or unpublished story gives its use back.
create function private.promo_problem(p_promo_id uuid, p_company_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(coalesce(
    (
      select case
        when now() >= p.ends_at or not p.is_active then 'promo_ended'
        when now() < p.starts_at then 'promo_not_started'
        when u.mine >= p.max_uses_per_client then 'promo_used_by_you'
        when u.everyone >= p.max_uses then 'promo_used_up'
        else ''
      end
      from public.promo_codes p
      cross join lateral (
        select count(*) as everyone, count(*) filter (where company_id = p_company_id) as mine
        from public.stories
        where promo_id = p.id and status not in ('draft', 'cancelled')
      ) u
      where p.id = p_promo_id
    ),
    'promo_not_found'
  ), '');
$$;

create function private.open_offers(p_company_id uuid)
returns table (id uuid, code text, title text, percent_bps integer, ends_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select p.id, p.code, p.title, least(p.percent_bps, s.max_discount_bps), p.ends_at
  from public.promo_codes p
  cross join public.settings s
  where p.is_offer and private.promo_problem(p.id, p_company_id) is null
  order by p.ends_at, p.code;
$$;

create function public.my_offers()
returns table (code text, title text, percent_bps integer, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select o.code, o.title, o.percent_bps, o.ends_at
  from private.open_offers(private.my_company_id()) o;
$$;

-- Checks a code the client typed. Clients can't read the codes themselves.
create function public.check_promo(p_code text)
returns table (code text, percent_bps integer, problem text)
language sql
stable
security definer
set search_path = ''
as $$
  select upper(btrim(p_code)),
    case when c.problem is null then least(p.percent_bps, s.max_discount_bps) end,
    c.problem
  from public.settings s
  left join public.promo_codes p on p.code = upper(btrim(p_code))
  cross join lateral (
    select private.promo_problem(p.id, private.my_company_id()) as problem
  ) c;
$$;

-- For the admin list: how often each code is used, and what it gave away.
create function public.promo_uses()
returns table (promo_id uuid, uses integer, discounts_fils bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.promo_id, count(*)::integer,
    coalesce(sum(s.discount_fils) filter (where s.status = 'live'), 0)::bigint
  from public.stories s
  where (select private.is_admin()) and s.promo_id is not null and s.status <> 'cancelled'
  group by s.promo_id;
$$;

-- Requests --------------------------------------------------------------------

-- A free feature isn't a paid placement, so it doesn't count towards the discount
-- for several stories.
create or replace function private.story_terms(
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
      and free_feature_tier is null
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

create or replace function private.end_story(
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

  if (p_story).hold_id is not null then
    perform public.release_hold((p_story).hold_id, p_user_id);
  end if;
  perform private.notify(
    p_story,
    case p_ended_by
      when 'client' then 'cancelled_by_client'
      when 'agency' then 'cancelled_by_agency'
      else 'not_published'
    end,
    nullif((p_story).charge_fils, 0)
  );
end;
$$;

create or replace function public.advance_story(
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

  if p_to = 'live' and story.hold_id is not null then
    perform public.deduct_hold(story.hold_id, p_admin_id);
  end if;
  perform private.notify(story, p_to, case when p_to = 'live' then nullif(story.charge_fils, 0) end);
  perform private.audit(
    p_admin_id, 'story_moved', story.company_id, story.publication_name || ': ' || story.title,
    jsonb_build_object('status', story.status),
    jsonb_build_object('status', p_to) || case
      when p_to = 'live'
        then jsonb_build_object('live_url', p_live_url, 'charge_fils', story.charge_fils)
      else '{}'
    end,
    null
  );
end;
$$;

-- The reason for the discount is now in the transaction text too.
create or replace function public.log_story(
  p_admin_id uuid,
  p_story_id uuid,
  p_company_id uuid,
  p_publication_id uuid,
  p_title text,
  p_description text,
  p_included_item text,
  p_price_fils bigint,
  p_price_reason text,
  p_status text,
  p_live_url text,
  p_expected_charge_fils bigint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  publication public.publications;
  terms record;
  discount bigint;
  charge bigint;
  before jsonb;
  new_hold_id uuid;
  story public.stories;
  why text;
begin
  perform private.require_admin(p_admin_id);
  perform private.require_client_company(p_company_id);
  if p_status is null or p_status not in ('requested', 'pitching', 'secured', 'live') then
    raise exception 'wrong_step';
  end if;
  if p_status = 'live' and (p_live_url is null or p_live_url !~* '^https://[^\s/]+\.[^\s]+$') then
    raise exception 'live_link_required';
  end if;
  if p_price_fils is null or p_price_fils <= 0 then
    raise exception 'invalid_amount';
  end if;

  perform private.lock_wallet(p_company_id);
  perform private.expire_wallet(p_company_id);

  select * into story from public.stories where id = p_story_id;
  if found then
    if story.company_id <> p_company_id or not story.logged_by_agency then
      raise exception 'story_not_found';
    end if;
    return story.id;
  end if;

  select * into publication from public.publications
  where id = p_publication_id and is_active for share;
  if not found then
    raise exception 'publication_unavailable';
  end if;
  if p_price_fils <> publication.price_fils then
    why := private.require_reason(p_price_reason);
  end if;

  select * into terms from private.story_terms(p_company_id);
  if (p_included_item = 'press_release' and terms.press_releases_left < 1)
    or (p_included_item = 'bio' and terms.bios_left < 1) then
    raise exception 'nothing_included_left';
  end if;

  discount := p_price_fils * terms.discount_bps / 10000;
  charge := p_price_fils - discount;
  if charge is distinct from p_expected_charge_fils then
    raise exception 'price_changed';
  end if;

  before := private.wallet_now(p_company_id);
  new_hold_id := public.hold_credit(
    p_company_id,
    charge,
    publication.name || ': ' || btrim(p_title) || case
      when discount > 0 then format(
        ' (%s%% discount for several stories: %s off)',
        trim_scale(terms.discount_bps / 100.0), private.format_aed(discount)
      )
      else ''
    end,
    p_admin_id
  );

  insert into public.stories (
    id, company_id, created_by, publication_id, title, description, included_item, status,
    publication_name, publication_tier, turnaround_days, price_fils, discount_bps, discount_fils,
    discount_reason, charge_fils, hold_id, live_url, requested_at, pitching_at, secured_at, live_at,
    price_reason, logged_by_agency
  )
  values (
    p_story_id, p_company_id, p_admin_id, publication.id, btrim(p_title), btrim(p_description),
    p_included_item, p_status, publication.name, publication.tier, publication.turnaround_days,
    p_price_fils, terms.discount_bps, discount, case when discount > 0 then 'volume' end, charge,
    new_hold_id, case when p_status = 'live' then p_live_url end, now(),
    case when p_status in ('pitching', 'secured', 'live') then now() end,
    case when p_status in ('secured', 'live') then now() end,
    case when p_status = 'live' then now() end,
    why, true
  )
  returning * into story;

  if p_status = 'live' then
    perform public.deduct_hold(new_hold_id, p_admin_id);
  end if;
  perform private.notify(
    story, case when p_status = 'live' then 'logged_live' else 'logged_hold' end, charge
  );
  perform private.audit(
    p_admin_id, 'story_logged', p_company_id, publication.name || ': ' || story.title,
    before || jsonb_build_object('price_fils', publication.price_fils),
    private.wallet_now(p_company_id) || jsonb_build_object(
      'price_fils', p_price_fils, 'charge_fils', charge, 'status', p_status
    ),
    why
  );
  return story.id;
end;
$$;

-- The old version is replaced because this one takes a promo code or a free
-- feature. Both are optional, so the running app keeps working until it is updated.
drop function public.request_story(uuid, uuid, uuid, text, text, text, text, uuid, bigint);

create function public.request_story(
  p_user_id uuid,
  p_story_id uuid,
  p_publication_id uuid,
  p_title text,
  p_description text,
  p_files_url text,
  p_included_item text,
  p_replaces_story_id uuid,
  p_expected_charge_fils bigint,
  p_promo_code text default null,
  p_use_free_feature boolean default false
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
  promo public.promo_codes;
  problem text;
  free_tier text;
  bps integer;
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

  bps := terms.discount_bps;
  if p_use_free_feature then
    -- The wallet lock above means two clicks can't both see the same free feature.
    select t.tier into free_tier from private.tier_status(client_company_id) t
    where t.feature = publication.tier
      and publication.price_fils <= t.max_price_fils
      and t.available > 0
    order by t.from_fils limit 1;
    if free_tier is null then
      raise exception 'free_feature_unavailable';
    end if;
    bps := 0;
  elsif coalesce(btrim(p_promo_code), '') <> '' then
    -- Locked, so clients requesting at the same time can't go over the total uses.
    select * into promo from public.promo_codes
    where code = upper(btrim(p_promo_code)) for update;
    problem := private.promo_problem(promo.id, client_company_id);
    if problem is not null then
      raise exception '%', problem;
    end if;
    -- The better one, never both. With the same discount the code isn't used up.
    select greatest(bps, least(promo.percent_bps, max_discount_bps)) into bps from public.settings;
  end if;
  discount := publication.price_fils * bps / 10000;
  charge := case when free_tier is null then publication.price_fils - discount else 0 end;
  if bps = terms.discount_bps or discount = 0 then
    promo := null;
  end if;
  if charge is distinct from p_expected_charge_fils then
    raise exception 'price_changed';
  end if;

  -- Saved as a draft first. It only becomes a request once the credit is held.
  insert into public.stories (
    id, company_id, created_by, publication_id, title, description, files_url,
    included_item, replaces_story_id, promo_code
  )
  values (
    p_story_id, client_company_id, p_user_id, publication.id, btrim(p_title),
    btrim(p_description), p_files_url, p_included_item, p_replaces_story_id,
    nullif(left(upper(btrim(p_promo_code)), 20), '')
  )
  on conflict (id) do update
  set publication_id = excluded.publication_id,
      title = excluded.title,
      description = excluded.description,
      files_url = excluded.files_url,
      included_item = excluded.included_item,
      replaces_story_id = excluded.replaces_story_id,
      promo_code = excluded.promo_code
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

  if charge > 0 then
    new_hold_id := public.hold_credit(
      client_company_id,
      charge,
      publication.name || ': ' || result.title || case
        when discount > 0 then format(
          ' (%s%% discount %s: %s off)',
          trim_scale(bps / 100.0),
          case when promo.id is null then 'for several stories' else 'with code ' || promo.code end,
          private.format_aed(discount)
        )
        else ''
      end,
      p_user_id
    );
  end if;

  update public.stories
  set status = 'requested',
      requested_at = now(),
      publication_name = publication.name,
      publication_tier = publication.tier,
      turnaround_days = publication.turnaround_days,
      price_fils = publication.price_fils,
      discount_bps = bps,
      discount_fils = discount,
      discount_reason = case
        when discount = 0 then null
        when promo.id is null then 'volume'
        else 'promo'
      end,
      promo_id = promo.id,
      promo_code = promo.code,
      free_feature_tier = free_tier,
      charge_fils = charge,
      hold_id = new_hold_id
  where id = result.id
  returning * into result;

  update public.stories
  set next_choice = 'another_outlet'
  where id = p_replaces_story_id and next_choice is null;

  perform private.notify(result, 'requested', nullif(charge, 0));
  return result;
end;
$$;

-- Cash refund warning ---------------------------------------------------------

-- The same lines as before, but by story, so the client can see them before
-- asking for the refund.
create function private.story_refund_lines(p_story_id uuid)
returns table (
  topup_id uuid,
  receipt_number bigint,
  stripe_payment_intent_id text,
  paid_part_id uuid,
  paid_fils bigint,
  vat_fils bigint,
  bonus_part_id uuid,
  bonus_fils bigint
)
language sql
stable
set search_path = ''
as $$
  select
    t.id, t.receipt_number, t.stripe_payment_intent_id, cp.id, amount.fils,
    greatest(
      (2 * t.vat_fils * (sent.paid + amount.fils) + t.credit_fils) / (2 * t.credit_fils) - sent.vat, 0
    )::bigint,
    bonus.id, coalesce(bonus.available_fils, 0)
  from public.stories s
  left join public.refund_requests r on r.story_id = s.id
  join public.hold_parts hp on hp.hold_id = s.hold_id
  join public.credit_parts cp on cp.id = hp.credit_part_id and cp.kind = 'paid'
  join public.topups t on t.id = cp.topup_id
  cross join lateral (
    -- Everything already sent, or on its way, from the same top-up.
    select
      coalesce(sum(c.paid_fils), 0)::bigint as paid,
      coalesce(sum(c.vat_fils), 0)::bigint as vat,
      coalesce(sum(c.paid_fils) filter (where c.request_id = r.id), 0)::bigint as this_request
    from public.cash_refunds c where c.topup_id = t.id and c.status <> 'failed'
  ) sent
  cross join lateral (
    select least(hp.amount_fils - sent.this_request, cp.available_fils) as fils
  ) amount
  left join public.credit_parts bonus
    on bonus.topup_id = t.id and bonus.kind = 'bonus'
    and bonus.available_fils > 0 and bonus.expires_at > now()
  where s.id = p_story_id and cp.expires_at > now() and amount.fils > 0
  order by cp.created_at, t.id;
$$;

create or replace function private.refund_lines(p_request_id uuid)
returns table (
  topup_id uuid,
  receipt_number bigint,
  stripe_payment_intent_id text,
  paid_part_id uuid,
  paid_fils bigint,
  vat_fils bigint,
  bonus_part_id uuid,
  bonus_fils bigint
)
language sql
stable
set search_path = ''
as $$
  select l.* from public.refund_requests r, private.story_refund_lines(r.story_id) l
  where r.id = p_request_id;
$$;

-- What a refund of the client's own story would pay back and remove, as of now.
create function public.my_refund_preview(p_story_id uuid)
returns table (paid_fils bigint, vat_fils bigint, bonus_fils bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(l.paid_fils), 0)::bigint, coalesce(sum(l.vat_fils), 0)::bigint,
    coalesce(sum(l.bonus_fils), 0)::bigint
  from public.stories s, private.story_refund_lines(s.id) l
  where s.id = p_story_id and s.company_id = (select private.my_company_id())
    and s.ended_by = 'outlet';
$$;

-- Nudges ----------------------------------------------------------------------

-- The wording. Words between curly brackets are filled in with the exact numbers.
create table public.nudge_messages (
  kind text primary key
    check (kind in ('tier_close', 'low_balance', 'credit_expiring', 'offer_ending')),
  is_on boolean not null default true,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 1 and 300),
  version integer not null default 1
);

insert into public.nudge_messages (kind, title, body) values
  ('tier_close', 'You''re close to {tier}', 'Spend another {amount} to unlock {perk}.'),
  ('low_balance', 'Your balance is low', 'You have {amount} ready to spend. Top up to keep your stories moving.'),
  ('credit_expiring', 'Some of your credit expires soon', '{amount} expires soon, starting on {date}. Use it before then to keep it.'),
  ('offer_ending', '{percent} off ends soon', 'Use code {code} before {date} to get {percent} off a story.');

create function private.nudge_words(p_kind text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'tier_close' then '{amount,tier,perk}'
    when 'low_balance' then '{amount}'
    when 'credit_expiring' then '{amount,date}'
    when 'offer_ending' then '{percent,code,date}'
  end::text[];
$$;

create function private.fill_words(p_text text, p_words jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  word record;
begin
  for word in select key, value from jsonb_each_text(p_words) loop
    p_text := replace(p_text, '{' || word.key || '}', word.value);
  end loop;
  return p_text;
end;
$$;

-- What is true for this company right now. The app and the emails both use this,
-- so a nudge can never be shown or sent once it is no longer true. The key tells
-- two nudges of the same kind apart, for example two tiers.
create function private.current_nudges(p_company_id uuid)
returns table (kind text, key text, title text, body text)
language sql
stable
set search_path = ''
as $$
  with tiers as (
    select * from private.tier_status(p_company_id)
  ), next_tier as (
    select t.*, t.from_fils - t.progress_fils as gap,
      t.has_priority and not exists (
        select 1 from tiers o where o.is_reached and o.has_priority
      ) as new_priority
    from tiers t where not t.is_reached order by t.from_fils limit 1
  ), wallet as (
    select
      count(*) as parts,
      coalesce(sum(cp.available_fils) filter (where cp.expires_at > now()), 0)::bigint as ready,
      coalesce(sum(cp.available_fils) filter (where cp.expires_at > now() and cp.expires_at <= w.until), 0)::bigint as expiring,
      min(cp.expires_at) filter (
        where cp.available_fils > 0 and cp.expires_at > now() and cp.expires_at <= w.until
      ) as next_expiry
    from public.credit_parts cp
    cross join (
      select now() + make_interval(days => expiry_warning_days) as until from public.settings
    ) w
    where cp.company_id = p_company_id
  ), due (kind, key, words) as (
    select 'tier_close', n.tier, jsonb_build_object(
      'amount', private.format_aed(n.gap),
      'tier', initcap(n.tier),
      'perk', coalesce(
        nullif(concat_ws(
          ' and ',
          case
            when n.given - n.used = 1 then 'a free feature placement'
            when n.given - n.used > 1 then (n.given - n.used) || ' free feature placements'
          end,
          case when n.new_priority then 'priority pitching' end
        ), ''),
        'the ' || initcap(n.tier) || ' tier'
      )
    )
    from next_tier n, public.settings s
    where n.progress_fils > 0 and n.gap <= s.tier_nudge_fils
    union all
    -- Clients who never had credit aren't running low, they haven't started.
    select 'low_balance', '', jsonb_build_object('amount', private.format_aed(w.ready))
    from wallet w, public.settings s
    where w.parts > 0 and w.ready < s.low_balance_fils
    union all
    select 'credit_expiring', '', jsonb_build_object(
      'amount', private.format_aed(w.expiring),
      'date', to_char(w.next_expiry at time zone 'Asia/Dubai', 'FMDD Mon YYYY')
    )
    from wallet w where w.expiring > 0
    union all
    -- Only when the code would really give this client a better price.
    select 'offer_ending', o.id::text, jsonb_build_object(
      'percent', trim_scale(o.percent_bps / 100.0) || '%',
      'code', o.code,
      'date', to_char(o.ends_at at time zone 'Asia/Dubai', 'FMDD Mon, HH24:MI')
    )
    from private.open_offers(p_company_id) o, public.settings s,
      private.story_terms(p_company_id) terms
    where o.ends_at <= now() + make_interval(hours => s.offer_ending_hours)
      and o.percent_bps > terms.discount_bps
  )
  select d.kind, d.key, private.fill_words(m.title, d.words), private.fill_words(m.body, d.words)
  from due d join public.nudge_messages m on m.kind = d.kind and m.is_on;
$$;

create function private.my_nudges()
returns table (kind text, key text, title text, body text)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.current_nudges(private.my_company_id());
$$;

create function public.my_nudges()
returns table (kind text, key text, title text, body text)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.my_nudges();
$$;

alter table public.notifications
  add column nudge_kind text references public.nudge_messages (kind),
  add column nudge_key text,
  drop constraint notifications_kind_check,
  drop constraint only_credit_has_no_story,
  add constraint notifications_kind_check check (kind in (
    'requested', 'pitching', 'secured', 'live',
    'cancelled_by_client', 'cancelled_by_agency', 'not_published', 'refund_handled',
    'logged_hold', 'logged_live', 'story_refunded', 'credit_added', 'credit_removed',
    'refund_declined', 'refund_paid', 'refund_failed', 'nudge'
  )),
  add constraint only_credit_has_no_story check (
    (story_id is null) = (kind in ('credit_added', 'credit_removed', 'nudge'))
  ),
  add constraint nudge_has_kind check (
    (kind = 'nudge') = (nudge_kind is not null) and (nudge_kind is null) = (nudge_key is null)
  );

-- A nudge that is no longer true disappears for the client.
drop policy "Read own notifications" on public.notifications;
create policy "Read own notifications, nudges only while true"
  on public.notifications for select to authenticated
  using (
    company_id = (select private.my_company_id())
    and (
      nudge_kind is null
      or (nudge_kind, nudge_key) in (select n.kind, n.key from private.my_nudges() n)
    )
  );

-- One row that remembers when the background work last ran.
create table public.job_state (
  id boolean primary key default true check (id),
  nudges_run_at timestamptz not null default '-infinity',
  -- Set when the mail server can't be reached, so it isn't asked again and again.
  emails_paused_until timestamptz,
  emails_error text
);

insert into public.job_state default values;

-- Makes new nudges for every client. Safe to call at any time: it works at most
-- once an hour, and never repeats the same nudge within 7 days.
create function public.run_nudges()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  client record;
  nudge record;
begin
  update public.job_state set nudges_run_at = now()
  where nudges_run_at <= now() - interval '1 hour';
  if not found then
    return;
  end if;

  for client in select distinct company_id from public.profiles where role = 'client' loop
    for nudge in
      select n.kind, n.key from private.current_nudges(client.company_id) n
      where not exists (
        select 1 from public.notifications o
        where o.company_id = client.company_id and o.nudge_kind = n.kind and o.nudge_key = n.key
          and o.created_at > now() - interval '7 days'
      )
    loop
      -- The new one replaces the old one in the list.
      delete from public.notifications
      where company_id = client.company_id and nudge_kind = nudge.kind and nudge_key = nudge.key;
      insert into public.notifications (company_id, kind, nudge_kind, nudge_key)
      values (client.company_id, 'nudge', nudge.kind, nudge.key);
    end loop;
  end loop;
end;
$$;

-- Emails ----------------------------------------------------------------------

create table public.emails (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- 'money' is for receipts and refunds, which are always sent.
  category text not null check (category in ('story', 'money', 'reminder', 'offer')),
  notification_id bigint references public.notifications (id) on delete cascade,
  topup_id uuid references public.topups (id) on delete restrict,
  -- queued:  waiting for its next try
  -- sending: handed to the mail server right now
  -- sent
  -- failed:  the mail server refused it too often
  -- unknown: the connection broke at the last moment. It may have arrived, so it
  --          is never sent again.
  -- skipped: no longer true, too old, or switched off by the client
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'failed', 'unknown', 'skipped')),
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  constraint one_source check ((notification_id is null) <> (topup_id is null)),
  unique (notification_id, user_id),
  unique (topup_id, user_id)
);

create index emails_waiting_idx on public.emails (next_try_at) where status in ('queued', 'sending');
create index emails_company_idx on public.emails (company_id);

-- Runs inside the money action, so a problem here is only written to the log.
create function private.queue_notification_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind not in ('credit_added', 'credit_removed', 'refund_handled') then
    insert into public.emails (company_id, user_id, category, notification_id)
    select new.company_id, p.id,
      case
        when new.nudge_kind = 'offer_ending' then 'offer'
        when new.kind = 'nudge' then 'reminder'
        when new.kind in ('story_refunded', 'refund_declined', 'refund_paid', 'refund_failed') then 'money'
        else 'story'
      end,
      new.id
    from public.profiles p where p.company_id = new.company_id and p.role = 'client';
  end if;
  return null;
exception when others then
  raise warning 'Could not queue email: %', sqlerrm;
  return null;
end;
$$;

create trigger notifications_email
  after insert on public.notifications
  for each row execute function private.queue_notification_email();

create function private.queue_receipt_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.emails (company_id, user_id, category, topup_id)
  select new.company_id, p.id, 'money', new.id
  from public.profiles p where p.company_id = new.company_id and p.role = 'client';
  return null;
exception when others then
  raise warning 'Could not queue receipt: %', sqlerrm;
  return null;
end;
$$;

create trigger topups_receipt_email
  after update on public.topups
  for each row when (new.status = 'paid' and old.status <> 'paid')
  execute function private.queue_receipt_email();

-- Is there anything to send now? Also closes emails whose sender disappeared.
create function public.emails_due()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.emails
  set status = 'unknown', error = 'Sending stopped halfway'
  where status = 'sending' and claimed_at < now() - interval '15 minutes';

  return exists (select 1 from public.emails where status = 'queued' and next_try_at <= now())
    and not exists (select 1 from public.job_state where emails_paused_until > now());
end;
$$;

-- Hands out one email to send, or null. Two senders never get the same one.
-- Everything is checked again here: the client's choices, and if a nudge is still
-- true, with the amounts of this moment.
create function public.claim_email()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  email public.emails;
  person public.profiles;
  note public.notifications;
  content jsonb;
begin
  loop
    select * into email from public.emails
    where status = 'queued' and next_try_at <= now()
    order by next_try_at, id limit 1 for update skip locked;
    if not found then
      return null;
    end if;

    select * into person from public.profiles where id = email.user_id;
    content := null;
    if email.created_at > now() - make_interval(
        days => case when email.category = 'money' then 14 else 3 end
      )
      and (case email.category
        when 'story' then person.email_story_updates
        when 'reminder' then person.email_reminders
        when 'offer' then person.email_offers
        else true
      end)
    then
      if email.topup_id is not null then
        select jsonb_build_object('type', 'receipt', 'topup', to_jsonb(t)) into content
        from public.topups t where t.id = email.topup_id;
      else
        select * into note from public.notifications where id = email.notification_id;
        if note.kind = 'nudge' then
          select jsonb_build_object('type', 'nudge', 'nudge', to_jsonb(n)) into content
          from private.current_nudges(email.company_id) n
          where n.kind = note.nudge_kind and n.key = note.nudge_key;
        else
          select jsonb_build_object(
            'type', 'story', 'kind', note.kind, 'amount_fils', note.amount_fils,
            'story', to_jsonb(s),
            'reason', case note.kind
              when 'story_refunded' then (
                select r.reason from public.story_refunds r
                where r.story_id = s.id and r.created_at = note.created_at limit 1
              )
              when 'refund_declined' then (
                select r.note from public.refund_requests r where r.story_id = s.id
              )
              when 'cancelled_by_agency' then s.end_reason
              when 'not_published' then s.end_reason
            end
          ) into content
          from public.stories s where s.id = note.story_id;
        end if;
      end if;
    end if;

    if content is null then
      update public.emails set status = 'skipped' where id = email.id;
      continue;
    end if;
    update public.emails
    set status = 'sending', attempts = attempts + 1, claimed_at = now()
    where id = email.id;
    return content || jsonb_build_object(
      'id', email.id, 'to_email', person.email, 'to_name', person.full_name
    );
  end loop;
end;
$$;

-- What happened: 'sent', 'refused' (certainly not sent, so try again later) or
-- 'unknown' (it may have arrived, so never again).
create function public.finish_email(p_email_id bigint, p_outcome text, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_outcome is null or p_outcome not in ('sent', 'refused', 'unknown') then
    raise exception 'invalid_status';
  end if;
  update public.emails
  set status = case
        when p_outcome <> 'refused' then p_outcome
        when attempts >= 6 then 'failed'
        else 'queued'
      end,
      sent_at = case when p_outcome = 'sent' then now() end,
      -- After 5, 15, 45, 135 and 405 minutes.
      next_try_at = now() + interval '5 minutes' * power(3, least(attempts, 6) - 1),
      error = left(p_error, 300)
  where id = p_email_id and status = 'sending';
end;
$$;

-- After trying to log in to the mail server. Null means it worked.
create function public.set_email_connection(p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.job_state
  set emails_error = left(p_error, 300),
      emails_paused_until = case when p_error is not null then now() + interval '10 minutes' end
  where id and (p_error is not null or emails_error is not null);
$$;

-- For the admin overview.
create function public.email_health()
returns table (waiting integer, not_sent integer, connection_error text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*) from public.emails where status = 'queued')::integer,
    (select count(*) from public.emails
      where status in ('failed', 'unknown') and created_at > now() - interval '7 days')::integer,
    j.emails_error
  from public.job_state j where (select private.is_admin());
$$;

-- Admin changes ---------------------------------------------------------------

alter table public.audit_log
  drop constraint audit_log_action_check,
  add constraint audit_log_action_check check (action in (
    'story_logged', 'story_moved', 'story_closed', 'story_refunded',
    'credit_added', 'credit_removed',
    'refund_approved', 'refund_declined', 'cash_refund_paid', 'cash_refund_failed',
    'publication_added', 'publication_changed', 'rules_changed',
    'promo_added', 'promo_changed', 'nudge_changed'
  ));

-- Only what is different. Stops when nothing is.
create function private.what_changed(p_old jsonb, p_new jsonb, out before jsonb, out after jsonb)
language plpgsql
immutable
set search_path = ''
as $$
begin
  select jsonb_object_agg(n.key, o.value) filter (where o.value is not null),
    jsonb_object_agg(n.key, n.value)
  into before, after
  from jsonb_each(p_new) n
  left join jsonb_each(p_old) o on o.key = n.key
  where o.value is distinct from n.value and n.key not in ('id', 'created_at', 'version');
  if after is null then
    raise exception 'nothing_changed';
  end if;
end;
$$;

-- Adds or changes a promo code. Stories that used it keep their discount.
create function public.save_promo(
  p_admin_id uuid,
  p_promo_id uuid,
  p_code text,
  p_title text,
  p_percent_bps integer,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_max_uses integer,
  p_max_uses_per_client integer,
  p_is_active boolean,
  p_is_offer boolean,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  old public.promo_codes;
  new public.promo_codes;
  change record;
  why text;
begin
  perform private.require_admin(p_admin_id);
  select * into old from public.promo_codes where id = p_promo_id for update;
  if old.id is not null then
    why := private.require_reason(p_reason);
    if old.code <> upper(btrim(p_code)) then
      raise exception 'code_is_fixed';
    end if;
  elsif p_ends_at <= now() then
    raise exception 'promo_already_over';
  end if;
  if p_percent_bps is distinct from old.percent_bps
    and p_percent_bps > (select max_discount_bps from public.settings) then
    raise exception 'promo_too_high';
  end if;

  begin
    insert into public.promo_codes (
      id, code, title, percent_bps, starts_at, ends_at, max_uses, max_uses_per_client,
      is_active, is_offer
    )
    values (
      p_promo_id, upper(btrim(p_code)), btrim(p_title), p_percent_bps, p_starts_at, p_ends_at,
      p_max_uses, p_max_uses_per_client, p_is_active, p_is_offer
    )
    on conflict (id) do update
    set title = excluded.title, percent_bps = excluded.percent_bps,
        starts_at = excluded.starts_at, ends_at = excluded.ends_at,
        max_uses = excluded.max_uses, max_uses_per_client = excluded.max_uses_per_client,
        is_active = excluded.is_active, is_offer = excluded.is_offer
    returning * into new;
  exception
    when unique_violation then raise exception 'code_taken';
    when check_violation or not_null_violation then raise exception 'invalid_promo';
  end;

  select * into change from private.what_changed(
    case when old.id is not null then to_jsonb(old) else '{}' end, to_jsonb(new)
  );
  perform private.audit(
    p_admin_id, case when old.id is null then 'promo_added' else 'promo_changed' end,
    null, new.code, change.before, change.after, why
  );
end;
$$;

create function public.save_nudge(
  p_admin_id uuid,
  p_kind text,
  p_version integer,
  p_is_on boolean,
  p_title text,
  p_body text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  old public.nudge_messages;
  new public.nudge_messages;
  change record;
  why text;
begin
  perform private.require_admin(p_admin_id);
  why := private.require_reason(p_reason);
  select * into old from public.nudge_messages where kind = p_kind for update;
  if not found then
    raise exception 'invalid_choice';
  end if;
  if old.version is distinct from p_version then
    raise exception 'rules_changed_meanwhile';
  end if;
  if exists (
    select 1 from regexp_matches(p_title || ' ' || p_body, '\{([^{}]*)\}', 'g') found (word)
    where not (found.word[1] = any (private.nudge_words(p_kind)))
  ) or translate(regexp_replace(p_title || p_body, '\{[^{}]*\}', '', 'g'), '{}', '')
    <> regexp_replace(p_title || p_body, '\{[^{}]*\}', '', 'g') then
    raise exception 'unknown_word';
  end if;

  begin
    update public.nudge_messages
    set is_on = p_is_on, title = btrim(p_title), body = btrim(p_body), version = old.version + 1
    where kind = p_kind returning * into new;
  exception when check_violation or not_null_violation then
    raise exception 'invalid_nudge';
  end;

  select * into change from private.what_changed(to_jsonb(old), to_jsonb(new));
  perform private.audit(p_admin_id, 'nudge_changed', null, p_kind, change.before, change.after, why);
end;
$$;

-- Now also tiers, free features and nudge levels.
create or replace function public.update_rules(
  p_admin_id uuid,
  p_version integer,
  p_changes jsonb,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  editable constant text[] := '{bonus_1_from_fils,bonus_1_bps,bonus_2_from_fils,bonus_2_bps,
    volume_discount_bps,volume_discount_from_placement,volume_discount_window_days,max_discount_bps,
    vat_bps,first_topup_min_fils,topup_min_fils,credit_valid_months,expiry_warning_days,
    returned_credit_days,low_balance_fils,
    silver_from_fils,silver_free_digital_features,gold_from_fils,
    gold_free_digital_features,platinum_from_fils,platinum_free_business_features,
    free_digital_max_fils,free_business_max_fils,tier_nudge_fils,
    offer_ending_hours}';
  old public.settings;
  new public.settings;
  why text;
  before jsonb;
  after jsonb;
begin
  perform private.require_admin(p_admin_id);
  why := private.require_reason(p_reason);
  select * into strict old from public.settings for update;
  if old.version is distinct from p_version then
    raise exception 'rules_changed_meanwhile';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object'
    or exists (
      select 1 from jsonb_each(p_changes)
      where not (key = any (editable)) or jsonb_typeof(value) <> 'number'
    ) then
    raise exception 'invalid_rules';
  end if;

  new := jsonb_populate_record(old, p_changes);
  if new.bonus_1_bps not between 0 and 5000
    or new.bonus_2_bps not between new.bonus_1_bps and 5000
    or new.bonus_1_from_fils >= new.bonus_2_from_fils
    or new.max_discount_bps not between 0 and 5000
    or new.volume_discount_bps not between 0 and new.max_discount_bps
    or new.volume_discount_from_placement not between 1 and 1000
    or new.volume_discount_window_days not between 1 and 365
    or new.vat_bps not between 0 and 2500
    or new.topup_min_fils > new.first_topup_min_fils
    or new.first_topup_min_fils > new.topup_max_fils
    or new.credit_valid_months not between 1 and 60
    or new.expiry_warning_days not between 0 and 365
    or new.returned_credit_days not between 1 and 365
    or new.silver_from_fils <= 0
    or new.gold_from_fils <= new.silver_from_fils
    or new.platinum_from_fils <= new.gold_from_fils
    or new.silver_free_digital_features not between 0 and 10
    or new.gold_free_digital_features not between 0 and 10
    or new.platinum_free_business_features not between 0 and 10
    or new.free_digital_max_fils <= 0
    or new.free_business_max_fils <= 0
    or new.tier_nudge_fils < 0
    or new.offer_ending_hours not between 1 and 336 then
    raise exception 'invalid_rules';
  end if;

  select jsonb_object_agg(o.key, o.value), jsonb_object_agg(n.key, n.value) into before, after
  from jsonb_each(to_jsonb(old)) o
  join jsonb_each(to_jsonb(new)) n on n.key = o.key
  where o.value <> n.value;
  if after is null then
    raise exception 'nothing_changed';
  end if;

  update public.settings
  set bonus_1_from_fils = new.bonus_1_from_fils,
      bonus_1_bps = new.bonus_1_bps,
      bonus_2_from_fils = new.bonus_2_from_fils,
      bonus_2_bps = new.bonus_2_bps,
      volume_discount_bps = new.volume_discount_bps,
      volume_discount_from_placement = new.volume_discount_from_placement,
      volume_discount_window_days = new.volume_discount_window_days,
      max_discount_bps = new.max_discount_bps,
      vat_bps = new.vat_bps,
      first_topup_min_fils = new.first_topup_min_fils,
      topup_min_fils = new.topup_min_fils,
      credit_valid_months = new.credit_valid_months,
      expiry_warning_days = new.expiry_warning_days,
      returned_credit_days = new.returned_credit_days,
      low_balance_fils = new.low_balance_fils,
      silver_from_fils = new.silver_from_fils,
      silver_free_digital_features = new.silver_free_digital_features,
      gold_from_fils = new.gold_from_fils,
      gold_free_digital_features = new.gold_free_digital_features,
      platinum_from_fils = new.platinum_from_fils,
      platinum_free_business_features = new.platinum_free_business_features,
      free_digital_max_fils = new.free_digital_max_fils,
      free_business_max_fils = new.free_business_max_fils,
      tier_nudge_fils = new.tier_nudge_fils,
      offer_ending_hours = new.offer_ending_hours,
      version = old.version + 1
  where id;

  perform private.audit(p_admin_id, 'rules_changed', null, 'Money rules', before, after, why);
end;
$$;

-- Admin reading ---------------------------------------------------------------

-- What was given away on live stories, for the overview.
create function public.admin_giveaways()
returns table (
  volume_discounts_fils bigint,
  promo_discounts_fils bigint,
  free_features integer,
  free_features_fils bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(discount_fils) filter (where discount_reason = 'volume'), 0)::bigint,
    coalesce(sum(discount_fils) filter (where discount_reason = 'promo'), 0)::bigint,
    (count(*) filter (where free_feature_tier is not null))::integer,
    coalesce(sum(price_fils) filter (where free_feature_tier is not null), 0)::bigint
  from public.stories
  where status = 'live'
  having (select private.is_admin());
$$;

-- Both lists now say which clients have priority pitching.
drop function public.search_stories(text, text, text, integer, integer);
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
  is_priority boolean,
  total_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id, c.name, s.title, s.publication_name, s.status, s.ended_by, s.charge_fils,
    s.requested_at, private.is_priority(s.company_id), count(*) over ()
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

drop function public.stories_needing_action();
create function public.stories_needing_action()
returns table (
  story_id uuid,
  company_name text,
  title text,
  publication_name text,
  action text,
  since timestamptz,
  is_priority boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select todo.story_id, c.name, s.title, s.publication_name, todo.action, todo.since, priority.is_priority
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
  cross join lateral (select private.is_priority(s.company_id)) priority (is_priority)
  where (select private.is_admin())
  order by priority.is_priority desc, todo.since, todo.story_id;
$$;

-- Row Level Security ----------------------------------------------------------

alter table public.promo_codes enable row level security;
alter table public.nudge_messages enable row level security;
alter table public.job_state enable row level security;
alter table public.emails enable row level security;

create policy "Admins read promo codes"
  on public.promo_codes for select to authenticated
  using ((select private.is_admin()));

create policy "Admins read nudge wording"
  on public.nudge_messages for select to authenticated
  using ((select private.is_admin()));

-- job_state and emails have no policy and no grant on purpose: only the functions
-- above use them.

-- Grants ----------------------------------------------------------------------

revoke all on
  public.promo_codes, public.nudge_messages, public.job_state, public.emails
  from public, anon, authenticated, service_role;
revoke all on sequence public.emails_id_seq from public, anon, authenticated, service_role;

grant select on public.promo_codes, public.nudge_messages to authenticated;
grant update (email_story_updates, email_reminders, email_offers) on public.profiles to authenticated;

revoke all on function
  public.request_story(uuid, uuid, uuid, text, text, text, text, uuid, bigint, text, boolean),
  public.client_rewards(uuid),
  public.my_offers(),
  public.check_promo(text),
  public.promo_uses(),
  public.my_refund_preview(uuid),
  public.my_nudges(),
  public.run_nudges(),
  public.emails_due(),
  public.claim_email(),
  public.finish_email(bigint, text, text),
  public.set_email_connection(text),
  public.email_health(),
  public.save_promo(uuid, uuid, text, text, integer, timestamptz, timestamptz, integer, integer, boolean, boolean, text),
  public.save_nudge(uuid, text, integer, boolean, text, text, text),
  public.admin_giveaways(),
  public.search_stories(text, text, text, integer, integer),
  public.stories_needing_action()
  from public, anon, authenticated, service_role;

grant execute on function
  public.client_rewards(uuid),
  public.my_offers(),
  public.check_promo(text),
  public.promo_uses(),
  public.my_refund_preview(uuid),
  public.my_nudges(),
  public.email_health(),
  public.admin_giveaways(),
  public.search_stories(text, text, text, integer, integer),
  public.stories_needing_action()
  to authenticated;

-- Server only (the secret key).
grant execute on function
  public.request_story(uuid, uuid, uuid, text, text, text, text, uuid, bigint, text, boolean),
  public.run_nudges(),
  public.emails_due(),
  public.claim_email(),
  public.finish_email(bigint, text, text),
  public.set_email_connection(text),
  public.save_promo(uuid, uuid, text, text, integer, timestamptz, timestamptz, integer, integer, boolean, boolean, text),
  public.save_nudge(uuid, text, integer, boolean, text, text, text)
  to service_role;

revoke all on function
  private.tier_status(uuid),
  private.is_priority(uuid),
  private.promo_problem(uuid, uuid),
  private.open_offers(uuid),
  private.story_refund_lines(uuid),
  private.nudge_words(text),
  private.fill_words(text, jsonb),
  private.current_nudges(uuid),
  private.my_nudges(),
  private.queue_notification_email(),
  private.queue_receipt_email(),
  private.what_changed(jsonb, jsonb)
  from public, anon, authenticated, service_role;

-- Used by the lists and the notification rule above, which run as the reader.
grant execute on function private.is_priority(uuid), private.my_nudges() to authenticated;
