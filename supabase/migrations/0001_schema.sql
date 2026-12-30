-- =====================================================================
-- AI Universe — core schema
-- Every per-universe table carries universe_id. Each user owns exactly
-- one universe (they are its landlord). Reads are governed by RLS;
-- game-state writes happen server-side (service role) or through the
-- SECURITY DEFINER functions below, and the most important game rules
-- are enforced by constraints and triggers so no client can break them.
-- =====================================================================


-- ---------------------------------------------------------------------
-- Users & universes
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Landlord',
  coins integer not null default 1000 check (coins >= 0),
  job_title text,
  created_at timestamptz not null default now()
);

create table public.universes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null default 'AI Universe',
  tick_count bigint not null default 0,
  last_tick_at timestamptz not null default to_timestamp(0),
  bootstrapped boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.ai_settings (
  universe_id uuid primary key references public.universes(id) on delete cascade,
  autonomous_enabled boolean not null default true,
  paused boolean not null default false,
  conversation_frequency integer not null default 5 check (conversation_frequency between 0 and 10),
  max_conversation_length integer not null default 12 check (max_conversation_length between 2 and 200),
  quiet_hours_enabled boolean not null default false,
  quiet_hours_start smallint not null default 22 check (quiet_hours_start between 0 and 23),
  quiet_hours_end smallint not null default 7 check (quiet_hours_end between 0 and 23),
  timezone text not null default 'UTC',
  daily_ai_call_limit integer not null default 100 check (daily_ai_call_limit between 0 and 10000),
  ai_calls_today integer not null default 0 check (ai_calls_today >= 0),
  ai_calls_date date not null default current_date,
  autonomous_ai_share smallint not null default 20 check (autonomous_ai_share between 0 and 100),
  tts_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Global lookup tables (read-only for everyone signed in)
-- ---------------------------------------------------------------------
create table public.personality_categories (
  id text primary key,
  name text not null,
  description text not null,
  color text not null
);

create table public.decoration_catalog (
  id text primary key,
  name text not null,
  kind text not null check (kind in ('furniture','house_decor','backyard_decor','avatar_decor')),
  price integer not null check (price >= 0),
  icon text not null,
  width smallint not null default 1,
  height smallint not null default 1
);

-- ---------------------------------------------------------------------
-- Neighbourhoods
-- ---------------------------------------------------------------------
create table public.neighbourhoods (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  name text not null,
  kind text not null,                  -- template key, or 'original' for builder-invented types
  description text not null,
  architecture text not null,
  climate text not null,
  wildlife text[] not null default '{}',
  public_spaces jsonb not null default '[]',
  roads jsonb not null default '[]',
  palette jsonb not null default '{}',
  population integer not null default 0,
  max_population integer not null default 10000 check (max_population between 1 and 10000),
  status text not null default 'normal' check (status in ('normal','occupied','damaged','restoring')),
  damage smallint not null default 0 check (damage between 0 and 100),
  controlled_by_org uuid,
  invented_by uuid,                    -- builder AI who designed it (nullable for starters)
  map_seed integer not null default 1,
  created_at timestamptz not null default now(),
  constraint population_within_cap check (population >= 0 and population <= max_population)
);
create index on public.neighbourhoods (universe_id);

-- ---------------------------------------------------------------------
-- AI characters
-- ---------------------------------------------------------------------
create table public.characters (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  name text not null,
  is_founder boolean not null default false,
  pronouns text not null default 'they/them',
  life_stage text not null default 'adult' check (life_stage in ('baby','child','adult')),
  age_ticks integer not null default 200,
  generation integer not null default 1,
  category_id text not null references public.personality_categories(id),
  personality jsonb not null,          -- { traits:[], openness.. } generated
  description text not null,
  behaviour text not null,
  interests text[] not null default '{}',
  hobbies text[] not null default '{}',
  speaking_style text not null,
  preferences jsonb not null default '{}',
  voice jsonb not null,                -- { pitch, rate, lang, gender, label, provider_voice }
  appearance jsonb not null,           -- face/body: never changed by prison
  outfit jsonb not null,               -- current outfit layer
  saved_outfit jsonb,                  -- previous outfit while imprisoned
  prisoner_badge text,
  is_villainous boolean not null default false,
  faction text not null default 'good' check (faction in ('good','villainous')),
  legal_status text not null default 'clear'
    check (legal_status in ('clear','reported','under_investigation','on_trial','convicted','acquitted')),
  status text not null default 'active' check (status in ('active','imprisoned','escaped','deceased')),
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  house_id uuid,
  x real,
  y real,
  target_x real,
  target_y real,
  activity text not null default 'relaxing at home',
  location_kind text not null default 'home'
    check (location_kind in ('home','street','visiting','backyard','work','park','prison','court','event','archived')),
  visiting_house_id uuid,
  mood text not null default 'content',
  ai_enabled boolean not null default true,
  coins integer not null default 50 check (coins >= 0),
  loyalty smallint not null default 50 check (loyalty between 0 and 100),
  born_tick bigint not null default 0,
  created_at timestamptz not null default now(),
  constraint villain_faction check (not is_villainous or faction = 'villainous')
);
create index on public.characters (universe_id);
create index on public.characters (universe_id, neighbourhood_id) where status <> 'deceased';
create unique index characters_unique_name on public.characters (universe_id, lower(name));

create table public.relationships (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  a_id uuid not null references public.characters(id) on delete cascade,
  b_id uuid not null references public.characters(id) on delete cascade,
  kind text not null check (kind in ('friend','best_friend','rival','partner','sibling','colleague','teammate','former_teammate','neighbour','acquaintance')),
  strength smallint not null default 10 check (strength between -100 and 100),
  updated_at timestamptz not null default now(),
  constraint ordered_pair check (a_id < b_id),
  unique (a_id, b_id)
);
create index on public.relationships (universe_id);
create index on public.relationships (b_id);

create table public.families (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  name text not null,
  founded_tick bigint not null default 0
);
create index on public.families (universe_id);

create table public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  universe_id uuid not null references public.universes(id) on delete cascade,
  role text not null check (role in ('parent','child')),
  primary key (family_id, character_id)
);
create index on public.family_members (character_id);

create table public.births (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  child_id uuid not null unique references public.characters(id) on delete cascade,
  parent1_id uuid not null references public.characters(id),
  parent2_id uuid references public.characters(id),
  family_id uuid references public.families(id),
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  generation integer not null,
  tick bigint not null,
  created_at timestamptz not null default now()
);
create index on public.births (universe_id);

-- ---------------------------------------------------------------------
-- Houses, backyards, decorations
-- ---------------------------------------------------------------------
create table public.houses (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  owner_character_id uuid references public.characters(id) on delete set null,
  owner_user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  style text not null,
  size text not null default 'house' check (size in ('cottage','house','villa','mansion')),
  lot_x real not null,
  lot_y real not null,
  rooms jsonb not null,                -- [{ name, width, height, floor, wall }]
  exterior jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.houses (universe_id);
create index on public.houses (owner_character_id);
alter table public.characters
  add constraint characters_house_fk foreign key (house_id) references public.houses(id) on delete set null;

create table public.backyards (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  house_id uuid not null unique references public.houses(id) on delete cascade,
  theme text not null,
  width smallint not null default 12,
  height smallint not null default 8,
  features jsonb not null default '[]'
);

create table public.owned_items (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  item_id text not null references public.decoration_catalog(id),
  owner_character_id uuid references public.characters(id) on delete cascade,
  owner_user_id uuid references auth.users(id) on delete cascade,
  equipped boolean not null default false,  -- for avatar decorations
  acquired_at timestamptz not null default now(),
  constraint one_owner check ((owner_character_id is null) <> (owner_user_id is null))
);
create index on public.owned_items (universe_id);

create table public.placed_items (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  house_id uuid not null references public.houses(id) on delete cascade,
  area text not null check (area in ('room','backyard')),
  room_index smallint not null default 0,
  item_id text not null references public.decoration_catalog(id),
  x smallint not null check (x >= 0),
  y smallint not null check (y >= 0),
  rotation smallint not null default 0 check (rotation in (0,90,180,270)),
  tint text,
  created_at timestamptz not null default now()
);
create index on public.placed_items (house_id);

-- ---------------------------------------------------------------------
-- Animals & pets
-- ---------------------------------------------------------------------
create table public.habitats (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('wild','park','shelter')),
  capacity integer not null default 40
);
create index on public.habitats (universe_id);

create table public.animals (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  species text not null,
  emoji text not null,
  name text,
  personality text not null,
  is_pet boolean not null default false,
  adoptable boolean not null default false,
  owner_character_id uuid references public.characters(id) on delete set null,
  owner_user_id uuid references auth.users(id) on delete set null,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  habitat_id uuid references public.habitats(id) on delete set null,
  home_house_id uuid references public.houses(id) on delete set null,
  life_stage text not null default 'adult' check (life_stage in ('baby','adult')),
  age_ticks integer not null default 100,
  parent_id uuid references public.animals(id) on delete set null,
  x real, y real,
  activity text not null default 'resting',
  created_at timestamptz not null default now()
);
create index on public.animals (universe_id);

-- ---------------------------------------------------------------------
-- Jobs, employment, government
-- ---------------------------------------------------------------------
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  kind text not null check (kind in ('builder','teacher','doctor','chef','shopkeeper','police_officer','scientist','gardener','mayor','city_planner','treasurer','housing_manager')),
  title text not null,
  description text not null,
  salary integer not null check (salary >= 0),
  max_positions integer not null check (max_positions > 0),
  is_government boolean not null default false,
  unique (universe_id, kind)
);

create table public.employment (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  character_id uuid references public.characters(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  assigned_by text not null default 'simulation' check (assigned_by in ('simulation','landlord','court','self')),
  status text not null default 'active' check (status in ('active','ended')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint one_employee check ((character_id is null) <> (user_id is null))
);
create index on public.employment (universe_id);
create unique index one_active_job_per_character on public.employment (character_id) where status = 'active' and character_id is not null;
create unique index one_active_job_per_user on public.employment (user_id) where status = 'active' and user_id is not null;

create table public.city_projects (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('road','park','house','public_space','housing','repair','new_neighbourhood')),
  details jsonb not null default '{}',
  progress smallint not null default 0 check (progress between 0 and 100),
  status text not null default 'planned' check (status in ('planned','in_progress','completed','cancelled')),
  proposed_by_user boolean not null default false,
  lead_character_id uuid references public.characters(id) on delete set null,
  budget integer not null default 0,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on public.city_projects (universe_id, status);

create table public.government_decisions (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  title text not null,
  description text not null,
  kind text not null check (kind in ('policy','budget','law','response','appointment')),
  status text not null default 'proposed' check (status in ('proposed','approved','rejected')),
  votes_for integer not null default 0,
  votes_against integer not null default 0,
  proposed_by text not null default 'landlord',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index on public.government_decisions (universe_id);

-- ---------------------------------------------------------------------
-- Events & fictional coins
-- ---------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('trivia','building','party','drama','creative','social')),
  description text not null,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  created_by_user boolean not null default true,
  status text not null default 'scheduled' check (status in ('scheduled','running','completed','cancelled')),
  prize_pool integer not null default 0 check (prize_pool between 0 and 100000),
  start_tick bigint not null,
  end_tick bigint not null,
  max_participants integer not null default 12 check (max_participants between 2 and 100),
  results jsonb not null default '[]',
  created_at timestamptz not null default now(),
  constraint event_window check (end_tick > start_tick)
);
create index on public.events (universe_id, status);

create table public.event_participants (
  event_id uuid not null references public.events(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  universe_id uuid not null references public.universes(id) on delete cascade,
  score integer not null default 0,
  placement integer,
  coins_won integer not null default 0,
  primary key (event_id, character_id)
);

create table public.coin_transactions (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  character_id uuid references public.characters(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  amount integer not null,
  balance_after integer not null check (balance_after >= 0),
  kind text not null check (kind in ('event_prize','purchase','salary','grant','fine','project_funding','starting_balance')),
  reason text not null,
  ref_id uuid,
  created_at timestamptz not null default now(),
  constraint one_wallet check ((character_id is null) <> (user_id is null))
);
create index on public.coin_transactions (universe_id, created_at desc);

-- ---------------------------------------------------------------------
-- Chatting
-- ---------------------------------------------------------------------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('direct','group','ai_to_ai','friends')),
  created_by_user uuid references auth.users(id) on delete set null,
  started_by_character uuid references public.characters(id) on delete set null,
  topic text,
  status text not null default 'open' check (status in ('open','ended')),
  archived boolean not null default false,
  message_count integer not null default 0,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on public.conversations (universe_id, last_message_at desc);

create table public.conversation_members (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  universe_id uuid not null references public.universes(id) on delete cascade,
  character_id uuid references public.characters(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  invited_by text,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  constraint one_member check ((character_id is null) <> (user_id is null))
);
create unique index conv_member_char on public.conversation_members (conversation_id, character_id) where character_id is not null;
create unique index conv_member_user on public.conversation_members (conversation_id, user_id) where user_id is not null;
create index on public.conversation_members (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  universe_id uuid not null references public.universes(id) on delete cascade,
  character_id uuid references public.characters(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  content text not null check (char_length(content) between 1 and 4000),
  source text not null check (source in ('template','ai','user','system')),
  created_at timestamptz not null default now()
);
create index on public.messages (conversation_id, created_at);

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  constraint not_self check (requester_id <> addressee_id),
  unique (requester_id, addressee_id)
);

-- ---------------------------------------------------------------------
-- Villainous organisations
-- ---------------------------------------------------------------------
create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  name text not null,
  motto text not null,
  emblem text not null default '🜲',
  leader_id uuid references public.characters(id) on delete set null,
  status text not null default 'active' check (status in ('active','disbanded')),
  influence smallint not null default 10 check (influence between 0 and 100),
  founded_tick bigint not null default 0,
  created_at timestamptz not null default now()
);
create index on public.organisations (universe_id);
alter table public.neighbourhoods
  add constraint neighbourhoods_org_fk foreign key (controlled_by_org) references public.organisations(id) on delete set null;

create table public.org_memberships (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  role text not null default 'member' check (role in ('leader','lieutenant','member')),
  status text not null default 'invited' check (status in ('invited','active','rejected','left','rebelled','expelled')),
  invited_by uuid references public.characters(id) on delete set null,
  offer text,                          -- e.g. 'recruitment' or 'hire: 30 coins/day'
  decided_tick bigint,
  joined_at timestamptz,
  left_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.org_memberships (org_id);
create unique index one_open_membership on public.org_memberships (org_id, character_id) where status in ('invited','active');

create table public.secret_bases (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('underground_hq','mountain_fortress','abandoned_mansion','secret_lab','underwater_hideout','original')),
  description text not null,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  security smallint not null default 50 check (security between 0 and 100),
  discovered boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.secret_bases (universe_id);

create table public.takeovers (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  neighbourhood_id uuid not null references public.neighbourhoods(id) on delete cascade,
  status text not null default 'occupied' check (status in ('occupied','police_response','negotiating','restoring','restored','repelled')),
  damage smallint not null default 0 check (damage between 0 and 100),
  government_response text,
  police_deployed integer not null default 0,
  log jsonb not null default '[]',
  started_tick bigint not null,
  resolved_tick bigint,
  created_at timestamptz not null default now()
);
create index on public.takeovers (universe_id);
create unique index one_active_takeover_per_hood on public.takeovers (neighbourhood_id) where status not in ('restored','repelled');

-- ---------------------------------------------------------------------
-- Justice: reports → investigations → court cases → verdicts → sentences
-- ---------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  reporter_character_id uuid references public.characters(id) on delete set null,
  reporter_user boolean not null default false,
  accused_id uuid not null references public.characters(id) on delete cascade,
  description text not null,
  status text not null default 'filed' check (status in ('filed','investigating','dismissed','referred_to_court')),
  created_tick bigint not null default 0,
  created_at timestamptz not null default now()
);
create index on public.reports (universe_id);

create table public.investigations (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  report_id uuid not null unique references public.reports(id) on delete cascade,
  accused_id uuid not null references public.characters(id) on delete cascade,
  lead_officer_id uuid references public.characters(id) on delete set null,
  status text not null default 'open' check (status in ('open','closed_no_case','referred')),
  evidence_strength smallint not null default 0 check (evidence_strength between 0 and 100),
  findings text,
  opened_tick bigint not null default 0,
  closed_tick bigint
);
create index on public.investigations (universe_id, status);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  description text not null,
  strength smallint not null check (strength between 0 and 100),
  collected_by uuid references public.characters(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.court_cases (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  investigation_id uuid references public.investigations(id) on delete set null,
  accused_id uuid not null references public.characters(id) on delete cascade,
  charge text not null,
  judge_name text not null default 'Judge Solenne Arbor',
  status text not null default 'scheduled' check (status in ('scheduled','hearing','deliberation','decided','closed')),
  hearing_tick bigint not null,
  prosecution text,
  defence text,
  is_historical boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.court_cases (universe_id, status);

create table public.witnesses (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  case_id uuid not null references public.court_cases(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  side text not null check (side in ('prosecution','defence')),
  testimony text not null,
  unique (case_id, character_id)
);

create table public.verdicts (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  case_id uuid not null references public.court_cases(id) on delete cascade,
  accused_id uuid not null references public.characters(id) on delete cascade,
  outcome text not null check (outcome in ('guilty','not_guilty')),
  reasoning text not null,
  overturned boolean not null default false,
  decided_tick bigint not null default 0,
  created_at timestamptz not null default now()
);
create index on public.verdicts (accused_id);

create table public.sentences (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  case_id uuid not null references public.court_cases(id) on delete cascade,
  verdict_id uuid not null references public.verdicts(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  kind text not null check (kind in ('prison','work','death','fine','community_service')),
  duration_ticks integer not null default 0 check (duration_ticks >= 0),
  start_tick bigint not null,
  end_tick bigint,
  status text not null default 'active' check (status in ('active','completed','overturned','carried_out','commuted')),
  details jsonb not null default '{}',
  appealable boolean generated always as (kind <> 'work') stored,
  created_at timestamptz not null default now()
);
create index on public.sentences (universe_id, status);

create table public.appeals (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  sentence_id uuid not null references public.sentences(id) on delete cascade,
  grounds text not null,
  status text not null default 'pending' check (status in ('pending','granted','denied')),
  filed_tick bigint not null default 0,
  decided_tick bigint,
  created_at timestamptz not null default now()
);
create unique index one_pending_appeal on public.appeals (sentence_id) where status = 'pending';

create table public.prison_records (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  sentence_id uuid references public.sentences(id) on delete set null,
  prisoner_number text not null,
  cell text not null,
  status text not null default 'incarcerated' check (status in ('incarcerated','released','escaped','closed')),
  release_conditions text not null default 'Serve the full term with good conduct.',
  conduct smallint not null default 60 check (conduct between 0 and 100),
  admitted_tick bigint not null,
  release_tick bigint,
  released_tick bigint,
  history jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index on public.prison_records (universe_id, status);
create unique index one_open_prison_record on public.prison_records (character_id) where status in ('incarcerated','escaped');

create table public.prison_complaints (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  prison_record_id uuid not null references public.prison_records(id) on delete cascade,
  content text not null,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  response text,
  created_at timestamptz not null default now()
);

create table public.work_sentences (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  sentence_id uuid not null unique references public.sentences(id) on delete cascade,
  worker_id uuid not null references public.characters(id) on delete cascade,      -- performs the work
  beneficiary_id uuid not null references public.characters(id) on delete cascade, -- receives the work; is guarded
  duties text[] not null check (cardinality(duties) > 0),
  duration_ticks integer not null check (duration_ticks > 0),
  completed_ticks integer not null default 0 check (completed_ticks >= 0),
  completion_condition text not null,
  welfare jsonb not null default '{"rest_breaks": true, "meals": true, "safe_conditions": true, "max_hours_per_day": 6}',
  status text not null default 'active' check (status in ('active','completed')),
  created_at timestamptz not null default now(),
  constraint worker_is_not_beneficiary check (worker_id <> beneficiary_id)
);
create index on public.work_sentences (universe_id, status);

create table public.police_assignments (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  officer_id uuid not null references public.characters(id) on delete cascade,
  guarded_character_id uuid references public.characters(id) on delete cascade,
  work_sentence_id uuid references public.work_sentences(id) on delete cascade,
  takeover_id uuid references public.takeovers(id) on delete cascade,
  investigation_id uuid references public.investigations(id) on delete cascade,
  duty text not null check (duty in ('guard_work_beneficiary','takeover_response','investigation','patrol')),
  status text not null default 'active' check (status in ('active','ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint guard_duty_shape check (
    duty <> 'guard_work_beneficiary' or (work_sentence_id is not null and guarded_character_id is not null)
  )
);
create index on public.police_assignments (universe_id, status);

-- ---------------------------------------------------------------------
-- Activity history
-- ---------------------------------------------------------------------
create table public.activity_log (
  id bigint generated always as identity primary key,
  universe_id uuid not null references public.universes(id) on delete cascade,
  tick bigint not null default 0,
  kind text not null,
  summary text not null,
  character_ids uuid[] not null default '{}',
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.activity_log (universe_id, id desc);
create index activity_log_chars on public.activity_log using gin (character_ids);
