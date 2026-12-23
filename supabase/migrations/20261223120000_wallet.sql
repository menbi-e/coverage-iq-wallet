-- The wallet: money rules, top-ups, credit parts, holds and transaction history.
--
-- All money is whole fils (1 AED = 100 fils) in bigint columns.
-- All percentages are basis points (1% = 100).
-- Balances only change inside the functions in this file. The browser can never
-- call them: only the server's secret key can.

-- Money rules -----------------------------------------------------------------

create table public.settings (
  -- Exactly one row.
  id boolean primary key default true check (id),

  -- Top-ups
  package_amounts_fils bigint[] not null default '{1000000,2500000,5000000}',
  first_topup_min_fils bigint not null default 1000000 check (first_topup_min_fils > 0),
  topup_min_fils bigint not null default 100000 check (topup_min_fils > 0),
  topup_max_fils bigint not null default 50000000 check (topup_max_fils > 0),
  bonus_1_from_fils bigint not null default 2500000 check (bonus_1_from_fils > 0),
  bonus_1_bps integer not null default 800 check (bonus_1_bps between 0 and 10000),
  bonus_2_from_fils bigint not null default 5000000,
  bonus_2_bps integer not null default 1000 check (bonus_2_bps between 0 and 10000),
  vat_bps integer not null default 500 check (vat_bps between 0 and 10000),
  included_every_fils bigint not null default 1000000 check (included_every_fils > 0),
  included_press_releases integer not null default 1 check (included_press_releases >= 0),
  included_bios integer not null default 1 check (included_bios >= 0),

  -- Expiry and warnings
  credit_valid_months integer not null default 12 check (credit_valid_months > 0),
  expiry_warning_days integer not null default 30 check (expiry_warning_days >= 0),
  returned_credit_days integer not null default 30 check (returned_credit_days > 0),
  low_balance_fils bigint not null default 500000 check (low_balance_fils >= 0),

  -- Discounts (used once placements exist)
  volume_discount_bps integer not null default 500 check (volume_discount_bps between 0 and 10000),
  volume_discount_from_placement integer not null default 3 check (volume_discount_from_placement > 0),
  volume_discount_window_days integer not null default 30 check (volume_discount_window_days > 0),
  max_discount_bps integer not null default 1000 check (max_discount_bps between 0 and 10000),

  -- Tiers (used once placements exist)
  silver_from_fils bigint not null default 1000000 check (silver_from_fils > 0),
  silver_free_digital_features integer not null default 1 check (silver_free_digital_features >= 0),
  gold_from_fils bigint not null default 3000000,
  gold_free_digital_features integer not null default 1 check (gold_free_digital_features >= 0),
  platinum_from_fils bigint not null default 7500000,
  platinum_free_business_features integer not null default 1 check (platinum_free_business_features >= 0),
  tier_nudge_fils bigint not null default 300000 check (tier_nudge_fils >= 0),

  constraint topup_limits_in_order check (
    topup_min_fils <= first_topup_min_fils and first_topup_min_fils <= topup_max_fils
  ),
  constraint bonus_levels_in_order check (bonus_1_from_fils < bonus_2_from_fils),
  constraint tiers_in_order check (
    silver_from_fils < gold_from_fils and gold_from_fils < platinum_from_fils
  ),
  constraint packages_valid check (
    cardinality(package_amounts_fils) > 0
    and array_position(package_amounts_fils, null) is null
    and 0 < all (package_amounts_fils)
  )
);

insert into public.settings default values;

-- Top-ups ---------------------------------------------------------------------

create sequence public.receipt_number_seq;

-- The amounts are fixed when the client starts paying. A later change to the
-- settings never changes an existing top-up or its receipt.
create table public.topups (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  company_name text not null,
  created_by uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'paid', 'failed', 'cancelled')),
  credit_fils bigint not null check (credit_fils > 0),
  bonus_fils bigint not null check (bonus_fils >= 0),
  vat_fils bigint not null check (vat_fils >= 0),
  total_fils bigint not null check (total_fils = credit_fils + vat_fils),
  press_releases integer not null check (press_releases >= 0),
  bios integer not null check (bios >= 0),
  is_test boolean not null default true,
  receipt_number bigint unique,
  stripe_session_id text unique,
  stripe_payment_intent_id text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  constraint paid_has_receipt check (
    (status = 'paid') = (paid_at is not null)
    and (status = 'paid') = (receipt_number is not null)
  )
);

create index topups_company_idx on public.topups (company_id, created_at desc);

-- Credit parts ----------------------------------------------------------------

-- Each paid top-up becomes one paid part and, if there is a bonus, one bonus
-- part. What is neither available nor held has been spent or has expired.
create table public.credit_parts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  topup_id uuid not null references public.topups (id) on delete restrict,
  kind text not null check (kind in ('paid', 'bonus')),
  original_fils bigint not null check (original_fils > 0),
  available_fils bigint not null check (available_fils >= 0),
  held_fils bigint not null default 0 check (held_fils >= 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (topup_id, kind),
  constraint never_more_than_original check (available_fils + held_fils <= original_fils)
);

create index credit_parts_company_idx on public.credit_parts (company_id, created_at);
create index credit_parts_expiry_idx on public.credit_parts (expires_at) where available_fils > 0;

-- Holds -----------------------------------------------------------------------

-- A hold is the money side of one future placement request. The placements table
-- will point to it.
create table public.holds (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  amount_fils bigint not null check (amount_fils > 0),
  status text not null default 'held'
    check (status in ('held', 'released', 'deducted', 'refunded')),
  description text not null check (char_length(btrim(description)) between 1 and 200),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create index holds_company_idx on public.holds (company_id);

-- Which credit parts a hold took from, so credit always goes back where it came
-- from.
create table public.hold_parts (
  hold_id uuid not null references public.holds (id) on delete restrict,
  credit_part_id uuid not null references public.credit_parts (id) on delete restrict,
  amount_fils bigint not null check (amount_fils > 0),
  primary key (hold_id, credit_part_id)
);

create index hold_parts_credit_part_idx on public.hold_parts (credit_part_id);

-- Transaction history ---------------------------------------------------------

create table public.transactions (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete restrict,
  type text not null
    check (type in ('topup', 'hold', 'release', 'deduct', 'refund', 'expire')),
  -- How much moved, split into its two parts.
  paid_fils bigint not null check (paid_fils >= 0),
  bonus_fils bigint not null check (bonus_fils >= 0),
  amount_fils bigint generated always as (paid_fils + bonus_fils) stored check (amount_fils > 0),
  -- What the balance was straight after.
  ready_after_fils bigint not null check (ready_after_fils >= 0),
  held_after_fils bigint not null check (held_after_fils >= 0),
  topup_id uuid references public.topups (id) on delete restrict,
  hold_id uuid references public.holds (id) on delete restrict,
  description text,
  reason text,
  -- Empty when the system did it, for example when credit expires.
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint topup_types_have_topup check ((type in ('topup', 'expire')) = (topup_id is not null)),
  constraint hold_types_have_hold check (
    (type in ('hold', 'release', 'deduct', 'refund')) = (hold_id is not null)
  ),
  constraint refund_has_reason check (type <> 'refund' or btrim(reason) <> '')
);

create index transactions_company_idx on public.transactions (company_id, id desc);
create index transactions_hold_idx on public.transactions (hold_id);
-- A second lock on the door: one payment can only ever be added once.
create unique index transactions_one_per_topup
  on public.transactions (topup_id) where type = 'topup';

create function private.block_history_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'transaction_history_is_permanent';
end;
$$;

create trigger transactions_no_change
  before update or delete on public.transactions
  for each row execute function private.block_history_change();

create trigger transactions_no_truncate
  before truncate on public.transactions
  for each statement execute function private.block_history_change();

-- Inner helpers ---------------------------------------------------------------

-- Everything that changes a wallet takes this lock first, so changes to one
-- wallet happen strictly one after another.
create function private.lock_wallet(p_company_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.companies where id = p_company_id for no key update;
  if not found then
    raise exception 'company_not_found';
  end if;
end;
$$;

create function private.record_transaction(
  p_company_id uuid,
  p_type text,
  p_paid_fils bigint,
  p_bonus_fils bigint,
  p_topup_id uuid default null,
  p_hold_id uuid default null,
  p_description text default null,
  p_reason text default null,
  p_created_by uuid default null
)
returns void
language sql
set search_path = ''
as $$
  insert into public.transactions (
    company_id, type, paid_fils, bonus_fils, ready_after_fils, held_after_fils,
    topup_id, hold_id, description, reason, created_by
  )
  select
    p_company_id, p_type, p_paid_fils, p_bonus_fils,
    coalesce(sum(available_fils), 0), coalesce(sum(held_fils), 0),
    p_topup_id, p_hold_id, p_description, p_reason, p_created_by
  from public.credit_parts
  where company_id = p_company_id;
$$;

-- Removes credit that is past its date. Held credit is left alone. The wallet
-- must already be locked.
create function private.expire_wallet(p_company_id uuid)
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
      coalesce(sum(available_fils) filter (where kind = 'paid'), 0)::bigint as paid_fils,
      coalesce(sum(available_fils) filter (where kind = 'bonus'), 0)::bigint as bonus_fils
    from public.credit_parts
    where company_id = p_company_id and available_fils > 0 and expires_at <= now()
    group by topup_id
    order by min(expires_at), topup_id
  loop
    update public.credit_parts
    set available_fils = 0
    where topup_id = due.topup_id and available_fils > 0 and expires_at <= now();

    perform private.record_transaction(
      p_company_id, 'expire', due.paid_fils, due.bonus_fils, p_topup_id => due.topup_id
    );
  end loop;
end;
$$;

-- Moves a hold to its next status and returns it, with its paid and bonus split.
create function private.move_hold(
  p_hold_id uuid,
  p_from text,
  p_to text,
  out company_id uuid,
  out description text,
  out paid_fils bigint,
  out bonus_fils bigint
)
language plpgsql
set search_path = ''
as $$
begin
  select h.company_id, h.description into company_id, description
  from public.holds h where h.id = p_hold_id;
  if not found then
    raise exception 'hold_not_found';
  end if;

  perform private.lock_wallet(company_id);
  perform private.expire_wallet(company_id);

  -- Checked after the lock, so the same hold can't be moved twice.
  update public.holds h set status = p_to where h.id = p_hold_id and h.status = p_from;
  if not found then
    raise exception 'hold_not_%', p_from;
  end if;

  select
    coalesce(sum(hp.amount_fils) filter (where cp.kind = 'paid'), 0),
    coalesce(sum(hp.amount_fils) filter (where cp.kind = 'bonus'), 0)
  into paid_fils, bonus_fils
  from public.hold_parts hp
  join public.credit_parts cp on cp.id = hp.credit_part_id
  where hp.hold_id = p_hold_id;
end;
$$;

-- Top-ups ---------------------------------------------------------------------

-- Works out every amount and saves the top-up before the client pays. This does
-- not change the balance.
create function public.start_topup(
  p_user_id uuid,
  p_credit_fils bigint,
  p_expected_total_fils bigint
)
returns public.topups
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.settings;
  client record;
  is_first boolean;
  bonus_bps integer;
  vat bigint;
  included integer;
  result public.topups;
begin
  select * into strict rules from public.settings;

  select p.company_id, c.name into client
  from public.profiles p
  join public.companies c on c.id = p.company_id
  where p.id = p_user_id and p.role = 'client';
  if not found then
    raise exception 'not_a_client';
  end if;

  is_first := not exists (
    select 1 from public.topups t where t.company_id = client.company_id and t.status = 'paid'
  );

  if p_credit_fils is null or p_credit_fils < rules.topup_min_fils then
    raise exception '%', case when is_first then 'below_first_minimum' else 'below_minimum' end;
  elsif is_first and p_credit_fils < rules.first_topup_min_fils then
    raise exception 'below_first_minimum';
  elsif p_credit_fils > rules.topup_max_fils then
    raise exception 'above_maximum';
  end if;

  bonus_bps := case
    when p_credit_fils >= rules.bonus_2_from_fils then rules.bonus_2_bps
    when p_credit_fils >= rules.bonus_1_from_fils then rules.bonus_1_bps
    else 0
  end;
  -- Nearest fils. The bonus below rounds down.
  vat := (p_credit_fils * rules.vat_bps + 5000) / 10000;
  included := p_credit_fils / rules.included_every_fils;

  if p_credit_fils + vat is distinct from p_expected_total_fils then
    raise exception 'price_changed';
  end if;

  insert into public.topups (
    company_id, company_name, created_by, credit_fils, bonus_fils, vat_fils, total_fils,
    press_releases, bios
  )
  values (
    client.company_id, client.name, p_user_id, p_credit_fils,
    p_credit_fils * bonus_bps / 10000, vat, p_credit_fils + vat,
    included * rules.included_press_releases, included * rules.included_bios
  )
  returning * into result;

  return result;
end;
$$;

create function public.link_topup_checkout(p_topup_id uuid, p_session_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.topups
  set stripe_session_id = p_session_id
  where id = p_topup_id and stripe_session_id is null;
  if not found then
    raise exception 'topup_not_found';
  end if;
end;
$$;

-- Records a payment that is slow, failed or was abandoned. It never touches a
-- paid top-up, and messages that arrive late or out of order are ignored.
create function public.set_topup_status(p_topup_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('processing', 'failed', 'cancelled') then
    raise exception 'invalid_status';
  end if;

  update public.topups
  set status = p_status
  where id = p_topup_id
    and (status = 'pending' or (status = 'processing' and p_status = 'failed'));
end;
$$;

-- Adds a paid top-up to the wallet. Returns false if it was already added.
-- Money that really arrived is always added, even if the top-up was marked
-- failed or cancelled before.
create function public.add_topup(
  p_topup_id uuid,
  p_session_id text,
  p_payment_intent_id text,
  p_paid_fils bigint,
  p_currency text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  topup public.topups;
  expiry timestamptz;
begin
  select * into topup from public.topups where id = p_topup_id;
  if not found then
    raise exception 'topup_not_found';
  end if;

  perform private.lock_wallet(topup.company_id);
  perform private.expire_wallet(topup.company_id);
  -- Read again now that nobody else can be adding it.
  select * into topup from public.topups where id = p_topup_id for update;

  if topup.stripe_session_id is distinct from p_session_id then
    raise exception 'wrong_checkout';
  end if;
  if topup.status = 'paid' then
    return false;
  end if;
  if p_paid_fils is distinct from topup.total_fils or lower(p_currency) is distinct from 'aed' then
    raise exception 'wrong_amount';
  end if;

  update public.topups
  set status = 'paid',
      paid_at = now(),
      receipt_number = nextval('public.receipt_number_seq'),
      stripe_payment_intent_id = p_payment_intent_id
  where id = topup.id;

  select now() + make_interval(months => credit_valid_months) into strict expiry
  from public.settings;

  insert into public.credit_parts (
    company_id, topup_id, kind, original_fils, available_fils, expires_at
  )
  select topup.company_id, topup.id, part.kind, part.fils, part.fils, expiry
  from (values ('paid', topup.credit_fils), ('bonus', topup.bonus_fils)) as part (kind, fils)
  where part.fils > 0;

  perform private.record_transaction(
    topup.company_id, 'topup', topup.credit_fils, topup.bonus_fils,
    p_topup_id => topup.id, p_created_by => topup.created_by
  );
  return true;
end;
$$;

-- Spending --------------------------------------------------------------------

-- Sets credit aside: oldest top-up first, and paid credit before bonus.
create function public.hold_credit(
  p_company_id uuid,
  p_amount_fils bigint,
  p_description text,
  p_created_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  ready bigint;
  still_needed bigint := p_amount_fils;
  take bigint;
  part record;
  new_hold_id uuid;
  paid bigint := 0;
  bonus bigint := 0;
begin
  if p_amount_fils is null or p_amount_fils <= 0 then
    raise exception 'invalid_amount';
  end if;

  perform private.lock_wallet(p_company_id);
  perform private.expire_wallet(p_company_id);

  select coalesce(sum(available_fils), 0) into ready
  from public.credit_parts where company_id = p_company_id;
  if ready < p_amount_fils then
    raise exception 'not_enough_credit'
      using detail = format('shortfall_fils=%s', p_amount_fils - ready);
  end if;

  insert into public.holds (company_id, amount_fils, description, created_by)
  values (p_company_id, p_amount_fils, p_description, p_created_by)
  returning id into new_hold_id;

  for part in
    select id, kind, available_fils
    from public.credit_parts
    where company_id = p_company_id and available_fils > 0
    order by created_at, topup_id, (kind = 'bonus')
  loop
    take := least(part.available_fils, still_needed);

    update public.credit_parts
    set available_fils = available_fils - take, held_fils = held_fils + take
    where id = part.id;
    insert into public.hold_parts (hold_id, credit_part_id, amount_fils)
    values (new_hold_id, part.id, take);

    if part.kind = 'paid' then
      paid := paid + take;
    else
      bonus := bonus + take;
    end if;
    still_needed := still_needed - take;
    exit when still_needed = 0;
  end loop;

  perform private.record_transaction(
    p_company_id, 'hold', paid, bonus, p_hold_id => new_hold_id,
    p_description => p_description, p_created_by => p_created_by
  );
  return new_hold_id;
end;
$$;

-- Gives the full hold back. Credit whose date passed while it was held gets the
-- same extra days as a refund, so it doesn't vanish the moment it returns.
create function public.release_hold(p_hold_id uuid, p_created_by uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hold record;
begin
  select * into hold from private.move_hold(p_hold_id, 'held', 'released');

  update public.credit_parts cp
  set held_fils = cp.held_fils - hp.amount_fils,
      available_fils = cp.available_fils + hp.amount_fils,
      expires_at = case
        when cp.expires_at <= now() then now() + make_interval(days => s.returned_credit_days)
        else cp.expires_at
      end
  from public.hold_parts hp, public.settings s
  where hp.hold_id = p_hold_id and cp.id = hp.credit_part_id;

  perform private.record_transaction(
    hold.company_id, 'release', hold.paid_fils, hold.bonus_fils, p_hold_id => p_hold_id,
    p_description => hold.description, p_created_by => p_created_by
  );
end;
$$;

-- Charges a hold for good.
create function public.deduct_hold(p_hold_id uuid, p_created_by uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hold record;
begin
  select * into hold from private.move_hold(p_hold_id, 'held', 'deducted');

  update public.credit_parts cp
  set held_fils = cp.held_fils - hp.amount_fils
  from public.hold_parts hp
  where hp.hold_id = p_hold_id and cp.id = hp.credit_part_id;

  perform private.record_transaction(
    hold.company_id, 'deduct', hold.paid_fils, hold.bonus_fils, p_hold_id => p_hold_id,
    p_description => hold.description, p_created_by => p_created_by
  );
end;
$$;

-- Returns charged credit to the same parts. Admins only, with a reason.
create function public.refund_deduction(p_hold_id uuid, p_reason text, p_admin_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hold record;
begin
  if not exists (
    select 1 from public.profiles where id = p_admin_id and role = 'admin'
  ) then
    raise exception 'admin_only';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason_required';
  end if;

  select * into hold from private.move_hold(p_hold_id, 'deducted', 'refunded');

  update public.credit_parts cp
  set available_fils = cp.available_fils + hp.amount_fils,
      expires_at = case
        when cp.expires_at <= now() then now() + make_interval(days => s.returned_credit_days)
        else cp.expires_at
      end
  from public.hold_parts hp, public.settings s
  where hp.hold_id = p_hold_id and cp.id = hp.credit_part_id;

  perform private.record_transaction(
    hold.company_id, 'refund', hold.paid_fils, hold.bonus_fils, p_hold_id => p_hold_id,
    p_description => hold.description, p_reason => btrim(p_reason), p_created_by => p_admin_id
  );
end;
$$;

-- Expiry ----------------------------------------------------------------------

-- Writes expired credit into the history for every wallet that needs it.
create function public.expire_credit()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  due_company_id uuid;
begin
  for due_company_id in
    select distinct company_id from public.credit_parts
    where available_fils > 0 and expires_at <= now()
    order by company_id
  loop
    perform private.lock_wallet(due_company_id);
    perform private.expire_wallet(due_company_id);
  end loop;
end;
$$;

-- Every hour. Balances are right in between too, because expired credit is never
-- counted or spent.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('expire-credit', '7 * * * *', 'select public.expire_credit()');

-- Reading balances ------------------------------------------------------------

-- The caller's own wallet. Runs with the caller's rights.
create function public.my_wallet()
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
    count(cp.id) = 0
  from (
    select now() + make_interval(days => expiry_warning_days) as until from public.settings
  ) w
  left join public.credit_parts cp on cp.company_id = (select private.my_company_id());
$$;

-- The admin client list, now with balances. The old version is replaced because
-- it returns more columns.
drop function public.search_clients(text, integer, integer);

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
  select m.id, m.full_name, m.email, m.company_name, m.created_at, m.total_count,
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

alter table public.settings enable row level security;
alter table public.topups enable row level security;
alter table public.credit_parts enable row level security;
alter table public.holds enable row level security;
alter table public.hold_parts enable row level security;
alter table public.transactions enable row level security;

create policy "Everyone logged in can read the money rules"
  on public.settings for select to authenticated
  using (true);

create policy "Admins change the money rules"
  on public.settings for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "Read own top-ups, admins read all"
  on public.topups for select to authenticated
  using (company_id = (select private.my_company_id()) or (select private.is_admin()));

create policy "Read own credit, admins read all"
  on public.credit_parts for select to authenticated
  using (company_id = (select private.my_company_id()) or (select private.is_admin()));

create policy "Read own transactions, admins read all"
  on public.transactions for select to authenticated
  using (company_id = (select private.my_company_id()) or (select private.is_admin()));

-- holds and hold_parts have no policy and no grant on purpose: nothing in the
-- app reads them directly yet.

-- Grants ----------------------------------------------------------------------

revoke all on
  public.settings, public.topups, public.credit_parts, public.holds, public.hold_parts,
  public.transactions
  from public, anon, authenticated, service_role;
revoke all on sequence public.receipt_number_seq, public.transactions_id_seq
  from public, anon, authenticated, service_role;

grant select on public.settings, public.topups, public.credit_parts, public.transactions
  to authenticated;
grant update on public.settings to authenticated;

-- Postgres lets everyone run a new function unless told otherwise.
revoke all on function
  public.start_topup(uuid, bigint, bigint),
  public.link_topup_checkout(uuid, text),
  public.set_topup_status(uuid, text),
  public.add_topup(uuid, text, text, bigint, text),
  public.hold_credit(uuid, bigint, text, uuid),
  public.release_hold(uuid, uuid),
  public.deduct_hold(uuid, uuid),
  public.refund_deduction(uuid, text, uuid),
  public.expire_credit(),
  public.my_wallet(),
  public.search_clients(text, integer, integer)
  from public, anon, authenticated, service_role;

grant execute on function public.my_wallet(), public.search_clients(text, integer, integer)
  to authenticated;

-- Server only (the secret key).
grant execute on function
  public.start_topup(uuid, bigint, bigint),
  public.link_topup_checkout(uuid, text),
  public.set_topup_status(uuid, text),
  public.add_topup(uuid, text, text, bigint, text),
  public.hold_credit(uuid, bigint, text, uuid),
  public.release_hold(uuid, uuid),
  public.deduct_hold(uuid, uuid),
  public.refund_deduction(uuid, text, uuid),
  public.expire_credit()
  to service_role;

revoke all on function
  private.block_history_change(),
  private.lock_wallet(uuid),
  private.record_transaction(uuid, text, bigint, bigint, uuid, uuid, text, text, uuid),
  private.expire_wallet(uuid),
  private.move_hold(uuid, text, text)
  from public, anon, authenticated, service_role;
