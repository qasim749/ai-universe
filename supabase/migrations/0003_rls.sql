-- =====================================================================
-- AI Universe — Row Level Security & permissions
--
-- Model:
--   * A universe is private to its owner (the landlord).
--   * Friends invited into a conversation can read that conversation,
--     its messages and its members — nothing else in the universe.
--   * Clients get READ access to game state. Every game-state write goes
--     through authenticated server actions (service role) so rules such
--     as coins, verdicts and sentences can't be forged from the browser.
--   * The few things a user edits directly (their AI settings, their
--     own profile name, friendships, sending messages in chats they
--     belong to) have narrowly-scoped write policies.
-- =====================================================================

create or replace function public.is_universe_owner(p_universe uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.universes u where u.id = p_universe and u.owner_id = auth.uid())
$$;

create or replace function public.is_conversation_member(p_conversation uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.conversation_members m
     where m.conversation_id = p_conversation and m.user_id = auth.uid() and m.left_at is null)
$$;

create or replace function public.can_read_conversation(p_conversation uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conversations c where c.id = p_conversation and public.is_universe_owner(c.universe_id))
      or public.is_conversation_member(p_conversation)
$$;

-- Characters appearing in a conversation the user was invited to.
create or replace function public.shares_conversation_with_character(p_character uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.conversation_members mc
      join public.conversation_members mu on mu.conversation_id = mc.conversation_id
     where mc.character_id = p_character and mu.user_id = auth.uid() and mu.left_at is null)
$$;

-- ---------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','universes','ai_settings','personality_categories','decoration_catalog',
    'neighbourhoods','characters','relationships','families','family_members','births',
    'houses','backyards','owned_items','placed_items','habitats','animals','jobs','employment',
    'city_projects','government_decisions','events','event_participants','coin_transactions',
    'conversations','conversation_members','messages','friendships','organisations','org_memberships',
    'secret_bases','takeovers','reports','investigations','evidence','court_cases','witnesses',
    'verdicts','sentences','appeals','prison_records','prison_complaints','work_sentences',
    'police_assignments','activity_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Owner-read policy for every per-universe game table.
do $$
declare t text;
begin
  foreach t in array array[
    'neighbourhoods','relationships','families','family_members','births','houses','backyards',
    'owned_items','placed_items','habitats','animals','jobs','employment','city_projects',
    'government_decisions','events','event_participants','coin_transactions','organisations',
    'org_memberships','secret_bases','takeovers','reports','investigations','evidence','court_cases',
    'witnesses','verdicts','sentences','appeals','prison_records','prison_complaints','work_sentences',
    'police_assignments','activity_log'
  ] loop
    execute format(
      'create policy "owner can read" on public.%I for select to authenticated using (public.is_universe_owner(universe_id))', t);
  end loop;
end $$;

-- Lookups: readable by any signed-in user.
create policy "read categories" on public.personality_categories for select to authenticated using (true);
create policy "read catalog" on public.decoration_catalog for select to authenticated using (true);

-- Profiles: only your own row (others are reached through find_user_by_name / friend_names).
create policy "read own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- Users may change their display name only; coins/job are server-managed.
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

-- Universes: owner reads.
create policy "read own universe" on public.universes for select to authenticated using (owner_id = auth.uid());

-- AI settings: owner reads and updates (only their own universe's settings).
create policy "read own settings" on public.ai_settings for select to authenticated using (public.is_universe_owner(universe_id));
create policy "update own settings" on public.ai_settings for update to authenticated
  using (public.is_universe_owner(universe_id)) with check (public.is_universe_owner(universe_id));
revoke update on public.ai_settings from authenticated;
grant update (autonomous_enabled, paused, conversation_frequency, max_conversation_length,
  quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, daily_ai_call_limit,
  autonomous_ai_share, tts_enabled, updated_at) on public.ai_settings to authenticated;

-- Characters: owner, or a friend who shares a conversation with that character.
create policy "read characters" on public.characters for select to authenticated
  using (public.is_universe_owner(universe_id) or public.shares_conversation_with_character(id));

-- Conversations / members / messages: owner or invited member.
create policy "read conversations" on public.conversations for select to authenticated
  using (public.can_read_conversation(id));
create policy "read members" on public.conversation_members for select to authenticated
  using (public.can_read_conversation(conversation_id));
create policy "read messages" on public.messages for select to authenticated
  using (public.can_read_conversation(conversation_id));
create policy "send messages" on public.messages for insert to authenticated
  with check (
    user_id = auth.uid() and character_id is null and source = 'user'
    and public.can_read_conversation(conversation_id)
    and exists (select 1 from public.conversations c where c.id = conversation_id and c.universe_id = messages.universe_id)
  );

-- Friendships: participants read; requester creates; addressee accepts; either removes.
create policy "read friendships" on public.friendships for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());
create policy "request friendship" on public.friendships for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending');
create policy "accept friendship" on public.friendships for update to authenticated
  using (addressee_id = auth.uid()) with check (addressee_id = auth.uid());
create policy "remove friendship" on public.friendships for delete to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

-- ---------------------------------------------------------------------
-- Function privileges: game mechanics are server-only.
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.is_universe_owner(uuid) to authenticated;
grant execute on function public.is_conversation_member(uuid) to authenticated;
grant execute on function public.can_read_conversation(uuid) to authenticated;
grant execute on function public.shares_conversation_with_character(uuid) to authenticated;
grant execute on function public.find_user_by_name(text) to authenticated;
grant execute on function public.friend_names(uuid[]) to authenticated;
-- Trigger functions run as the table owner; prison_uniform is used inside triggers.
grant execute on function public.prison_uniform() to authenticated;

grant execute on all functions in schema public to service_role;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
