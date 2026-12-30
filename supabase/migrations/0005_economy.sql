-- Set-based payday: pays every actively employed, non-imprisoned AI in one statement.
create or replace function public.pay_salaries(p_universe uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  with paid as (
    update public.characters c set coins = c.coins + j.salary
      from public.employment e join public.jobs j on j.id = e.job_id
     where e.character_id = c.id and e.status = 'active' and e.universe_id = p_universe
       and c.status = 'active'
    returning c.id, j.salary, c.coins, j.title
  )
  insert into public.coin_transactions (universe_id, character_id, amount, balance_after, kind, reason)
  select p_universe, id, salary, coins, 'salary', 'Salary: ' || title from paid;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.pay_salaries(uuid) from public, anon, authenticated;
grant execute on function public.pay_salaries(uuid) to service_role;

-- Bulk-link houses to owners after a batch insert: [{"house": uuid, "owner": uuid}]
create or replace function public.link_house_owners(p_universe uuid, p_pairs jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  update public.houses h set owner_character_id = (p->>'owner')::uuid
    from jsonb_array_elements(p_pairs) p
   where h.id = (p->>'house')::uuid and h.universe_id = p_universe;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.link_house_owners(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.link_house_owners(uuid, jsonb) to service_role;

-- Bulk animal movement: [{"id": uuid, "x": n, "y": n, "activity": text}]
create or replace function public.bulk_move_animals(p_universe uuid, p_moves jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  update public.animals a set x = (m->>'x')::real, y = (m->>'y')::real, activity = coalesce(m->>'activity', a.activity)
    from jsonb_array_elements(p_moves) m
   where a.id = (m->>'id')::uuid and a.universe_id = p_universe;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.bulk_move_animals(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.bulk_move_animals(uuid, jsonb) to service_role;

-- Builder AI who invented a neighbourhood (added after characters exists).
alter table public.neighbourhoods
  add constraint neighbourhoods_invented_by_fkey foreign key (invented_by) references public.characters(id) on delete set null;
