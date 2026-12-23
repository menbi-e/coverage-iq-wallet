-- Admin tools: audit log, manual adjustments, refunds of live stories, cash
-- refunds, logged placements, publications and money rules.
--
-- Every function that changes something is server only (the secret key), checks
-- that the person is an admin, and writes to the audit log in the same
-- transaction. Credit still moves only through the wallet functions.

-- Audit log -------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  -- Empty when Stripe did it. The name is a copy, so it stays right later.
  actor_id uuid,
  actor_name text not null,
  action text not null check (action in (
    'story_logged', 'story_moved', 'story_closed', 'story_refunded',
    'credit_added', 'credit_removed',
    'refund_approved', 'refund_declined', 'cash_refund_paid', 'cash_refund_failed',
    'publication_added', 'publication_changed', 'rules_changed'
  )),
  company_id uuid references public.companies (id) on delete restrict,
  subject text,
  before jsonb,
  after jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create index audit_log_action_idx on public.audit_log (action, id desc);
create index audit_log_company_idx on public.audit_log (company_id, id desc);

create function private.block_audit_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log_is_permanent';
end;
$$;

create trigger audit_log_no_change
  before update or delete on public.audit_log
  for each row execute function private.block_audit_change();

create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function private.block_audit_change();

create function private.audit(
  p_actor_id uuid,
  p_action text,
  p_company_id uuid,
  p_subject text,
  p_before jsonb,
  p_after jsonb,
  p_reason text
)
returns void
language sql
set search_path = ''
as $$
  insert into public.audit_log (
    actor_id, actor_name, action, company_id, subject, before, after, reason
  )
  values (
    p_actor_id,
    coalesce((select full_name from public.profiles where id = p_actor_id), 'Stripe'),
    p_action, p_company_id, p_subject, p_before, p_after, nullif(btrim(p_reason), '')
  );
$$;

-- The balance, for the audit log.
create function private.wallet_now(p_company_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'ready_fils', coalesce(sum(available_fils), 0),
    'held_fils', coalesce(sum(held_fils), 0)
  )
  from public.credit_parts where company_id = p_company_id;
$$;

create function private.require_reason(p_reason text)
returns text
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason_required';
  end if;
  return left(btrim(p_reason), 500);
end;
$$;

-- Tables ----------------------------------------------------------------------

-- Credit an admin added or removed by hand. The id is made when the page opens,
-- which is how a double click is recognised.
create table public.adjustments (
  id uuid primary key,
  company_id uuid not null references public.companies (id) on delete restrict,
  direction text not null check (direction in ('add', 'remove')),
  amount_fils bigint not null check (amount_fils > 0),
  reason text not null check (btrim(reason) <> ''),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create index adjustments_company_idx on public.adjustments (company_id);

-- Added credit has no top-up behind it, so it can only ever be bonus.
alter table public.credit_parts
  alter column topup_id drop not null,
  add column adjustment_id uuid unique references public.adjustments (id) on delete restrict,
  add constraint topup_or_adjustment check (
    (topup_id is null) <> (adjustment_id is null)
    and (adjustment_id is null or kind = 'bonus')
  );

-- 'paid_out' is credit that went back to the client's bank as cash.
alter table public.holds
  drop constraint holds_status_check,
  add constraint holds_status_check
    check (status in ('held', 'released', 'deducted', 'refunded', 'paid_out'));

alter table public.hold_parts
  add column refunded_fils bigint not null default 0,
  add constraint never_refund_more_than_charged
    check (refunded_fils between 0 and amount_fils);

update public.hold_parts hp set refunded_fils = hp.amount_fils
from public.holds h where h.id = hp.hold_id and h.status = 'refunded';

-- One row per refund of a live story, for the same double-click protection.
create table public.story_refunds (
  id uuid primary key,
  story_id uuid not null references public.stories (id) on delete restrict,
  amount_fils bigint not null check (amount_fils > 0),
  reason text not null check (btrim(reason) <> ''),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create index story_refunds_story_idx on public.story_refunds (story_id);

alter table public.stories
  add column refunded_fils bigint not null default 0,
  -- Why an admin used another price than the publication's.
  add column price_reason text check (char_length(price_reason) <= 500),
  add column logged_by_agency boolean not null default false,
  add constraint refund_only_when_live check (
    refunded_fils = 0 or (status = 'live' and refunded_fils between 1 and charge_fils)
  );

alter table public.transactions
  add column adjustment_id uuid references public.adjustments (id) on delete restrict,
  drop constraint transactions_type_check,
  drop constraint topup_types_have_topup,
  drop constraint hold_types_have_hold,
  drop constraint refund_has_reason,
  add constraint transactions_type_check check (type in (
    'topup', 'hold', 'release', 'deduct', 'refund', 'expire',
    'adjust_add', 'adjust_remove', 'cash_refund', 'cash_refund_returned'
  )),
  add constraint types_have_their_source check (
    case
      when type = 'topup' then topup_id is not null and adjustment_id is null
      when type = 'expire' then (topup_id is null) <> (adjustment_id is null)
      when type in ('adjust_add', 'adjust_remove') then adjustment_id is not null and topup_id is null
      else topup_id is null and adjustment_id is null
    end
  ),
  add constraint hold_types_have_hold check (
    (type in ('hold', 'release', 'deduct', 'refund', 'cash_refund', 'cash_refund_returned'))
      = (hold_id is not null)
  ),
  add constraint refund_has_reason check (
    type not in ('refund', 'adjust_add', 'adjust_remove') or coalesce(btrim(reason), '') <> ''
  );

create unique index transactions_one_per_adjustment
  on public.transactions (adjustment_id) where type in ('adjust_add', 'adjust_remove');

-- Refund requests can now be approved or declined. 'handled' is only for
-- requests that were answered before this migration.
alter table public.refund_requests
  drop constraint refund_requests_status_check,
  drop constraint handled_has_note,
  add constraint refund_requests_status_check
    check (status in ('open', 'approved', 'declined', 'handled')),
  add constraint answered_has_note check (
    (status = 'open') = (handled_at is null)
    and (status = 'open' or coalesce(btrim(note), '') <> '')
  );

-- One Stripe refund. A request that used credit from two top-ups gets two,
-- because Stripe sends money back to the payment it came from.
create table public.cash_refunds (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  request_id uuid not null references public.refund_requests (id) on delete restrict,
  topup_id uuid not null references public.topups (id) on delete restrict,
  -- The credit that is set aside while Stripe works.
  hold_id uuid not null unique references public.holds (id) on delete restrict,
  paid_fils bigint not null check (paid_fils > 0),
  vat_fils bigint not null check (vat_fils >= 0),
  total_fils bigint generated always as (paid_fils + vat_fils) stored,
  -- Unused bonus from the same top-up. It is removed, never paid out.
  bonus_removed_fils bigint not null check (bonus_removed_fils >= 0),
  status text not null default 'processing' check (status in ('processing', 'paid', 'failed')),
  stripe_payment_intent_id text not null,
  stripe_refund_id text unique,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create index cash_refunds_company_idx on public.cash_refunds (company_id);
create index cash_refunds_request_idx on public.cash_refunds (request_id);
create index cash_refunds_topup_idx on public.cash_refunds (topup_id);

alter table public.notifications
  alter column story_id drop not null,
  drop constraint notifications_kind_check,
  add constraint notifications_kind_check check (kind in (
    'requested', 'pitching', 'secured', 'live',
    'cancelled_by_client', 'cancelled_by_agency', 'not_published', 'refund_handled',
    'logged_hold', 'logged_live', 'story_refunded', 'credit_added', 'credit_removed',
    'refund_declined', 'refund_paid', 'refund_failed'
  )),
  add constraint only_credit_has_no_story check (
    (story_id is null) = (kind in ('credit_added', 'credit_removed'))
  );

-- Goes up with every change, so two admins can't overwrite each other.
alter table public.settings add column version integer not null default 1;

-- Wallet helpers, updated for adjustments ---------------------------------------

drop function private.record_transaction(
  uuid, text, bigint, bigint, uuid, uuid, text, text, uuid
);

create function private.record_transaction(
  p_company_id uuid,
  p_type text,
  p_paid_fils bigint,
  p_bonus_fils bigint,
  p_topup_id uuid default null,
  p_hold_id uuid default null,
  p_description text default null,
  p_reason text default null,
  p_created_by uuid default null,
  p_adjustment_id uuid default null
)
returns void
language sql
set search_path = ''
as $$
  insert into public.transactions (
    company_id, type, paid_fils, bonus_fils, ready_after_fils, held_after_fils,
    topup_id, hold_id, description, reason, created_by, adjustment_id
  )
  select
    p_company_id, p_type, p_paid_fils, p_bonus_fils,
    coalesce(sum(available_fils), 0), coalesce(sum(held_fils), 0),
    p_topup_id, p_hold_id, p_description, p_reason, p_created_by, p_adjustment_id
  from public.credit_parts
  where company_id = p_company_id;
$$;

create or replace function private.expire_wallet(p_company_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  due record;
begin
  for due in
    select
      topup_id,
      adjustment_id,
      coalesce(sum(available_fils) filter (where kind = 'paid'), 0)::bigint as paid_fils,
      coalesce(sum(available_fils) filter (where kind = 'bonus'), 0)::bigint as bonus_fils
    from public.credit_parts
    where company_id = p_company_id and available_fils > 0 and expires_at <= now()
    group by topup_id, adjustment_id
    order by min(expires_at), topup_id, adjustment_id
  loop
    update public.credit_parts
    set available_fils = 0
    where company_id = p_company_id
      and topup_id is not distinct from due.topup_id
      and adjustment_id is not distinct from due.adjustment_id
      and available_fils > 0 and expires_at <= now();

    perform private.record_transaction(
      p_company_id, 'expire', due.paid_fils, due.bonus_fils,
      p_topup_id => due.topup_id, p_adjustment_id => due.adjustment_id
    );
  end loop;
end;
$$;

-- "First top-up" now looks at top-ups, because an adjustment is credit too.
create or replace function public.my_wallet()
returns table (
  ready_fils bigint,
  held_fils bigint,
  expiring_fils bigint,
  next_expiry timestamptz,
  is_first_topup boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(cp.available_fils) filter (where cp.expires_at > now()), 0)::bigint,
    coalesce(sum(cp.held_fils), 0)::bigint,
    coalesce(sum(cp.available_fils) filter (where cp.expires_at > now() and cp.expires_at <= w.until), 0)::bigint,
    min(cp.expires_at) filter (
      where cp.available_fils > 0 and cp.expires_at > now() and cp.expires_at <= w.until
    ),
    not exists (
      select 1 from public.topups t
      where t.company_id = (select private.my_company_id()) and t.status = 'paid'
    )
  from (
    select now() + make_interval(days => expiry_warning_days) as until from public.settings
  ) w
  left join public.credit_parts cp on cp.company_id = (select private.my_company_id());
$$;

create function private.notify_wallet(p_company_id uuid, p_kind text, p_amount_fils bigint)
returns void
language sql
set search_path = ''
as $$
  insert into public.notifications (company_id, kind, amount_fils)
  values (p_company_id, p_kind, p_amount_fils);
$$;

-- Refunding a live story ------------------------------------------------------

-- Returns charged credit to the parts it came from, in proportion when it is
-- only a part of the charge. Never more than what is left of the charge.
create function private.return_charge(
  p_hold_id uuid,
  p_amount_fils bigint, -- null: everything that is left
  p_reason text,
  p_admin_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  hold public.holds;
  left_fils bigint;
  amount bigint;
  part record;
  seen bigint := 0;
  give bigint;
  paid bigint := 0;
  bonus bigint := 0;
begin
  select * into hold from public.holds where id = p_hold_id;
  if not found then
    raise exception 'hold_not_found';
  end if;
  perform private.lock_wallet(hold.company_id);
  perform private.expire_wallet(hold.company_id);
  select * into hold from public.holds where id = p_hold_id for update;
  if hold.status <> 'deducted' then
    raise exception 'hold_not_deducted';
  end if;

  select sum(amount_fils - refunded_fils) into left_fils
  from public.hold_parts where hold_id = p_hold_id;
  amount := coalesce(p_amount_fils, left_fils);
  if amount <= 0 or amount > left_fils then
    raise exception 'more_than_charged';
  end if;

  for part in
    select hp.credit_part_id, cp.kind, hp.amount_fils - hp.refunded_fils as remaining
    from public.hold_parts hp
    join public.credit_parts cp on cp.id = hp.credit_part_id
    where hp.hold_id = p_hold_id and hp.amount_fils > hp.refunded_fils
    order by (cp.kind = 'bonus'), cp.created_at, cp.id
  loop
    -- Rounding this way always adds up to exactly the refunded amount.
    give := (seen + part.remaining) * amount / left_fils - seen * amount / left_fils;
    seen := seen + part.remaining;
    continue when give = 0;

    update public.hold_parts set refunded_fils = refunded_fils + give
    where hold_id = p_hold_id and credit_part_id = part.credit_part_id;

    update public.credit_parts cp
    set available_fils = cp.available_fils + give,
        expires_at = case
          when cp.expires_at <= now() then now() + make_interval(days => s.returned_credit_days)
          else cp.expires_at
        end
    from public.settings s
    where cp.id = part.credit_part_id;

    if part.kind = 'paid' then
      paid := paid + give;
    else
      bonus := bonus + give;
    end if;
  end loop;

  if amount = left_fils then
    update public.holds set status = 'refunded' where id = p_hold_id;
  end if;
  update public.stories set refunded_fils = refunded_fils + amount where hold_id = p_hold_id;

  perform private.record_transaction(
    hold.company_id, 'refund', paid, bonus, p_hold_id => p_hold_id,
    p_description => hold.description, p_reason => p_reason, p_created_by => p_admin_id
  );
end;
$$;

-- The wallet's full refund, now on top of the function above.
create or replace function public.refund_deduction(p_hold_id uuid, p_reason text, p_admin_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_admin_id);
  perform private.return_charge(p_hold_id, null, private.require_reason(p_reason), p_admin_id);
end;
$$;

-- p_expected_left_fils is what the admin saw as still refundable. If another
-- admin refunded something in the meantime, this one stops.
create function public.refund_story(
  p_admin_id uuid,
  p_refund_id uuid,
  p_story_id uuid,
  p_amount_fils bigint,
  p_expected_left_fils bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  story public.stories;
  why text;
  before jsonb;
begin
  perform private.require_admin(p_admin_id);
  why := private.require_reason(p_reason);
  story := private.lock_story(p_story_id);

  if exists (select 1 from public.story_refunds where id = p_refund_id) then
    return;
  end if;
  if story.status <> 'live' then
    raise exception 'not_live';
  end if;
  if story.charge_fils - story.refunded_fils is distinct from p_expected_left_fils then
    raise exception 'amount_changed';
  end if;
  if p_amount_fils is null or p_amount_fils <= 0
    or p_amount_fils > story.charge_fils - story.refunded_fils then
    raise exception 'more_than_charged';
  end if;

  insert into public.story_refunds (id, story_id, amount_fils, reason, created_by)
  values (p_refund_id, story.id, p_amount_fils, why, p_admin_id);

  perform private.expire_wallet(story.company_id);
  before := private.wallet_now(story.company_id)
    || jsonb_build_object('refunded_fils', story.refunded_fils);
  perform private.return_charge(story.hold_id, p_amount_fils, why, p_admin_id);
  perform private.notify(story, 'story_refunded', p_amount_fils);
  perform private.audit(
    p_admin_id, 'story_refunded', story.company_id, story.publication_name || ': ' || story.title,
    before,
    private.wallet_now(story.company_id)
      || jsonb_build_object('refunded_fils', story.refunded_fils + p_amount_fils),
    why
  );
end;
$$;

-- Manual adjustments ----------------------------------------------------------

-- Added credit is bonus, with the normal expiry. Removing takes credit
-- that an admin added first, then other bonus, then paid credit. It never touches
-- credit that is on hold.
create function public.adjust_credit(
  p_admin_id uuid,
  p_adjustment_id uuid,
  p_company_id uuid,
  p_direction text,
  p_amount_fils bigint,
  p_expected_ready_fils bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  why text;
  before jsonb;
  ready bigint;
  part record;
  take bigint;
  still_needed bigint := p_amount_fils;
  paid bigint := 0;
  bonus bigint := 0;
begin
  perform private.require_admin(p_admin_id);
  why := private.require_reason(p_reason);
  if p_direction is null or p_direction not in ('add', 'remove') then
    raise exception 'invalid_choice';
  end if;
  if p_amount_fils is null or p_amount_fils <= 0
    or p_amount_fils > (select topup_max_fils from public.settings) then
    raise exception 'invalid_amount';
  end if;
  perform private.require_client_company(p_company_id);

  perform private.lock_wallet(p_company_id);
  perform private.expire_wallet(p_company_id);
  if exists (select 1 from public.adjustments where id = p_adjustment_id) then
    return;
  end if;

  before := private.wallet_now(p_company_id);
  ready := (before ->> 'ready_fils')::bigint;
  if p_direction = 'remove' and ready < p_amount_fils then
    raise exception 'not_enough_ready';
  end if;
  if ready is distinct from p_expected_ready_fils then
    raise exception 'amount_changed';
  end if;

  insert into public.adjustments (id, company_id, direction, amount_fils, reason, created_by)
  values (p_adjustment_id, p_company_id, p_direction, p_amount_fils, why, p_admin_id);

  if p_direction = 'add' then
    bonus := p_amount_fils;
    insert into public.credit_parts (
      company_id, adjustment_id, kind, original_fils, available_fils, expires_at
    )
    select p_company_id, p_adjustment_id, 'bonus', p_amount_fils, p_amount_fils,
      now() + make_interval(months => credit_valid_months)
    from public.settings;
  else
    for part in
      select id, kind, available_fils from public.credit_parts
      where company_id = p_company_id and available_fils > 0
      order by (kind = 'paid'), (adjustment_id is null), created_at, id
    loop
      take := least(part.available_fils, still_needed);
      update public.credit_parts set available_fils = available_fils - take where id = part.id;
      if part.kind = 'paid' then
        paid := paid + take;
      else
        bonus := bonus + take;
      end if;
      still_needed := still_needed - take;
      exit when still_needed = 0;
    end loop;
  end if;

  perform private.record_transaction(
    p_company_id, 'adjust_' || p_direction, paid, bonus,
    p_reason => why, p_created_by => p_admin_id, p_adjustment_id => p_adjustment_id
  );
  perform private.notify_wallet(
    p_company_id, case p_direction when 'add' then 'credit_added' else 'credit_removed' end, p_amount_fils
  );
  perform private.audit(
    p_admin_id, case p_direction when 'add' then 'credit_added' else 'credit_removed' end,
    p_company_id, private.format_aed(p_amount_fils), before, private.wallet_now(p_company_id), why
  );
end;
$$;

create function private.require_client_company(p_company_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles where company_id = p_company_id and role = 'client'
  ) then
    raise exception 'company_not_found';
  end if;
end;
$$;

-- Logging a placement for a client ----------------------------------------------

-- The same rules as request_story: active publication, included items, discount
-- and enough credit. With too little credit nothing is saved.
create function public.log_story(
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
        ' (%s%% discount: %s off)',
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

-- Moving and closing stories, now with the audit log ------------------------------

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

  if p_to = 'live' then
    perform public.deduct_hold(story.hold_id, p_admin_id);
  end if;
  perform private.notify(story, p_to, case when p_to = 'live' then story.charge_fils end);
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

create or replace function public.close_story(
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
  why text;
begin
  perform private.require_admin(p_admin_id);
  why := private.require_reason(p_reason);
  story := private.lock_story(p_story_id);

  if not coalesce(
    (p_ended_by = 'agency' and story.status in ('requested', 'pitching', 'secured'))
    or (p_ended_by = 'outlet' and story.status in ('pitching', 'secured')),
    false
  ) then
    raise exception 'wrong_step';
  end if;
  perform private.end_story(story, p_ended_by, why, p_admin_id);
  perform private.audit(
    p_admin_id, 'story_closed', story.company_id, story.publication_name || ': ' || story.title,
    jsonb_build_object('status', story.status),
    jsonb_build_object(
      'status', case p_ended_by when 'outlet' then 'not_published' else 'cancelled' end,
      'released_fils', story.charge_fils
    ),
    why
  );
end;
$$;

-- Cash refunds ----------------------------------------------------------------

-- Replaced by approve_refund and decline_refund.
drop function public.handle_refund_request(uuid, uuid, text);

-- What a request can still pay back, one line per top-up: the paid credit this
-- story used, as far as it is still unused, not on hold and not expired. VAT is
-- the VAT that was paid on that part.
create function private.refund_lines(p_request_id uuid)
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
  from public.refund_requests r
  join public.stories s on s.id = r.story_id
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
  where r.id = p_request_id and cp.expires_at > now() and amount.fils > 0
  order by cp.created_at, t.id;
$$;

-- Sets the credit aside, so it can't be spent while Stripe works, and returns
-- the refunds to send.
create function public.approve_refund(
  p_admin_id uuid,
  p_request_id uuid,
  p_note text,
  p_expected_total_fils bigint
)
returns setof public.cash_refunds
language plpgsql
security definer
set search_path = ''
as $$
declare
  why text;
  request public.refund_requests;
  story public.stories;
  line record;
  before jsonb;
  total bigint;
  new_hold_id uuid;
  hold_text text;
begin
  perform private.require_admin(p_admin_id);
  why := private.require_reason(p_note);
  select * into request from public.refund_requests where id = p_request_id;
  if not found then
    raise exception 'request_not_found';
  end if;
  story := private.lock_story(request.story_id);
  perform private.expire_wallet(request.company_id);

  update public.refund_requests
  set status = 'approved', note = why, handled_by = p_admin_id, handled_at = now()
  where id = p_request_id and status = 'open';
  if not found then
    raise exception 'already_handled';
  end if;

  select sum(l.paid_fils + l.vat_fils) into total from private.refund_lines(p_request_id) l;
  if total is null then
    raise exception 'nothing_to_refund';
  end if;
  if total is distinct from p_expected_total_fils then
    raise exception 'amount_changed';
  end if;

  before := private.wallet_now(request.company_id);
  for line in select * from private.refund_lines(p_request_id) loop
    if line.stripe_payment_intent_id is null then
      raise exception 'no_payment_to_refund';
    end if;
    -- The wallet amount and the card amount differ, so both are spelled out.
    hold_text := format(
      'Receipt CIQ-%s: %s to the card with VAT%s',
      lpad(line.receipt_number::text, 6, '0'),
      private.format_aed(line.paid_fils + line.vat_fils),
      case
        when line.bonus_fils > 0
          then format(', %s unused bonus removed', private.format_aed(line.bonus_fils))
        else ''
      end
    );

    insert into public.holds (company_id, amount_fils, description, created_by)
    values (request.company_id, line.paid_fils + line.bonus_fils, hold_text, p_admin_id)
    returning id into new_hold_id;

    insert into public.hold_parts (hold_id, credit_part_id, amount_fils)
    select new_hold_id, part.id, part.fils
    from (values (line.paid_part_id, line.paid_fils), (line.bonus_part_id, line.bonus_fils))
      as part (id, fils)
    where part.fils > 0;

    update public.credit_parts cp
    set available_fils = cp.available_fils - hp.amount_fils,
        held_fils = cp.held_fils + hp.amount_fils
    from public.hold_parts hp
    where hp.hold_id = new_hold_id and cp.id = hp.credit_part_id;

    perform private.record_transaction(
      request.company_id, 'hold', line.paid_fils, line.bonus_fils, p_hold_id => new_hold_id,
      p_description => hold_text, p_created_by => p_admin_id
    );

    return query
      insert into public.cash_refunds (
        company_id, request_id, topup_id, hold_id, paid_fils, vat_fils, bonus_removed_fils,
        stripe_payment_intent_id, created_by
      )
      values (
        request.company_id, p_request_id, line.topup_id, new_hold_id, line.paid_fils, line.vat_fils,
        line.bonus_fils, line.stripe_payment_intent_id, p_admin_id
      )
      returning *;
  end loop;

  perform private.audit(
    p_admin_id, 'refund_approved', request.company_id, story.publication_name || ': ' || story.title,
    before,
    private.wallet_now(request.company_id) || jsonb_build_object('cash_fils', total),
    why
  );
end;
$$;

create function public.decline_refund(p_admin_id uuid, p_request_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  why text;
  request public.refund_requests;
  story public.stories;
begin
  perform private.require_admin(p_admin_id);
  why := private.require_reason(p_note);

  update public.refund_requests
  set status = 'declined', note = why, handled_by = p_admin_id, handled_at = now()
  where id = p_request_id and status = 'open'
  returning * into request;
  if not found then
    raise exception 'already_handled';
  end if;

  select * into strict story from public.stories where id = request.story_id;
  perform private.notify(story, 'refund_declined');
  perform private.audit(
    p_admin_id, 'refund_declined', request.company_id, story.publication_name || ': ' || story.title,
    jsonb_build_object('status', 'open'), jsonb_build_object('status', 'declined'), why
  );
end;
$$;

-- Records what Stripe says about a refund. Safe to repeat. Returns false when
-- there was nothing left to do.
--   processing: Stripe has it, the money is on its way.
--   paid:       the credit that was set aside is gone for good.
--   failed:     the credit comes back, even if Stripe first said it was paid, and
--               the request opens again.
create function public.settle_cash_refund(
  p_cash_refund_id uuid,
  p_stripe_refund_id text,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  refund public.cash_refunds;
  story public.stories;
  hold record;
  before jsonb;
begin
  if p_status is null or p_status not in ('processing', 'paid', 'failed') then
    raise exception 'invalid_status';
  end if;
  select * into refund from public.cash_refunds where id = p_cash_refund_id;
  if not found then
    raise exception 'refund_not_found';
  end if;
  perform private.lock_wallet(refund.company_id);
  perform private.expire_wallet(refund.company_id);
  select * into refund from public.cash_refunds where id = p_cash_refund_id for update;

  if refund.stripe_refund_id is not null
    and p_stripe_refund_id is not null
    and refund.stripe_refund_id <> p_stripe_refund_id then
    raise exception 'wrong_refund';
  end if;
  update public.cash_refunds
  set stripe_refund_id = coalesce(stripe_refund_id, p_stripe_refund_id)
  where id = refund.id;

  if p_status = 'processing' or refund.status = p_status then
    return false;
  end if;
  if refund.status = 'failed' then
    -- The credit was already given back, so this needs a person to look at it.
    raise exception 'refund_already_failed';
  end if;

  before := private.wallet_now(refund.company_id);
  if p_status = 'paid' then
    select * into hold from private.move_hold(refund.hold_id, 'held', 'paid_out');
    update public.credit_parts cp
    set held_fils = cp.held_fils - hp.amount_fils
    from public.hold_parts hp
    where hp.hold_id = refund.hold_id and cp.id = hp.credit_part_id;
    perform private.record_transaction(
      refund.company_id, 'cash_refund', hold.paid_fils, hold.bonus_fils,
      p_hold_id => refund.hold_id, p_description => hold.description, p_created_by => refund.created_by
    );
  elsif refund.status = 'processing' then
    perform public.release_hold(refund.hold_id, null);
  else
    select * into hold from private.move_hold(refund.hold_id, 'paid_out', 'released');
    update public.credit_parts cp
    set available_fils = cp.available_fils + hp.amount_fils,
        expires_at = case
          when cp.expires_at <= now() then now() + make_interval(days => s.returned_credit_days)
          else cp.expires_at
        end
    from public.hold_parts hp, public.settings s
    where hp.hold_id = refund.hold_id and cp.id = hp.credit_part_id;
    perform private.record_transaction(
      refund.company_id, 'cash_refund_returned', hold.paid_fils, hold.bonus_fils,
      p_hold_id => refund.hold_id, p_description => hold.description
    );
  end if;

  update public.cash_refunds set status = p_status, settled_at = now() where id = refund.id;
  if p_status = 'failed' then
    update public.refund_requests
    set status = 'open', note = null, handled_by = null, handled_at = null
    where id = refund.request_id;
  end if;

  select s.* into strict story
  from public.stories s
  join public.refund_requests r on r.story_id = s.id
  where r.id = refund.request_id;
  perform private.notify(
    story,
    case p_status when 'paid' then 'refund_paid' else 'refund_failed' end,
    case p_status
      when 'paid' then refund.total_fils
      else refund.paid_fils + refund.bonus_removed_fils
    end
  );
  perform private.audit(
    null, case p_status when 'paid' then 'cash_refund_paid' else 'cash_refund_failed' end,
    refund.company_id, story.publication_name || ': ' || story.title,
    before,
    private.wallet_now(refund.company_id) || jsonb_build_object('cash_fils', refund.total_fils),
    null
  );
  return true;
end;
$$;

-- Publications ----------------------------------------------------------------

-- Adds or changes a publication. There is no way to delete one. Stories keep the
-- price they were requested at.
create function public.save_publication(
  p_admin_id uuid,
  p_publication_id uuid,
  p_name text,
  p_tier text,
  p_price_fils bigint,
  p_turnaround_days integer,
  p_audience text,
  p_sectors text[],
  p_markets text[],
  p_languages text[],
  p_is_active boolean,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  old public.publications;
  new public.publications;
  why text := nullif(left(btrim(p_reason), 500), '');
  before jsonb;
  after jsonb;
begin
  perform private.require_admin(p_admin_id);
  select * into old from public.publications where id = p_publication_id for update;
  if old.id is not null then
    why := private.require_reason(p_reason);
  end if;

  begin
    insert into public.publications (
      id, name, tier, price_fils, turnaround_days, audience, sectors, markets, languages, is_active
    )
    values (
      p_publication_id, btrim(p_name), p_tier, p_price_fils, p_turnaround_days, btrim(p_audience),
      p_sectors, p_markets, p_languages, p_is_active
    )
    on conflict (id) do update
    set name = excluded.name, tier = excluded.tier, price_fils = excluded.price_fils,
        turnaround_days = excluded.turnaround_days, audience = excluded.audience,
        sectors = excluded.sectors, markets = excluded.markets, languages = excluded.languages,
        is_active = excluded.is_active
    returning * into new;
  exception when unique_violation then
    raise exception 'name_taken';
  end;

  -- Only what is different.
  select jsonb_object_agg(n.key, o.value) filter (where o.value is not null),
    jsonb_object_agg(n.key, n.value)
  into before, after
  from jsonb_each(to_jsonb(new) - '{id,created_at}'::text[]) n
  left join jsonb_each(to_jsonb(old)) o on o.key = n.key and old.id is not null
  where o.value is distinct from n.value;
  if after is null then
    raise exception 'nothing_changed';
  end if;

  perform private.audit(
    p_admin_id, case when old.id is null then 'publication_added' else 'publication_changed' end,
    null, new.name, before, after, why
  );
end;
$$;

-- Money rules -----------------------------------------------------------------

-- Changes some of the rules. Existing top-ups and stories saved their own
-- amounts, so they stay as they are.
create function public.update_rules(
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
    returned_credit_days,low_balance_fils}';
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
    or new.returned_credit_days not between 1 and 365 then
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
      version = old.version + 1
  where id;

  perform private.audit(p_admin_id, 'rules_changed', null, 'Money rules', before, after, why);
end;
$$;

-- Rules could be changed straight through the API before. Now only update_rules
-- can, so every change is checked and logged.
drop policy "Admins change the money rules" on public.settings;
revoke update on public.settings from authenticated;

-- Reading ---------------------------------------------------------------------

-- Every amount is added up from the transaction history. Only discounts come from
-- the live stories, because a discount never enters the wallet.
create function private.overview()
returns table (
  loaded_paid_fils bigint,
  loaded_bonus_fils bigint,
  added_fils bigint,
  removed_fils bigint,
  used_paid_fils bigint,
  used_bonus_fils bigint,
  held_fils bigint,
  owed_paid_fils bigint,
  owed_bonus_fils bigint,
  expired_fils bigint,
  cash_paid_fils bigint,
  cash_bonus_fils bigint,
  discounts_fils bigint
)
language sql
stable
set search_path = ''
as $$
  with sums as (
    select type, sum(paid_fils) as paid, sum(bonus_fils) as bonus
    from public.transactions group by type
  ), s as (
    -- 1: adds to that number, -1: takes away from it.
    select
      sum(paid) filter (where type = 'topup') as loaded_paid,
      sum(bonus) filter (where type = 'topup') as loaded_bonus,
      sum(paid + bonus) filter (where type = 'adjust_add') as added,
      sum(paid + bonus) filter (where type = 'adjust_remove') as removed,
      sum(case type when 'deduct' then paid when 'refund' then -paid end) as used_paid,
      sum(case type when 'deduct' then bonus when 'refund' then -bonus end) as used_bonus,
      sum(case when type = 'hold' then paid + bonus
        when type in ('release', 'deduct', 'cash_refund') then -(paid + bonus) end) as held,
      sum(case when type in ('topup', 'adjust_add', 'refund', 'cash_refund_returned') then paid
        when type in ('deduct', 'expire', 'adjust_remove', 'cash_refund') then -paid end) as owed_paid,
      sum(case when type in ('topup', 'adjust_add', 'refund', 'cash_refund_returned') then bonus
        when type in ('deduct', 'expire', 'adjust_remove', 'cash_refund') then -bonus end) as owed_bonus,
      sum(paid + bonus) filter (where type = 'expire') as expired,
      sum(case type when 'cash_refund' then paid when 'cash_refund_returned' then -paid end) as cash_paid,
      sum(case type when 'cash_refund' then bonus when 'cash_refund_returned' then -bonus end) as cash_bonus
    from sums
  )
  select
    coalesce(loaded_paid, 0)::bigint, coalesce(loaded_bonus, 0)::bigint,
    coalesce(added, 0)::bigint, coalesce(removed, 0)::bigint,
    coalesce(used_paid, 0)::bigint, coalesce(used_bonus, 0)::bigint, coalesce(held, 0)::bigint,
    coalesce(owed_paid, 0)::bigint, coalesce(owed_bonus, 0)::bigint, coalesce(expired, 0)::bigint,
    coalesce(cash_paid, 0)::bigint, coalesce(cash_bonus, 0)::bigint,
    (select coalesce(sum(discount_fils), 0) from public.stories where status = 'live')::bigint
  from s;
$$;

create function public.admin_overview()
returns table (
  loaded_paid_fils bigint,
  loaded_bonus_fils bigint,
  added_fils bigint,
  removed_fils bigint,
  used_paid_fils bigint,
  used_bonus_fils bigint,
  held_fils bigint,
  owed_paid_fils bigint,
  owed_bonus_fils bigint,
  expired_fils bigint,
  cash_paid_fils bigint,
  cash_bonus_fils bigint,
  discounts_fils bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.* from private.overview() o where (select private.is_admin());
$$;

-- Clients under the low balance level, lowest first. Clients who never had credit
-- aren't running low, they haven't started.
create function public.clients_running_low()
returns table (company_id uuid, company_name text, ready_fils bigint, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.name, w.ready, count(*) over ()
  from public.companies c
  cross join public.settings s
  cross join lateral (
    select
      coalesce(sum(cp.available_fils) filter (where cp.expires_at > now()), 0)::bigint as ready,
      count(*) as parts
    from public.credit_parts cp where cp.company_id = c.id
  ) w
  where (select private.is_admin()) and w.parts > 0 and w.ready < s.low_balance_fils
  order by w.ready, c.name, c.id
  limit 10;
$$;

-- What one client's next story gets.
create function public.client_story_terms(p_company_id uuid)
returns table (discount_bps integer, press_releases_left integer, bios_left integer)
language sql
stable
security definer
set search_path = ''
as $$
  select t.* from private.story_terms(p_company_id) t where (select private.is_admin());
$$;

create function public.refund_request_lines(p_request_id uuid)
returns table (receipt_number bigint, paid_fils bigint, vat_fils bigint, bonus_fils bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select l.receipt_number, l.paid_fils, l.vat_fils, l.bonus_fils
  from private.refund_lines(p_request_id) l where (select private.is_admin());
$$;

-- Now with the company id, which the client page needs.
drop function public.search_clients(text, integer, integer);

create function public.search_clients(
  search text default '',
  page_size integer default 25,
  page_number integer default 1
)
returns table (
  id uuid,
  company_id uuid,
  full_name text,
  email text,
  company_name text,
  created_at timestamptz,
  total_count bigint,
  ready_fils bigint,
  held_fils bigint,
  is_low boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with matches as (
    select p.id, p.full_name, p.email, p.company_id, c.name as company_name, p.created_at,
      count(*) over () as total_count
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
    offset (greatest(page_number, 1)::bigint - 1) * least(greatest(page_size, 1), 100)
  )
  select m.id, m.company_id, m.full_name, m.email, m.company_name, m.created_at, m.total_count,
    w.ready_fils, w.held_fils, w.ready_fils < s.low_balance_fils
  from matches m
  cross join public.settings s
  cross join lateral (
    select
      coalesce(sum(cp.available_fils) filter (where cp.expires_at > now()), 0)::bigint as ready_fils,
      coalesce(sum(cp.held_fils), 0)::bigint as held_fils
    from public.credit_parts cp
    where cp.company_id = m.company_id
  ) w
  order by m.created_at desc, m.id;
$$;

-- Row Level Security ----------------------------------------------------------

alter table public.audit_log enable row level security;
alter table public.adjustments enable row level security;
alter table public.story_refunds enable row level security;
alter table public.cash_refunds enable row level security;

create policy "Admins read the audit log"
  on public.audit_log for select to authenticated
  using ((select private.is_admin()));

create policy "Read own cash refunds, admins read all"
  on public.cash_refunds for select to authenticated
  using (company_id = (select private.my_company_id()) or (select private.is_admin()));

-- adjustments and story_refunds have no policy and no grant on purpose: the
-- transaction history already shows them.

-- Grants ----------------------------------------------------------------------

revoke all on
  public.audit_log, public.adjustments, public.story_refunds, public.cash_refunds
  from public, anon, authenticated, service_role;
revoke all on sequence public.audit_log_id_seq from public, anon, authenticated, service_role;

grant select on public.audit_log, public.cash_refunds to authenticated;

revoke all on function
  public.refund_story(uuid, uuid, uuid, bigint, bigint, text),
  public.adjust_credit(uuid, uuid, uuid, text, bigint, bigint, text),
  public.log_story(uuid, uuid, uuid, uuid, text, text, text, bigint, text, text, text, bigint),
  public.approve_refund(uuid, uuid, text, bigint),
  public.decline_refund(uuid, uuid, text),
  public.settle_cash_refund(uuid, text, text),
  public.save_publication(uuid, uuid, text, text, bigint, integer, text, text[], text[], text[], boolean, text),
  public.update_rules(uuid, integer, jsonb, text),
  public.admin_overview(),
  public.clients_running_low(),
  public.client_story_terms(uuid),
  public.refund_request_lines(uuid),
  public.search_clients(text, integer, integer)
  from public, anon, authenticated, service_role;

grant execute on function
  public.admin_overview(),
  public.clients_running_low(),
  public.client_story_terms(uuid),
  public.refund_request_lines(uuid),
  public.search_clients(text, integer, integer)
  to authenticated;

-- Server only (the secret key).
grant execute on function
  public.refund_story(uuid, uuid, uuid, bigint, bigint, text),
  public.adjust_credit(uuid, uuid, uuid, text, bigint, bigint, text),
  public.log_story(uuid, uuid, uuid, uuid, text, text, text, bigint, text, text, text, bigint),
  public.approve_refund(uuid, uuid, text, bigint),
  public.decline_refund(uuid, uuid, text),
  public.settle_cash_refund(uuid, text, text),
  public.save_publication(uuid, uuid, text, text, bigint, integer, text, text[], text[], text[], boolean, text),
  public.update_rules(uuid, integer, jsonb, text)
  to service_role;

revoke all on function
  private.block_audit_change(),
  private.audit(uuid, text, uuid, text, jsonb, jsonb, text),
  private.wallet_now(uuid),
  private.require_reason(text),
  private.record_transaction(uuid, text, bigint, bigint, uuid, uuid, text, text, uuid, uuid),
  private.notify_wallet(uuid, text, bigint),
  private.return_charge(uuid, bigint, text, uuid),
  private.require_client_company(uuid),
  private.refund_lines(uuid),
  private.overview()
  from public, anon, authenticated, service_role;
