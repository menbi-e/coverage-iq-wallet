-- Extras: tiers in the client list, estimated reach and screenshots, monthly
-- statements, invite rewards and badges.
--
-- Invite rewards are bonus credit, so they expire, are spent and are kept out of
-- cash refunds by the same wallet functions as all other bonus credit.

-- Settings --------------------------------------------------------------------

alter table public.settings
  -- What each side gets. 0 switches invite rewards off.
  add column referral_reward_fils bigint not null default 50000 check (referral_reward_fils >= 0),
  add column referral_min_topup_fils bigint not null default 1000000 check (referral_min_topup_fils > 0),
  add column referral_max_per_year integer not null default 5 check (referral_max_per_year >= 0);

-- Invites ---------------------------------------------------------------------

-- The default is worked out per row, so existing companies get their own code too.
alter table public.companies
  add column invite_code text not null unique
    default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_company_id uuid not null references public.companies (id) on delete restrict,
  -- Unique, so a client can only ever be invited once.
  new_company_id uuid not null unique references public.companies (id) on delete restrict,
  status text not null default 'waiting' check (status in ('waiting', 'rewarded', 'not_counted')),
  not_counted_reason text check (
    not_counted_reason in ('known_client', 'small_topup', 'switched_off', 'inviter_gone')
  ),
  -- The first top-up, which decided it.
  topup_id uuid unique references public.topups (id) on delete restrict,
  reward_fils bigint check (reward_fils > 0),
  -- False when the inviter had already reached the yearly limit.
  referrer_rewarded boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  -- Set when the first top-up was paid back in cash. Unused rewards are removed.
  removed_at timestamptz,
  constraint not_yourself check (referrer_company_id <> new_company_id),
  constraint status_fits check (
    (status = 'waiting') = (decided_at is null)
    and (status = 'waiting') = (topup_id is null)
    and (status = 'rewarded') = (reward_fils is not null)
    and (status = 'not_counted') = (not_counted_reason is not null)
    and (status = 'rewarded' or (not referrer_rewarded and removed_at is null))
  )
);

create index referrals_referrer_idx on public.referrals (referrer_company_id, decided_at);

-- A reward is an adjustment that nobody made by hand.
alter table public.adjustments
  alter column created_by drop not null,
  add column referral_id uuid references public.referrals (id) on delete restrict,
  add constraint made_by_someone_or_invite check ((created_by is null) = (referral_id is not null));

-- A second lock on the door: one invite pays each side at most once.
create unique index adjustments_one_reward_per_side
  on public.adjustments (referral_id, company_id) where direction = 'add' and referral_id is not null;
create index adjustments_referral_idx on public.adjustments (referral_id);

-- So the admin page can tell invite rewards from credit added by hand.
alter table public.credit_parts
  add column is_referral boolean not null default false check (not is_referral or adjustment_id is not null);

alter table public.transactions
  drop constraint transactions_type_check,
  drop constraint types_have_their_source,
  add constraint transactions_type_check check (type in (
    'topup', 'hold', 'release', 'deduct', 'refund', 'expire',
    'adjust_add', 'adjust_remove', 'cash_refund', 'cash_refund_returned',
    'referral_add', 'referral_remove'
  )),
  add constraint types_have_their_source check (
    case
      when type = 'topup' then topup_id is not null and adjustment_id is null
      when type = 'expire' then (topup_id is null) <> (adjustment_id is null)
      when type in ('adjust_add', 'adjust_remove', 'referral_add', 'referral_remove')
        then adjustment_id is not null and topup_id is null
      else topup_id is null and adjustment_id is null
    end
  ),
  add constraint invites_are_bonus check (type not in ('referral_add', 'referral_remove') or paid_fils = 0);

drop index public.transactions_one_per_adjustment;
create unique index transactions_one_per_adjustment on public.transactions (adjustment_id)
  where type in ('adjust_add', 'adjust_remove', 'referral_add', 'referral_remove');

alter table public.notifications
  drop constraint notifications_kind_check,
  drop constraint only_credit_has_no_story,
  add constraint notifications_kind_check check (kind in (
    'requested', 'pitching', 'secured', 'live',
    'cancelled_by_client', 'cancelled_by_agency', 'not_published', 'refund_handled',
    'logged_hold', 'logged_live', 'story_refunded', 'credit_added', 'credit_removed',
    'refund_declined', 'refund_paid', 'refund_failed', 'nudge',
    'referral_reward', 'referral_removed'
  )),
  add constraint only_credit_has_no_story check (
    (story_id is null) = (kind in (
      'credit_added', 'credit_removed', 'nudge', 'referral_reward', 'referral_removed'
    ))
  );

alter table public.audit_log
  drop constraint audit_log_action_check,
  add constraint audit_log_action_check check (action in (
    'story_logged', 'story_moved', 'story_closed', 'story_refunded',
    'credit_added', 'credit_removed',
    'refund_approved', 'refund_declined', 'cash_refund_paid', 'cash_refund_failed',
    'publication_added', 'publication_changed', 'rules_changed',
    'promo_added', 'promo_changed', 'nudge_changed',
    'story_results', 'referral_rewarded', 'referral_removed'
  ));

-- These are in the app only, so they put no email in the queue.
create or replace function private.queue_notification_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind not in ('credit_added', 'credit_removed', 'refund_handled', 'referral_reward', 'referral_removed') then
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

-- Who counts as a new client ----------------------------------------------------

-- The same inbox written differently: sara+2@gmail.com and s.ara@gmail.com.
create function private.email_key(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when domain in ('gmail.com', 'googlemail.com') then replace(local, '.', '') || '@gmail.com'
    else local || '@' || domain
  end
  from (
    select split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1) as local,
      split_part(lower(btrim(p_email)), '@', 2) as domain
  ) parts;
$$;

-- The company part of an email. Null for addresses anyone can get.
create function private.company_domain(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(case
    when domain ~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|zoho|mail|proton|protonmail|yandex)\.'
      or domain in ('pm.me', 'emirates.net.ae', 'eim.ae') then ''
    else domain
  end, '')
  from (select split_part(lower(btrim(p_email)), '@', 2) as domain) d;
$$;

-- "Noor Skin L.L.C." and "noor-skin" are the same company.
create function private.company_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when lower(btrim(p_name)) <> 'my company' then nullif(regexp_replace(
    regexp_replace(
      replace(lower(p_name), '.', ''), '\m(llc|fz|fze|fzc|fzco|dmcc|ltd|limited|inc)\M', '', 'g'
    ),
    '[^[:alnum:]]', '', 'g'
  ), '') end;
$$;

-- Does the new client look like the inviter, or like someone who was a client
-- already? Accounts that never confirmed their email don't count, so a first try
-- with a typing mistake doesn't spoil the invite.
create function private.is_known_client(p_referral public.referrals)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.companies n
    join public.profiles np on np.company_id = n.id
    join public.companies c on c.id <> n.id
    join public.profiles p on p.company_id = c.id
    left join auth.users u on u.id = p.id
    where n.id = (p_referral).new_company_id
      and (
        c.id = (p_referral).referrer_company_id
        or (c.created_at <= n.created_at and u.email_confirmed_at is not null)
      )
      and (
        private.email_key(p.email) = private.email_key(np.email)
        or private.company_domain(p.email) = private.company_domain(np.email)
        or private.company_key(c.name) = private.company_key(n.name)
      )
  );
$$;

create or replace function private.handle_new_user()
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

  -- An invite link only leaves a note here. It pays nothing until the first
  -- top-up, and a wrong code never stops anyone from signing up.
  insert into public.referrals (referrer_company_id, new_company_id)
  select co.id, new_company_id
  from public.companies co
  join public.profiles p on p.company_id = co.id and p.role = 'client'
  where co.invite_code = new.raw_user_meta_data ->> 'invite_code' and co.id <> new_company_id
  limit 1;

  return new;
end;
$$;

-- What a good invite link offers, for the sign-up page. No row for a wrong code.
-- It never says whose link it is.
create function public.invite_offer(p_code text)
returns table (reward_fils bigint, min_topup_fils bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select s.referral_reward_fils, s.referral_min_topup_fils
  from public.settings s
  where s.referral_reward_fils > 0 and exists (
    select 1 from public.companies c
    join public.profiles p on p.company_id = c.id and p.role = 'client'
    where c.invite_code = p_code
  );
$$;

-- Paying and removing rewards -----------------------------------------------------

create function private.add_referral_credit(p_referral public.referrals, p_company_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  is_inviter boolean := p_company_id = (p_referral).referrer_company_id;
  before jsonb;
  new_id uuid := gen_random_uuid();
begin
  perform private.lock_wallet(p_company_id);
  perform private.expire_wallet(p_company_id);
  before := private.wallet_now(p_company_id);

  insert into public.adjustments (id, company_id, direction, amount_fils, reason, referral_id)
  values (new_id, p_company_id, 'add', (p_referral).reward_fils, 'Invite reward', (p_referral).id);
  insert into public.credit_parts (
    company_id, adjustment_id, kind, original_fils, available_fils, expires_at, is_referral
  )
  select p_company_id, new_id, 'bonus', (p_referral).reward_fils, (p_referral).reward_fils,
    now() + make_interval(months => credit_valid_months), true
  from public.settings;

  -- Never names the other client.
  perform private.record_transaction(
    p_company_id, 'referral_add', 0, (p_referral).reward_fils, p_adjustment_id => new_id,
    p_description => case when is_inviter
      then 'Thank you for inviting a new client' else 'Welcome credit from your invite' end
  );
  perform private.notify_wallet(p_company_id, 'referral_reward', (p_referral).reward_fils);
  -- Only admins read this one.
  perform private.audit(
    null, 'referral_rewarded', p_company_id,
    (select case when is_inviter then 'Invited ' else 'Invited by ' end || name from public.companies
      where id = case when is_inviter then (p_referral).new_company_id else (p_referral).referrer_company_id end),
    before, private.wallet_now(p_company_id), null
  );
end;
$$;

-- Decides an invite when the new client's first top-up is paid. Runs inside
-- add_topup, so a payment that arrives twice never gets here twice.
create function private.reward_referral(p_topup_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  topup public.topups;
  invite public.referrals;
  rules public.settings;
  problem text;
  under_limit boolean;
begin
  select * into strict topup from public.topups where id = p_topup_id;
  select * into invite from public.referrals
  where new_company_id = topup.company_id and status = 'waiting' for update;
  if not found then
    return;
  end if;
  select * into strict rules from public.settings;

  problem := case
    when rules.referral_reward_fils = 0 then 'switched_off'
    -- Someone who had topped up before isn't a new client.
    when exists (
      select 1 from public.topups
      where company_id = topup.company_id and status = 'paid' and id <> topup.id
    ) then 'known_client'
    when topup.credit_fils < rules.referral_min_topup_fils then 'small_topup'
    when not exists (
      select 1 from public.profiles
      where company_id = invite.referrer_company_id and role = 'client'
    ) then 'inviter_gone'
    when private.is_known_client(invite) then 'known_client'
  end;
  if problem is not null then
    update public.referrals
    set status = 'not_counted', not_counted_reason = problem, topup_id = topup.id, decided_at = now()
    where id = invite.id;
    return;
  end if;

  -- With the inviter's wallet locked, two friends paying at the same moment can't
  -- both get the last reward. The inviter is always the older company, so two of
  -- these can never wait for each other.
  perform private.lock_wallet(invite.referrer_company_id);
  select count(*) < rules.referral_max_per_year into under_limit
  from public.referrals
  where referrer_company_id = invite.referrer_company_id and referrer_rewarded
    and decided_at > now() - interval '1 year';

  update public.referrals
  set status = 'rewarded', reward_fils = rules.referral_reward_fils, topup_id = topup.id,
      referrer_rewarded = under_limit, decided_at = now()
  where id = invite.id
  returning * into invite;

  perform private.add_referral_credit(invite, invite.new_company_id);
  if under_limit then
    perform private.add_referral_credit(invite, invite.referrer_company_id);
  end if;
end;
$$;

-- Takes back what is unused of rewards that no longer count. Credit that is on
-- hold is left alone. If it comes back later, the trigger below removes it then.
create function private.remove_referral_credit(p_company_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  part record;
  before jsonb;
  new_id uuid;
begin
  perform private.lock_wallet(p_company_id);
  perform private.expire_wallet(p_company_id);
  for part in
    select cp.id, cp.available_fils, r.id as referral_id
    from public.credit_parts cp
    join public.adjustments a on a.id = cp.adjustment_id
    join public.referrals r on r.id = a.referral_id and r.removed_at is not null
    where cp.company_id = p_company_id and cp.available_fils > 0
    order by cp.created_at, cp.id
  loop
    before := private.wallet_now(p_company_id);
    new_id := gen_random_uuid();
    update public.credit_parts set available_fils = 0 where id = part.id;
    insert into public.adjustments (id, company_id, direction, amount_fils, reason, referral_id)
    values (new_id, p_company_id, 'remove', part.available_fils, 'Invite no longer counts', part.referral_id);
    perform private.record_transaction(
      p_company_id, 'referral_remove', 0, part.available_fils, p_adjustment_id => new_id,
      p_description => 'This invite no longer counts'
    );
    perform private.notify_wallet(p_company_id, 'referral_removed', part.available_fils);
    perform private.audit(
      null, 'referral_removed', p_company_id, 'First top-up was paid back in cash',
      before, private.wallet_now(p_company_id), null
    );
  end loop;
end;
$$;

create function private.on_cash_refund_paid()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  invite public.referrals;
begin
  update public.referrals set removed_at = now()
  where topup_id = new.topup_id and status = 'rewarded' and removed_at is null
  returning * into invite;
  if found then
    perform private.remove_referral_credit(invite.new_company_id);
    perform private.remove_referral_credit(invite.referrer_company_id);
  end if;
  return null;
end;
$$;

create trigger cash_refunds_end_invite
  after update on public.cash_refunds
  for each row when (new.status = 'paid' and old.status <> 'paid')
  execute function private.on_cash_refund_paid();

create function private.on_credit_returned()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform private.remove_referral_credit(new.company_id);
  return null;
end;
$$;

create trigger transactions_end_invite
  after insert on public.transactions
  for each row when (new.type in ('release', 'refund'))
  execute function private.on_credit_returned();

create or replace function public.add_topup(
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
  perform private.reward_referral(topup.id);
  return true;
end;
$$;

-- One wallet that is busy is skipped, not waited for. It writes down its own
-- expired credit anyway, and waiting while holding other wallets could block them.
create or replace function public.expire_credit()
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
    perform 1 from public.companies where id = due_company_id for no key update skip locked;
    if found then
      perform private.expire_wallet(due_company_id);
    end if;
  end loop;
end;
$$;

-- How much unused invite credit this client loses if this story is paid back in
-- cash. 0 when the story wasn't paid from that first top-up.
create function public.refund_invite_credit(p_story_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(cp.available_fils), 0)::bigint
  from public.stories s
  join public.referrals r
    on r.new_company_id = s.company_id and r.status = 'rewarded' and r.removed_at is null
  join public.adjustments a on a.referral_id = r.id and a.company_id = s.company_id and a.direction = 'add'
  join public.credit_parts cp on cp.adjustment_id = a.id and cp.expires_at > now()
  where s.id = p_story_id
    and (s.company_id = (select private.my_company_id()) or (select private.is_admin()))
    and exists (select 1 from private.story_refund_lines(s.id) l where l.topup_id = r.topup_id);
$$;

-- The client's own link and numbers. Only counts, never who.
create function public.my_invites()
returns table (
  invite_code text,
  joined integer,
  rewards_this_year integer,
  -- About the invite this client came with: null, 'waiting', 'rewarded' or 'not_counted'.
  own_invite text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.invite_code,
    (select count(*) from public.referrals where referrer_company_id = c.id)::integer,
    (select count(*) from public.referrals
      where referrer_company_id = c.id and referrer_rewarded
        and decided_at > now() - interval '1 year')::integer,
    -- 'waiting' never hints that the invite may not count: that would tell
    -- a stranger which companies are clients already.
    (select r.status from public.referrals r where r.new_company_id = c.id)
  from public.companies c
  where c.id = (select private.my_company_id());
$$;

-- Rules -------------------------------------------------------------------------

-- Now also the invite rewards.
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
    offer_ending_hours,referral_reward_fils,referral_min_topup_fils,referral_max_per_year}';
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
    or new.offer_ending_hours not between 1 and 336
    or new.referral_min_topup_fils not between 1 and new.topup_max_fils
    or new.referral_reward_fils not between 0 and new.referral_min_topup_fils / 2
    or new.referral_max_per_year not between 0 and 100 then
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
      referral_reward_fils = new.referral_reward_fils,
      referral_min_topup_fils = new.referral_min_topup_fils,
      referral_max_per_year = new.referral_max_per_year,
      version = old.version + 1
  where id;

  perform private.audit(p_admin_id, 'rules_changed', null, 'Money rules', before, after, why);
end;
$$;

-- Reach and screenshots -----------------------------------------------------------

alter table public.stories
  add column reach_estimate bigint check (reach_estimate between 1 and 1000000000),
  add column reach_source text check (char_length(btrim(reach_source)) between 1 and 200),
  add column screenshot_path text unique,
  add constraint reach_has_source check ((reach_estimate is null) = (reach_source is null)),
  add constraint screenshot_is_its_own check (screenshot_path like id::text || '/%'),
  add constraint results_only_when_live check (
    status = 'live' or (reach_estimate is null and screenshot_path is null)
  );

-- Private: nothing in it has a public address. The size and types are checked by
-- the storage service too, not only by the app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('story-screenshots', 'story-screenshots', false, 4194304, '{image/png,image/jpeg,image/webp}')
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Whoever can read the story can open its screenshot: that client, and admins.
-- There is no rule for adding or deleting, so only the server can.
create policy "Read screenshots of own stories, admins read all"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'story-screenshots'
    and exists (select 1 from public.stories s where s.screenshot_path = objects.name)
  );

-- Saves the results of a live story. A null path keeps the screenshot unless
-- p_remove_screenshot is set. Returns the file that is no longer needed.
create function public.save_story_results(
  p_admin_id uuid,
  p_story_id uuid,
  p_reach bigint,
  p_source text,
  p_screenshot_path text,
  p_remove_screenshot boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  old public.stories;
  new_path text;
  change record;
begin
  perform private.require_admin(p_admin_id);
  old := private.lock_story(p_story_id);
  if old.status <> 'live' then
    raise exception 'not_live';
  end if;
  new_path := case when p_remove_screenshot then null else coalesce(p_screenshot_path, old.screenshot_path) end;

  begin
    update public.stories
    set reach_estimate = p_reach, reach_source = nullif(btrim(p_source), ''), screenshot_path = new_path
    where id = old.id;
  exception when check_violation then
    raise exception 'invalid_results';
  end;

  select * into change from private.what_changed(
    jsonb_strip_nulls(jsonb_build_object(
      'reach_estimate', old.reach_estimate, 'reach_source', old.reach_source, 'screenshot', old.screenshot_path
    )),
    jsonb_build_object(
      'reach_estimate', p_reach, 'reach_source', nullif(btrim(p_source), ''), 'screenshot', new_path
    )
  );
  perform private.audit(
    p_admin_id, 'story_results', old.company_id, old.publication_name || ': ' || old.title,
    change.before, change.after, null
  );
  return case when old.screenshot_path is distinct from new_path then old.screenshot_path end;
end;
$$;

-- Statements ------------------------------------------------------------------------

-- Everything for one month in Dubai time, read in one go so it always fits
-- together. Runs with the caller's rights: another client's id gives nothing.
create function public.statement_data(p_company_id uuid, p_month date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with month as (
    select date_trunc('month', p_month::timestamp) at time zone 'Asia/Dubai' as starts,
      (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'Asia/Dubai' as ends
  ), lines as (
    select t.* from public.transactions t, month m
    where t.company_id = p_company_id and t.created_at >= m.starts and t.created_at < m.ends
  )
  select jsonb_build_object(
    'opening', (
      -- Every type once, with what it adds up to before this month.
      select coalesce(jsonb_object_agg(type, amount), '{}') from (
        select t.type, sum(t.amount_fils) as amount from public.transactions t, month m
        where t.company_id = p_company_id and t.created_at < m.starts group by t.type
      ) earlier
    ),
    'lines', (select coalesce(jsonb_agg(to_jsonb(l) order by l.id), '[]') from lines l),
    -- A discount never enters the wallet, so it comes from the charged stories.
    'discounts_fils', (
      select coalesce(sum(s.discount_fils), 0) from public.stories s
      where s.company_id = p_company_id
        and s.hold_id in (select l.hold_id from lines l where l.type = 'deduct')
    )
  );
$$;

-- Badges ----------------------------------------------------------------------------

-- Counted from the client's own live stories every time. Months are in Dubai
-- time. The current streak also counts when this month has no live story yet.
create function public.my_badges()
returns table (live_stories integer, publication_tiers text[], streak integer, best_streak integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with live as (
    select publication_tier, date_trunc('month', live_at at time zone 'Asia/Dubai') as month
    from public.stories
    where company_id = (select private.my_company_id()) and status = 'live'
  ), runs as (
    select count(*)::integer as months, max(month) as last_month
    from (
      select month, month - make_interval(months => (row_number() over (order by month))::integer) as run
      from (select distinct month from live) months
    ) numbered
    group by run
  )
  select
    (select count(*) from live)::integer,
    (select coalesce(array_agg(distinct publication_tier), '{}') from live),
    coalesce((
      select months from runs
      where last_month >= date_trunc('month', now() at time zone 'Asia/Dubai') - interval '1 month'
      order by last_month desc limit 1
    ), 0),
    coalesce((select max(months) from runs), 0);
$$;

-- Admin reading ---------------------------------------------------------------------

-- The highest tier reached, for the client list. Null for everyone but admins.
create function private.current_tier(p_company_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.tier from private.tier_status(p_company_id) t
  where t.is_reached and (select private.is_admin())
  order by t.from_fils desc limit 1;
$$;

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
  is_low boolean,
  tier text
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
    w.ready_fils, w.held_fils, w.ready_fils < s.low_balance_fils,
    private.current_tier(m.company_id)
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

-- Invite rewards are their own lines, and part of what is still owed.
drop function public.admin_overview();
drop function private.overview();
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
  discounts_fils bigint,
  referral_fils bigint,
  referral_removed_fils bigint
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
      sum(case when type in ('topup', 'adjust_add', 'referral_add', 'refund', 'cash_refund_returned') then bonus
        when type in ('deduct', 'expire', 'adjust_remove', 'referral_remove', 'cash_refund') then -bonus end) as owed_bonus,
      sum(paid + bonus) filter (where type = 'expire') as expired,
      sum(case type when 'cash_refund' then paid when 'cash_refund_returned' then -paid end) as cash_paid,
      sum(case type when 'cash_refund' then bonus when 'cash_refund_returned' then -bonus end) as cash_bonus,
      sum(paid + bonus) filter (where type = 'referral_add') as referral,
      sum(paid + bonus) filter (where type = 'referral_remove') as referral_removed
    from sums
  )
  select
    coalesce(loaded_paid, 0)::bigint, coalesce(loaded_bonus, 0)::bigint,
    coalesce(added, 0)::bigint, coalesce(removed, 0)::bigint,
    coalesce(used_paid, 0)::bigint, coalesce(used_bonus, 0)::bigint, coalesce(held, 0)::bigint,
    coalesce(owed_paid, 0)::bigint, coalesce(owed_bonus, 0)::bigint, coalesce(expired, 0)::bigint,
    coalesce(cash_paid, 0)::bigint, coalesce(cash_bonus, 0)::bigint,
    (select coalesce(sum(discount_fils), 0) from public.stories where status = 'live')::bigint,
    coalesce(referral, 0)::bigint, coalesce(referral_removed, 0)::bigint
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
  discounts_fils bigint,
  referral_fils bigint,
  referral_removed_fils bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.* from private.overview() o where (select private.is_admin());
$$;

-- Row Level Security ------------------------------------------------------------------

alter table public.referrals enable row level security;

-- Clients only get counts, from my_invites.
create policy "Admins read invites"
  on public.referrals for select to authenticated
  using ((select private.is_admin()));

-- Grants --------------------------------------------------------------------------------

revoke all on public.referrals from public, anon, authenticated, service_role;
grant select on public.referrals to authenticated;

revoke all on function
  public.invite_offer(text),
  public.refund_invite_credit(uuid),
  public.my_invites(),
  public.save_story_results(uuid, uuid, bigint, text, text, boolean),
  public.statement_data(uuid, date),
  public.my_badges(),
  public.search_clients(text, integer, integer),
  public.admin_overview()
  from public, anon, authenticated, service_role;

grant execute on function
  public.refund_invite_credit(uuid),
  public.my_invites(),
  public.statement_data(uuid, date),
  public.my_badges(),
  public.search_clients(text, integer, integer),
  public.admin_overview()
  to authenticated;

-- Server only (the secret key).
grant execute on function
  public.invite_offer(text),
  public.save_story_results(uuid, uuid, bigint, text, text, boolean)
  to service_role;

revoke all on function
  private.email_key(text),
  private.company_domain(text),
  private.company_key(text),
  private.is_known_client(public.referrals),
  private.add_referral_credit(public.referrals, uuid),
  private.reward_referral(uuid),
  private.remove_referral_credit(uuid),
  private.on_cash_refund_paid(),
  private.on_credit_returned(),
  private.current_tier(uuid),
  private.overview()
  from public, anon, authenticated, service_role;

-- Used by the client list, which runs as the reader.
grant execute on function private.current_tier(uuid) to authenticated;
