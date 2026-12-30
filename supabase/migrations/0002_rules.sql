-- =====================================================================
-- AI Universe — game rules enforced inside the database
-- =====================================================================

-- ---------------------------------------------------------------------
-- New auth user → profile row
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(new.email, '@', 1), 'Landlord'))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- POPULATION: a resident is any character with a neighbourhood whose
-- status is not 'deceased'. The neighbourhood row is the counter; the
-- conditional UPDATE takes a row lock, so simultaneous births/moves into
-- the same neighbourhood serialize and can never exceed max_population.
-- ---------------------------------------------------------------------
create or replace function public.tg_character_population() returns trigger
language plpgsql as $$
declare
  old_counted boolean := false;
  new_counted boolean := false;
begin
  if tg_op in ('UPDATE','DELETE') then
    old_counted := old.neighbourhood_id is not null and old.status <> 'deceased';
  end if;
  if tg_op in ('INSERT','UPDATE') then
    new_counted := new.neighbourhood_id is not null and new.status <> 'deceased';
  end if;

  if tg_op = 'UPDATE' and old_counted and new_counted and old.neighbourhood_id = new.neighbourhood_id then
    return new;
  end if;

  -- Lock both neighbourhood rows in a stable order to avoid deadlocks on A→B / B→A moves.
  if old_counted and new_counted then
    perform 1 from public.neighbourhoods
      where id in (old.neighbourhood_id, new.neighbourhood_id) order by id for update;
  end if;

  if old_counted then
    update public.neighbourhoods set population = population - 1 where id = old.neighbourhood_id;
  end if;

  if new_counted then
    update public.neighbourhoods set population = population + 1
      where id = new.neighbourhood_id and population < max_population;
    if not found then
      raise exception 'NEIGHBOURHOOD_FULL' using errcode = 'P0001', detail = new.neighbourhood_id::text;
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create trigger character_population
  after insert or update of neighbourhood_id, status or delete on public.characters
  for each row execute function public.tg_character_population();

-- Find a neighbourhood with room (preferred first, then the emptiest).
-- Returns null when every neighbourhood is full — the caller then
-- creates a new neighbourhood (which starts with 50 residents).
create or replace function public.find_neighbourhood_with_room(p_universe uuid, p_preferred uuid, p_needed integer default 1)
returns uuid language sql stable as $$
  select id from public.neighbourhoods
   where universe_id = p_universe and population + p_needed <= max_population
   order by (id = p_preferred) desc nulls last, population asc
   limit 1
$$;

-- ---------------------------------------------------------------------
-- LEGAL STATUS: only a standing guilty verdict can make an AI 'convicted'.
-- Being villainous never implies guilt.
-- ---------------------------------------------------------------------
create or replace function public.tg_guard_legal_status() returns trigger
language plpgsql as $$
begin
  if new.legal_status = 'convicted'
     and (tg_op = 'INSERT' or old.legal_status is distinct from 'convicted') then
    if not exists (
      select 1 from public.verdicts v
       where v.accused_id = new.id and v.outcome = 'guilty' and not v.overturned
    ) then
      raise exception 'GUILT_REQUIRES_CONVICTION' using errcode = 'P0001',
        detail = 'An AI can only become legally guilty through a guilty court verdict.';
    end if;
  end if;
  return new;
end $$;

create trigger guard_legal_status
  before insert or update of legal_status on public.characters
  for each row execute function public.tg_guard_legal_status();

-- After a verdict is recorded or overturned, derive the legal status.
create or replace function public.tg_verdict_sets_status() returns trigger
language plpgsql as $$
begin
  update public.characters c
     set legal_status = case
       when exists (select 1 from public.verdicts v where v.accused_id = c.id and v.outcome = 'guilty' and not v.overturned)
         then 'convicted'
       else 'acquitted' end
   where c.id = new.accused_id;
  return new;
end $$;

create trigger verdict_sets_status
  after insert or update of overturned, outcome on public.verdicts
  for each row execute function public.tg_verdict_sets_status();

-- ---------------------------------------------------------------------
-- WORK SENTENCES: no appeal.
-- ---------------------------------------------------------------------
create or replace function public.tg_block_work_appeal() returns trigger
language plpgsql as $$
begin
  if (select kind from public.sentences where id = new.sentence_id) = 'work' then
    raise exception 'WORK_SENTENCE_NOT_APPEALABLE' using errcode = 'P0001',
      detail = 'Work sentences cannot be appealed.';
  end if;
  return new;
end $$;

create trigger block_work_appeal before insert on public.appeals
  for each row execute function public.tg_block_work_appeal();

-- ---------------------------------------------------------------------
-- POLICE GUARD RULE: officers on a work sentence guard the AI that
-- RECEIVES the work (beneficiary), never the AI performing it (worker).
-- The officer must hold an active Police Officer job.
-- ---------------------------------------------------------------------
create or replace function public.tg_police_guard_rule() returns trigger
language plpgsql as $$
declare
  ws record;
begin
  if not exists (
    select 1 from public.employment e join public.jobs j on j.id = e.job_id
     where e.character_id = new.officer_id and e.status = 'active' and j.kind = 'police_officer'
  ) then
    raise exception 'OFFICER_NOT_POLICE' using errcode = 'P0001',
      detail = 'Only AIs employed as Police Officers can take police assignments.';
  end if;

  if new.work_sentence_id is not null then
    select worker_id, beneficiary_id into ws from public.work_sentences where id = new.work_sentence_id;
    if new.duty <> 'guard_work_beneficiary' then
      raise exception 'POLICE_DUTY_MISMATCH' using errcode = 'P0001';
    end if;
    if new.guarded_character_id is distinct from ws.beneficiary_id then
      raise exception 'POLICE_MUST_GUARD_BENEFICIARY' using errcode = 'P0001',
        detail = 'Police guard the AI receiving the work, not the AI performing it.';
    end if;
    if new.officer_id in (ws.worker_id, ws.beneficiary_id) then
      raise exception 'OFFICER_CONFLICT' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create trigger police_guard_rule before insert or update on public.police_assignments
  for each row execute function public.tg_police_guard_rule();

-- ---------------------------------------------------------------------
-- PRISON OUTFITS: imprisonment swaps only the outfit layer and adds a
-- badge; face/name/identity (appearance, name) are never touched.
-- Release restores the saved outfit and removes the badge.
-- ---------------------------------------------------------------------
create or replace function public.prison_uniform() returns jsonb
language sql immutable as $$
  select '{"style":"jumpsuit","primary":"#f97316","secondary":"#7c2d12","pattern":"stripes","label":"prison"}'::jsonb
$$;

create or replace function public.tg_prison_outfit() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' and new.status = 'incarcerated' then
    update public.characters
       set saved_outfit = case when outfit->>'label' = 'prison' then saved_outfit else outfit end,
           outfit = public.prison_uniform(),
           prisoner_badge = new.prisoner_number,
           status = 'imprisoned',
           location_kind = 'prison',
           activity = 'serving time in the City Correctional Centre'
     where id = new.character_id;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'released' then
      update public.characters
         set outfit = coalesce(saved_outfit, outfit),
             saved_outfit = null,
             prisoner_badge = null,
             status = case when status = 'deceased' then status else 'active' end,
             location_kind = 'home',
             activity = 'adjusting to life after release'
       where id = new.character_id;
    elsif new.status = 'escaped' then
      -- Abstract fictional event: the AI is out of prison but still wears the uniform and badge.
      update public.characters set status = 'escaped', location_kind = 'street', activity = 'on the run (fictional event)'
       where id = new.character_id and status <> 'deceased';
    elsif new.status = 'incarcerated' and old.status = 'escaped' then
      update public.characters set status = 'imprisoned', location_kind = 'prison', activity = 'returned to prison'
       where id = new.character_id and status <> 'deceased';
    end if;
  end if;
  return new;
end $$;

create trigger prison_outfit after insert or update of status on public.prison_records
  for each row execute function public.tg_prison_outfit();

-- ---------------------------------------------------------------------
-- DEATH SENTENCE (non-graphic, fictional game-state change):
-- the AI leaves the active city; chat history and profile are preserved.
-- ---------------------------------------------------------------------
create or replace function public.carry_out_death_sentence(p_sentence uuid, p_tick bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  s record;
begin
  select * into s from public.sentences where id = p_sentence for update;
  if s is null or s.kind <> 'death' or s.status <> 'active' then
    raise exception 'INVALID_DEATH_SENTENCE' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.appeals where sentence_id = p_sentence and status = 'pending') then
    raise exception 'APPEAL_PENDING' using errcode = 'P0001';
  end if;
  update public.sentences set status = 'carried_out', end_tick = p_tick where id = p_sentence;
  update public.prison_records set status = 'closed', released_tick = p_tick
   where character_id = s.character_id and status in ('incarcerated','escaped');
  update public.characters
     set status = 'deceased', location_kind = 'archived', x = null, y = null, target_x = null, target_y = null,
         activity = 'archived — no longer active in the city', ai_enabled = false
   where id = s.character_id;
  update public.employment set status = 'ended', ended_at = now() where character_id = s.character_id and status = 'active';
  update public.org_memberships set status = 'left', left_at = now()
   where character_id = s.character_id and status in ('invited','active');
  update public.conversation_members set left_at = now() where character_id = s.character_id and left_at is null;
  update public.police_assignments set status = 'ended', ended_at = now()
   where status = 'active' and (officer_id = s.character_id or guarded_character_id = s.character_id);
end $$;

-- ---------------------------------------------------------------------
-- FICTIONAL COINS: atomic balance changes with a transaction record.
-- Balances can never go negative (CHECK constraints).
-- ---------------------------------------------------------------------
create or replace function public.apply_coins(
  p_universe uuid, p_character uuid, p_user uuid, p_amount integer,
  p_kind text, p_reason text, p_ref uuid default null
) returns integer language plpgsql security definer set search_path = public as $$
declare
  new_balance integer;
begin
  if (p_character is null) = (p_user is null) then
    raise exception 'ONE_WALLET_REQUIRED' using errcode = 'P0001';
  end if;
  if p_character is not null then
    update public.characters set coins = coins + p_amount
     where id = p_character and universe_id = p_universe returning coins into new_balance;
  else
    if not exists (select 1 from public.universes where id = p_universe and owner_id = p_user) then
      raise exception 'NOT_YOUR_UNIVERSE' using errcode = 'P0001';
    end if;
    update public.profiles set coins = coins + p_amount where id = p_user returning coins into new_balance;
  end if;
  if new_balance is null then
    raise exception 'WALLET_NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.coin_transactions (universe_id, character_id, user_id, amount, balance_after, kind, reason, ref_id)
  values (p_universe, p_character, p_user, p_amount, new_balance, p_kind, p_reason, p_ref);
  return new_balance;
end $$;

-- Purchase a catalog item into a wallet's inventory, atomically.
create or replace function public.purchase_item(
  p_universe uuid, p_character uuid, p_user uuid, p_item text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  item record;
  owned uuid;
begin
  select * into item from public.decoration_catalog where id = p_item;
  if item is null then raise exception 'ITEM_NOT_FOUND' using errcode = 'P0001'; end if;
  begin
    perform public.apply_coins(p_universe, p_character, p_user, -item.price, 'purchase', 'Bought ' || item.name, null);
  exception when check_violation then
    raise exception 'INSUFFICIENT_COINS' using errcode = 'P0001';
  end;
  insert into public.owned_items (universe_id, item_id, owner_character_id, owner_user_id)
  values (p_universe, p_item, p_character, p_user) returning id into owned;
  return owned;
end $$;

-- ---------------------------------------------------------------------
-- SIMULATION helpers
-- ---------------------------------------------------------------------
-- Atomically claim the next tick (prevents two tabs / cron overlapping).
create or replace function public.claim_tick(p_universe uuid, p_min_seconds integer)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  t bigint;
begin
  update public.universes
     set tick_count = tick_count + 1, last_tick_at = now()
   where id = p_universe and last_tick_at <= now() - make_interval(secs => p_min_seconds)
   returning tick_count into t;
  return t;  -- null when another tick ran too recently
end $$;

-- Bulk position/activity update: [{id,x,y,tx,ty,activity,location_kind,visiting_house_id}]
create or replace function public.bulk_move(p_universe uuid, p_moves jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  update public.characters c set
    x = (m->>'x')::real, y = (m->>'y')::real,
    target_x = (m->>'tx')::real, target_y = (m->>'ty')::real,
    activity = coalesce(m->>'activity', c.activity),
    location_kind = coalesce(m->>'location_kind', c.location_kind),
    visiting_house_id = nullif(m->>'visiting_house_id','')::uuid,
    mood = coalesce(m->>'mood', c.mood)
  from jsonb_array_elements(p_moves) m
  where c.id = (m->>'id')::uuid and c.universe_id = p_universe
    and c.status in ('active','escaped');
  get diagnostics n = row_count;
  return n;
end $$;

-- Age everyone by one tick and promote life stages. Returns promoted ids.
create or replace function public.advance_ages(p_universe uuid, p_child_at integer, p_adult_at integer)
returns table (id uuid, new_stage text) language plpgsql security definer set search_path = public as $$
begin
  update public.characters set age_ticks = age_ticks + 1
   where universe_id = p_universe and status <> 'deceased';
  update public.animals set age_ticks = age_ticks + 1,
         life_stage = case when life_stage = 'baby' and age_ticks + 1 >= p_child_at then 'adult' else life_stage end
   where universe_id = p_universe;
  return query
    update public.characters c set life_stage = case
        when c.life_stage = 'baby' and c.age_ticks >= p_child_at then 'child'
        when c.life_stage = 'child' and c.age_ticks >= p_adult_at then 'adult'
        else c.life_stage end
     where c.universe_id = p_universe and c.status <> 'deceased'
       and ((c.life_stage = 'baby' and c.age_ticks >= p_child_at) or (c.life_stage = 'child' and c.age_ticks >= p_adult_at))
    returning c.id, c.life_stage;
end $$;

-- Track AI API usage against the per-universe daily limit, atomically.
create or replace function public.consume_ai_call(p_universe uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  ok boolean;
begin
  update public.ai_settings set
    ai_calls_today = case when ai_calls_date = current_date then ai_calls_today + 1 else 1 end,
    ai_calls_date = current_date
  where universe_id = p_universe
    and (ai_calls_date <> current_date or ai_calls_today < daily_ai_call_limit)
  returning true into ok;
  return coalesce(ok, false);
end $$;

-- Keep conversation counters fresh.
create or replace function public.tg_message_counter() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.conversations set message_count = message_count + 1, last_message_at = new.created_at
   where id = new.conversation_id;
  return new;
end $$;

create trigger message_counter after insert on public.messages
  for each row execute function public.tg_message_counter();

-- Lookup a user by exact display name for friend requests (returns only id + name).
create or replace function public.find_user_by_name(p_name text)
returns table (id uuid, display_name text) language sql stable security definer set search_path = public as $$
  select p.id, p.display_name from public.profiles p
   where lower(p.display_name) = lower(p_name) and p.id <> auth.uid() limit 5
$$;

-- Display names of my friends and of users with a pending friend request to or from me.
create or replace function public.friend_names(p_ids uuid[])
returns table (id uuid, display_name text) language sql stable security definer set search_path = public as $$
  select p.id, p.display_name from public.profiles p
   where p.id = any(p_ids)
     and (p.id = auth.uid() or exists (
       select 1 from public.friendships f
        where f.status in ('accepted','pending')
          and ((f.requester_id = auth.uid() and f.addressee_id = p.id) or (f.addressee_id = auth.uid() and f.requester_id = p.id))))
$$;
