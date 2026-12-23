-- Replaces nonsense test words for the company "Noor Skin" with realistic ones.
-- Not a migration. Run it by hand in the Supabase SQL Editor. Running it again
-- changes nothing more.
--
-- It only writes words: story titles, descriptions and reasons. Before it
-- finishes it compares every amount, status and date with how they were. If
-- anything other than those words is different, it stops and undoes everything.
--
-- It can't change the transaction history and the audit log. Nobody can, on
-- purpose. An old title stays readable there.
--
-- To see what it would do without saving, change "commit" near the end to "rollback".

begin;

-- Nonsense is: no spaces and no real word, keyboard mashing, or a test word.
create or replace function pg_temp.is_nonsense(words text, min_words integer)
returns boolean language sql immutable as $$
  select words is not null and (
    coalesce(array_length(regexp_split_to_array(btrim(words), '\s+'), 1), 0) < min_words
    -- test, testing 2, asdf, qwerty, xxx, abc, blah, lorem ipsum
    or words ~* '^\W*(test|testing|tests|asd\w*|sdf\w*|qwe\w*|zxc\w*|abc\w*|xyz|foo|bar|blah|lorem|dummy|sample|n/?a|none|hi|hello|ok)(\W+\w{0,4})*\W*$'
    or words ~* '\m(asdf\w*|qwert\w*|zxcv\w*|lorem|ipsum|blah)\M'
    -- the same letter four times, a long run of consonants, or no vowel at all
    -- (only for Latin letters, so Arabic is left alone)
    or words ~* '([a-z])\1{3}'
    or words ~* '[bcdfghjklmnpqrstvwxz]{7}'
    or (words ~ '^[ -~]*$' and words !~* '[aeiouy]')
    or words !~ '[[:alpha:]]{2}'
  );
$$;

-- One code for everything except the words this script may change.
create or replace function pg_temp.fingerprint()
returns text language sql as $$
  select md5(string_agg(what || id || content, '|' order by what, id)) from (
  select 'story' as what, id::text, (to_jsonb(s) - '{title,description,end_reason,price_reason}'::text[])::text as content from public.stories s
  union all select 'request', id::text, (to_jsonb(r) - 'note')::text from public.refund_requests r
  union all select 'refund', id::text, (to_jsonb(f) - 'reason')::text from public.story_refunds f
  union all select 'adjustment', id::text, (to_jsonb(a) - 'reason')::text from public.adjustments a
  union all select 'credit', id::text, to_jsonb(c)::text from public.credit_parts c
  union all select 'hold', id::text, to_jsonb(h)::text from public.holds h
  union all select 'topup', id::text, to_jsonb(t)::text from public.topups t
  union all select 'cash', id::text, to_jsonb(c)::text from public.cash_refunds c
  union all select 'transaction', id::text, to_jsonb(t)::text from public.transactions t
  union all select 'others', id::text, md5(title || description || coalesce(end_reason, '') || coalesce(price_reason, ''))
    from public.stories where company_id <> (select id from public.companies where lower(btrim(name)) = 'noor skin')
  ) everything_else;
$$;

do $$
declare
  noor uuid;
  how_many integer;
  before text;
  item record;
  spare integer := 0;
  titles constant text[] := array[
    'Noor Skin launches its first vitamin C serum',
    'Noor Skin opens a flagship store in Dubai Mall',
    'How Noor Skin formulates for Gulf summers',
    'Noor Skin founder on building a UAE beauty brand',
    'Noor Skin moves to fully refillable packaging',
    'Noor Skin expands to Saudi Arabia',
    'Dermatologists and Noor Skin on daily sun care',
    'Noor Skin introduces a fragrance-free range',
    'Noor Skin partners with local date farmers',
    'Noor Skin shares its Ramadan skincare guide',
    'Noor Skin opens a research lab in Dubai',
    'Noor Skin marks three years in the UAE'
  ];
  descriptions constant text[] := array[
    'A lightweight serum made for hot, humid weather. We can offer an interview with the founder, product photos and samples.',
    'The first flagship store, with free skin consultations. Opening photos and a store tour are available.',
    'Why heat and air conditioning change what skin needs, explained by our head of product.',
    'The founder tells how the brand grew from a home kitchen to stores across the Emirates.',
    'Every bottle can now be refilled in store. We can share the numbers behind the change and photos.',
    'The brand opens its first stores in Riyadh and Jeddah, with a team hired locally.',
    'Simple advice on sun protection in the Gulf, with quotes from two dermatologists.',
    'A new range for sensitive skin, tested with dermatologists. Product photos and samples are available.',
    'Date seed oil from farms in Al Ain is now part of the range. Farm photos are available.',
    'Practical tips for looking after your skin while fasting, from our in-house experts.',
    'The new lab develops products for the Gulf climate. Lab photos and an interview are available.',
    'A look back at three years, with customer stories and plans for the next one.'
  ];
begin
  select count(*) into how_many from public.companies where lower(btrim(name)) = 'noor skin';
  if how_many <> 1 then
    raise exception 'Found % companies called "Noor Skin", expected 1. Nothing was changed.', how_many;
  end if;
  select id into noor from public.companies where lower(btrim(name)) = 'noor skin';

  before := pg_temp.fingerprint();

  for item in
    select s.id, s.title, s.description from public.stories s
    where s.company_id = noor
      and (pg_temp.is_nonsense(s.title, 2) or pg_temp.is_nonsense(s.description, 3))
    order by s.created_at, s.id
  loop
    -- The next title that this company doesn't have yet.
    loop
      spare := spare + 1;
      exit when spare > array_length(titles, 1)
        or not exists (select 1 from public.stories s where s.company_id = noor and s.title = titles[spare]);
    end loop;
    how_many := (spare - 1) % array_length(titles, 1) + 1;
    update public.stories
    set title = case
          when not pg_temp.is_nonsense(item.title, 2) then item.title
          when spare > array_length(titles, 1) then titles[how_many] || ', part ' || (spare - 1) / array_length(titles, 1) + 1
          else titles[how_many]
        end,
        description = case
          when pg_temp.is_nonsense(item.title, 2) then descriptions[how_many]
          else 'We can offer an interview with the founder, photos and more details on request.'
        end
    where id = item.id;
  end loop;

  update public.stories
  set end_reason = case ended_by
        when 'outlet' then 'The editor has no space for this topic this month.'
        else 'The launch date moved, so the story is on pause.'
      end
  where company_id = noor and pg_temp.is_nonsense(end_reason, 2);

  update public.stories set price_reason = 'Special rate agreed with the publication.'
  where company_id = noor and pg_temp.is_nonsense(price_reason, 2);

  update public.refund_requests
  set note = case status
        when 'declined' then 'The credit is still yours. Let''s use it for the next launch.'
        else 'Approved, because the story was not published.'
      end
  where company_id = noor and pg_temp.is_nonsense(note, 2);

  update public.story_refunds
  set reason = 'The article went online with the wrong product photo.'
  where story_id in (select id from public.stories where company_id = noor)
    and pg_temp.is_nonsense(reason, 2);

  update public.adjustments
  set reason = case direction
        when 'add' then 'Goodwill credit for a delayed story.'
        else 'Correction of credit that was added twice.'
      end
  where company_id = noor and pg_temp.is_nonsense(reason, 2);

  if pg_temp.fingerprint() is distinct from before then
    raise exception 'Something other than the words changed. Everything was undone.';
  end if;
end;
$$;

commit;

-- What the stories look like now.
select s.title, s.description, s.status, s.end_reason as reason
from public.stories s join public.companies c on c.id = s.company_id
where lower(btrim(c.name)) = 'noor skin'
order by s.created_at;
