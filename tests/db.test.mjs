// Database rule tests — runs the real migrations in embedded Postgres (PGlite)
// with a minimal stand-in for Supabase's auth schema and roles.
//   node tests/db.test.mjs
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();
let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await db.exec("begin");
    await fn();
    await db.exec("rollback");
    passed++;
    console.log("  ok  -", name);
  } catch (e) {
    await db.exec("rollback").catch(() => {});
    failures.push(name);
    console.log("  FAIL-", name, "\n       ", e.message);
  }
}

async function expectError(sql, params, code) {
  try {
    await db.query(sql, params);
  } catch (e) {
    if (code && !String(e.message).includes(code)) throw new Error(`expected ${code}, got: ${e.message}`);
    return;
  }
  throw new Error(`expected error ${code ?? ""} but query succeeded`);
}

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const all = async (sql, params = []) => (await db.query(sql, params)).rows;

// ---- Supabase stand-ins --------------------------------------------------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);

const dir = new URL("../supabase/migrations/", import.meta.url);
for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  try { await db.exec(readFileSync(new URL(f, dir), "utf8")); } catch (e) { console.error("MIGRATION FAILED", f, e.message, e.position ?? ""); process.exit(1); }
  console.log("applied", f);
}

// ---- Fixtures --------------------------------------------------------------
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
await db.exec(`
  insert into auth.users (id, email) values ('${A}', 'alice@example.test'), ('${B}', 'bob@example.test');
  insert into universes (id, owner_id) values ('10000000-0000-0000-0000-00000000000a', '${A}'),
                                              ('10000000-0000-0000-0000-00000000000b', '${B}');
  insert into ai_settings (universe_id) values ('10000000-0000-0000-0000-00000000000a'), ('10000000-0000-0000-0000-00000000000b');
`);
const UA = "10000000-0000-0000-0000-00000000000a";
const UB = "10000000-0000-0000-0000-00000000000b";

async function hood(universe, max = 10000, name = "Test Hood") {
  return (await one(
    `insert into neighbourhoods (universe_id, name, kind, description, architecture, climate, max_population)
     values ($1, $2, 'test', 'd', 'a', 'c', $3) returning id`, [universe, name, max])).id;
}
let n = 0;
async function character(universe, hoodId, extra = {}) {
  n++;
  const cols = { universe_id: universe, name: extra.name ?? `AI ${n}`, category_id: extra.category_id ?? "cheerful",
    personality: "{}", description: "d", behaviour: "b", speaking_style: "s", voice: "{}",
    appearance: JSON.stringify({ skin: "#c58c5c", hair: "curly" }),
    outfit: JSON.stringify({ style: "hoodie", primary: "#2563eb" }), neighbourhood_id: hoodId, ...extra };
  delete cols.name; cols.name = extra.name ?? `AI ${n}`;
  const keys = Object.keys(cols);
  return (await one(
    `insert into characters (${keys.join(",")}) values (${keys.map((_, i) => "$" + (i + 1)).join(",")}) returning id`,
    keys.map((k) => cols[k]))).id;
}
async function job(universe, kind) {
  return (await one(
    `insert into jobs (universe_id, kind, title, description, salary, max_positions) values ($1,$2,$2,'d',10,50)
     on conflict (universe_id, kind) do update set title = excluded.title returning id`, [universe, kind])).id;
}
async function convict(universe, charId) {
  const cs = await one(`insert into court_cases (universe_id, accused_id, charge, hearing_tick) values ($1,$2,'mischief',1) returning id`, [universe, charId]);
  const v = await one(`insert into verdicts (universe_id, case_id, accused_id, outcome, reasoning) values ($1,$2,$3,'guilty','evidence') returning id`, [universe, cs.id, charId]);
  return { caseId: cs.id, verdictId: v.id };
}
async function asUser(uid) {
  await db.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true);`);
}

console.log("\nrunning tests");

await test("profile is created for a new auth user", async () => {
  const p = await one(`select display_name from profiles where id = $1`, [A]);
  assert.equal(p.display_name, "alice");
});

await test("population counter tracks inserts, moves and deaths", async () => {
  const h1 = await hood(UA, 10000, "H1"), h2 = await hood(UA, 10000, "H2");
  const c1 = await character(UA, h1); await character(UA, h1);
  assert.equal((await one(`select population from neighbourhoods where id=$1`, [h1])).population, 2);
  await db.query(`update characters set neighbourhood_id=$1 where id=$2`, [h2, c1]);
  assert.equal((await one(`select population from neighbourhoods where id=$1`, [h1])).population, 1);
  assert.equal((await one(`select population from neighbourhoods where id=$1`, [h2])).population, 1);
  await db.query(`update characters set status='deceased' where id=$1`, [c1]);
  assert.equal((await one(`select population from neighbourhoods where id=$1`, [h2])).population, 0);
});

await test("a full neighbourhood rejects births and move-ins; moving out frees space", async () => {
  const small = await hood(UA, 2, "Small"), other = await hood(UA, 10000, "Other");
  const c1 = await character(UA, small); await character(UA, small);
  await db.exec("savepoint s1");
  await expectError(`insert into characters (universe_id,name,category_id,personality,description,behaviour,speaking_style,voice,appearance,outfit,neighbourhood_id)
    values ($1,'Overflow','cheerful','{}','d','b','s','{}','{}','{}',$2)`, [UA, small], "NEIGHBOURHOOD_FULL");
  await db.exec("rollback to savepoint s1");
  const c3 = await character(UA, other);
  await db.exec("savepoint s2");
  await expectError(`update characters set neighbourhood_id=$1 where id=$2`, [small, c3], "NEIGHBOURHOOD_FULL");
  await db.exec("rollback to savepoint s2");
  await db.query(`update characters set neighbourhood_id=$1 where id=$2`, [other, c1]);
  await db.query(`update characters set neighbourhood_id=$1 where id=$2`, [small, c3]);
  assert.equal((await one(`select population from neighbourhoods where id=$1`, [small])).population, 2);
});

await test("max population can never be set above 10,000", async () => {
  await expectError(`insert into neighbourhoods (universe_id,name,kind,description,architecture,climate,max_population)
    values ($1,'Huge','t','d','a','c',10001)`, [UA], "check");
});

await test("find_neighbourhood_with_room prefers the requested one and skips full ones", async () => {
  const full = await hood(UA, 1, "Full"), open = await hood(UA, 50, "Open");
  await character(UA, full);
  assert.equal((await one(`select find_neighbourhood_with_room($1,$2) id`, [UA, full])).id, open);
  assert.equal((await one(`select find_neighbourhood_with_room($1,$2) id`, [UA, open])).id, open);
});

await test("villainous AIs are not automatically guilty", async () => {
  const h = await hood(UA);
  const v = await character(UA, h, { name: "Zoey", is_villainous: true, faction: "villainous", category_id: "villainous" });
  assert.equal((await one(`select legal_status from characters where id=$1`, [v])).legal_status, "clear");
});

await test("legal guilt requires a guilty verdict", async () => {
  const h = await hood(UA);
  const c = await character(UA, h);
  await db.exec("savepoint s");
  await expectError(`update characters set legal_status='convicted' where id=$1`, [c], "GUILT_REQUIRES_CONVICTION");
  await db.exec("rollback to savepoint s");
  await convict(UA, c);
  assert.equal((await one(`select legal_status from characters where id=$1`, [c])).legal_status, "convicted");
});

await test("overturning a verdict on appeal clears the conviction", async () => {
  const h = await hood(UA); const c = await character(UA, h);
  const { verdictId } = await convict(UA, c);
  await db.query(`update verdicts set overturned=true where id=$1`, [verdictId]);
  assert.equal((await one(`select legal_status from characters where id=$1`, [c])).legal_status, "acquitted");
});

await test("work sentences cannot be appealed; prison sentences can", async () => {
  const h = await hood(UA); const c = await character(UA, h);
  const { caseId, verdictId } = await convict(UA, c);
  const work = await one(`insert into sentences (universe_id,case_id,verdict_id,character_id,kind,duration_ticks,start_tick) values ($1,$2,$3,$4,'work',10,1) returning id, appealable`, [UA, caseId, verdictId, c]);
  assert.equal(work.appealable, false);
  await db.exec("savepoint s");
  await expectError(`insert into appeals (universe_id,sentence_id,grounds) values ($1,$2,'unfair')`, [UA, work.id], "WORK_SENTENCE_NOT_APPEALABLE");
  await db.exec("rollback to savepoint s");
  const prison = await one(`insert into sentences (universe_id,case_id,verdict_id,character_id,kind,duration_ticks,start_tick) values ($1,$2,$3,$4,'prison',10,1) returning id`, [UA, caseId, verdictId, c]);
  await db.query(`insert into appeals (universe_id,sentence_id,grounds) values ($1,$2,'new evidence')`, [UA, prison.id]);
});

await test("police guard the work beneficiary — never the worker", async () => {
  const h = await hood(UA);
  const worker = await character(UA, h, { name: "Crumble" });
  const beneficiary = await character(UA, h, { name: "Petal" });
  const officer = await character(UA, h, { name: "Officer Brask" });
  const civilian = await character(UA, h, { name: "Civilian" });
  const police = await job(UA, "police_officer");
  await db.query(`insert into employment (universe_id, job_id, character_id) values ($1,$2,$3)`, [UA, police, officer]);
  const { caseId, verdictId } = await convict(UA, worker);
  const s = await one(`insert into sentences (universe_id,case_id,verdict_id,character_id,kind,duration_ticks,start_tick) values ($1,$2,$3,$4,'work',10,1) returning id`, [UA, caseId, verdictId, worker]);
  const ws = await one(`insert into work_sentences (universe_id,sentence_id,worker_id,beneficiary_id,duties,duration_ticks,completion_condition)
     values ($1,$2,$3,$4,'{gardening}',10,'10 shifts') returning id`, [UA, s.id, worker, beneficiary]);
  const sql = `insert into police_assignments (universe_id, officer_id, guarded_character_id, work_sentence_id, duty) values ($1,$2,$3,$4,'guard_work_beneficiary')`;
  await db.exec("savepoint a");
  await expectError(sql, [UA, officer, worker, ws.id], "POLICE_MUST_GUARD_BENEFICIARY");
  await db.exec("rollback to savepoint a");
  await expectError(sql, [UA, civilian, beneficiary, ws.id], "OFFICER_NOT_POLICE");
  await db.exec("rollback to savepoint a");
  await db.query(sql, [UA, officer, beneficiary, ws.id]);
  // and it cannot be flipped afterwards
  await db.exec("savepoint b");
  await expectError(`update police_assignments set guarded_character_id=$1 where work_sentence_id=$2`, [worker, ws.id], "POLICE_MUST_GUARD_BENEFICIARY");
  await db.exec("rollback to savepoint b");
});

await test("a worker cannot be sentenced to work for themselves", async () => {
  const h = await hood(UA); const c = await character(UA, h);
  const { caseId, verdictId } = await convict(UA, c);
  const s = await one(`insert into sentences (universe_id,case_id,verdict_id,character_id,kind,duration_ticks,start_tick) values ($1,$2,$3,$4,'work',10,1) returning id`, [UA, caseId, verdictId, c]);
  await expectError(`insert into work_sentences (universe_id,sentence_id,worker_id,beneficiary_id,duties,duration_ticks,completion_condition) values ($1,$2,$3,$3,'{cooking}',5,'x')`, [UA, s.id, c], "worker_is_not_beneficiary");
});

await test("prison swaps outfit + badge, keeps face; release restores", async () => {
  const h = await hood(UA); const c = await character(UA, h, { name: "Jab" });
  const before = await one(`select appearance, outfit from characters where id=$1`, [c]);
  const pr = await one(`insert into prison_records (universe_id, character_id, prisoner_number, cell, admitted_tick) values ($1,$2,'P-0007','B-2',1) returning id`, [UA, c]);
  let now = await one(`select appearance, outfit, saved_outfit, prisoner_badge, status, name from characters where id=$1`, [c]);
  assert.equal(now.outfit.label, "prison");
  assert.equal(now.prisoner_badge, "P-0007");
  assert.equal(now.status, "imprisoned");
  assert.equal(now.name, "Jab");
  assert.deepEqual(now.appearance, before.appearance);
  assert.deepEqual(now.saved_outfit, before.outfit);
  await db.query(`update prison_records set status='released' where id=$1`, [pr.id]);
  now = await one(`select outfit, saved_outfit, prisoner_badge, status from characters where id=$1`, [c]);
  assert.deepEqual(now.outfit, before.outfit);
  assert.equal(now.saved_outfit, null);
  assert.equal(now.prisoner_badge, null);
  assert.equal(now.status, "active");
});

await test("escaped prisoners keep the uniform and are recaptured into prison", async () => {
  const h = await hood(UA); const c = await character(UA, h);
  const pr = await one(`insert into prison_records (universe_id, character_id, prisoner_number, cell, admitted_tick) values ($1,$2,'P-9','C-1',1) returning id`, [UA, c]);
  await db.query(`update prison_records set status='escaped' where id=$1`, [pr.id]);
  let ch = await one(`select status, outfit from characters where id=$1`, [c]);
  assert.equal(ch.status, "escaped"); assert.equal(ch.outfit.label, "prison");
  await db.query(`update prison_records set status='incarcerated' where id=$1`, [pr.id]);
  ch = await one(`select status from characters where id=$1`, [c]);
  assert.equal(ch.status, "imprisoned");
});

await test("death sentence archives the AI, frees population, keeps chat history", async () => {
  const h = await hood(UA); const c = await character(UA, h);
  const conv = await one(`insert into conversations (universe_id,title,kind) values ($1,'t','ai_to_ai') returning id`, [UA]);
  await db.query(`insert into messages (universe_id, conversation_id, character_id, content, source) values ($1,$2,$3,'hello','template')`, [UA, conv.id, c]);
  const { caseId, verdictId } = await convict(UA, c);
  const s = await one(`insert into sentences (universe_id,case_id,verdict_id,character_id,kind,start_tick) values ($1,$2,$3,$4,'death',1) returning id`, [UA, caseId, verdictId, c]);
  const popBefore = (await one(`select population from neighbourhoods where id=$1`, [h])).population;
  await db.query(`select carry_out_death_sentence($1, 5)`, [s.id]);
  const ch = await one(`select status, x, location_kind, name from characters where id=$1`, [c]);
  assert.equal(ch.status, "deceased"); assert.equal(ch.x, null); assert.equal(ch.location_kind, "archived");
  assert.equal((await one(`select population from neighbourhoods where id=$1`, [h])).population, popBefore - 1);
  assert.equal((await one(`select count(*)::int n from messages where character_id=$1`, [c])).n, 1);
});

await test("death sentence cannot be carried out while an appeal is pending", async () => {
  const h = await hood(UA); const c = await character(UA, h);
  const { caseId, verdictId } = await convict(UA, c);
  const s = await one(`insert into sentences (universe_id,case_id,verdict_id,character_id,kind,start_tick) values ($1,$2,$3,$4,'death',1) returning id`, [UA, caseId, verdictId, c]);
  await db.query(`insert into appeals (universe_id,sentence_id,grounds) values ($1,$2,'mercy')`, [UA, s.id]);
  await expectError(`select carry_out_death_sentence($1, 5)`, [s.id], "APPEAL_PENDING");
});

await test("coins: purchases are atomic and cannot overdraw", async () => {
  const h = await hood(UA); const c = await character(UA, h, { coins: 50 });
  await db.exec("savepoint s");
  await expectError(`select purchase_item($1,$2,null,'crown')`, [UA, c], "INSUFFICIENT_COINS");
  await db.exec("rollback to savepoint s");
  assert.equal((await one(`select coins from characters where id=$1`, [c])).coins, 50);
  await db.query(`select purchase_item($1,$2,null,'sunglasses')`, [UA, c]);
  assert.equal((await one(`select coins from characters where id=$1`, [c])).coins, 5);
  assert.equal((await one(`select count(*)::int n from owned_items where owner_character_id=$1`, [c])).n, 1);
  const tx = await one(`select amount, balance_after, kind from coin_transactions where character_id=$1`, [c]);
  assert.deepEqual(tx, { amount: -45, balance_after: 5, kind: "purchase" });
});

await test("apply_coins refuses to touch another user's wallet", async () => {
  await expectError(`select apply_coins($1, null, $2, 100, 'grant', 'x')`, [UA, B], "NOT_YOUR_UNIVERSE");
});

await test("claim_tick prevents overlapping ticks", async () => {
  const t1 = await one(`select claim_tick($1, 10) t`, [UA]);
  const t2 = await one(`select claim_tick($1, 10) t`, [UA]);
  assert.ok(t1.t !== null); assert.equal(t2.t, null);
});

await test("consume_ai_call enforces the daily limit", async () => {
  await db.query(`update ai_settings set daily_ai_call_limit=2, ai_calls_today=0 where universe_id=$1`, [UA]);
  const r = [];
  for (let i = 0; i < 3; i++) r.push((await one(`select consume_ai_call($1) ok`, [UA])).ok);
  assert.deepEqual(r, [true, true, false]);
});

await test("advance_ages grows babies into children and adults", async () => {
  const h = await hood(UA);
  const baby = await character(UA, h, { life_stage: "baby", age_ticks: 29 });
  const kid = await character(UA, h, { life_stage: "child", age_ticks: 79 });
  const rows = await all(`select * from advance_ages($1, 30, 80)`, [UA]);
  const m = Object.fromEntries(rows.map((r) => [r.id, r.new_stage]));
  assert.equal(m[baby], "child"); assert.equal(m[kid], "adult");
});

// ---- RLS ------------------------------------------------------------------
await test("RLS: owners read their universe; strangers see nothing", async () => {
  const h = await hood(UA); await character(UA, h, { name: "Secretive" });
  const hb = await hood(UB); await character(UB, hb, { name: "Bobs AI" });
  await asUser(B);
  const names = (await all(`select name from characters`)).map((r) => r.name);
  assert.deepEqual(names, ["Bobs AI"]);
  assert.equal((await all(`select * from neighbourhoods where universe_id=$1`, [UA])).length, 0);
});

await test("RLS: an invited friend reads only that conversation and its AIs", async () => {
  const h = await hood(UA);
  const inChat = await character(UA, h, { name: "Chatty" });
  await character(UA, h, { name: "Hidden" });
  const conv = await one(`insert into conversations (universe_id,title,kind,created_by_user) values ($1,'Party','friends',$2) returning id`, [UA, A]);
  const other = await one(`insert into conversations (universe_id,title,kind) values ($1,'Private','direct') returning id`, [UA]);
  await db.query(`insert into conversation_members (universe_id, conversation_id, character_id) values ($1,$2,$3)`, [UA, conv.id, inChat]);
  await db.query(`insert into conversation_members (universe_id, conversation_id, user_id) values ($1,$2,$3)`, [UA, conv.id, B]);
  await db.query(`insert into messages (universe_id, conversation_id, character_id, content, source) values ($1,$2,$3,'hi friend','template')`, [UA, conv.id, inChat]);
  await asUser(B);
  assert.deepEqual((await all(`select title from conversations where universe_id=$1`, [UA])).map((r) => r.title), ["Party"]);
  assert.deepEqual((await all(`select name from characters where universe_id=$1`, [UA])).map((r) => r.name), ["Chatty"]);
  assert.equal((await all(`select * from messages where conversation_id=$1`, [other.id])).length, 0);
  await db.query(`insert into messages (universe_id, conversation_id, user_id, content, source) values ($1,$2,$3,'hello!','user')`, [UA, conv.id, B]);
  await db.exec("savepoint s");
  await expectError(`insert into messages (universe_id, conversation_id, user_id, content, source) values ($1,$2,$3,'sneaky','user')`, [UA, other.id, B], "row-level security");
  await db.exec("rollback to savepoint s");
  await expectError(`insert into messages (universe_id, conversation_id, user_id, content, source) values ($1,$2,$3,'forged AI line','ai')`, [UA, conv.id, B], "row-level security");
});

await test("RLS: clients cannot write game state or call game functions", async () => {
  const h = await hood(UA); const c = await character(UA, h);
  await asUser(A);
  const upd = await db.query(`update characters set coins = 999999 where id=$1`, [c]);
  assert.equal(upd.affectedRows ?? 0, 0);
  await db.exec("savepoint s");
  await expectError(`select apply_coins($1,$2,null,1000,'grant','cheat')`, [UA, c], "permission denied");
  await db.exec("rollback to savepoint s");
  await expectError(`update profiles set coins = 1e6 where id=$1`, [A], "permission denied");
});

await test("RLS: users may only edit their own AI settings", async () => {
  await asUser(A);
  await db.query(`update ai_settings set conversation_frequency = 9 where universe_id = $1`, [UA]);
  const r = await db.query(`update ai_settings set conversation_frequency = 0 where universe_id = $1`, [UB]);
  assert.equal(r.affectedRows ?? 0, 0);
  const mine = await one(`select conversation_frequency from ai_settings where universe_id=$1`, [UA]);
  assert.equal(mine.conversation_frequency, 9);
});

await test("pay_salaries pays active workers only and records each payment", async () => {
  const h = await hood(UA); const j = await job(UA, "gardener");
  const w1 = await character(UA, h, { coins: 5 }), w2 = await character(UA, h, { coins: 5 });
  await db.query(`insert into employment (universe_id, job_id, character_id) values ($1,$2,$3), ($1,$2,$4)`, [UA, j, w1, w2]);
  await db.query(`update characters set status = 'imprisoned' where id = $1`, [w2]);
  const paid = await one(`select pay_salaries($1) as n`, [UA]);
  assert.equal(paid.n, 1);
  assert.equal((await one(`select coins from characters where id=$1`, [w1])).coins, 15);
  assert.equal((await one(`select coins from characters where id=$1`, [w2])).coins, 5);
  const tx = await one(`select amount, balance_after, kind from coin_transactions where character_id=$1`, [w1]);
  assert.deepEqual([tx.amount, tx.balance_after, tx.kind], [10, 15, "salary"]);
});

await test("link_house_owners only links houses inside the given universe", async () => {
  const ha = await hood(UA), hb = await hood(UB);
  const ca = await character(UA, ha);
  const mk = async (u, hd) => (await one(`insert into houses (universe_id, neighbourhood_id, name, style, lot_x, lot_y, rooms) values ($1,$2,'H','cosy',1,1,'[]') returning id`, [u, hd])).id;
  const mine = await mk(UA, ha), theirs = await mk(UB, hb);
  const r = await one(`select link_house_owners($1, $2::jsonb) as n`, [UA, JSON.stringify([{ house: mine, owner: ca }, { house: theirs, owner: ca }])]);
  assert.equal(r.n, 1);
  assert.equal((await one(`select owner_character_id from houses where id=$1`, [theirs])).owner_character_id, null);
});

await test("economy functions are not callable by signed-in clients", async () => {
  await asUser(A);
  await expectError(`select pay_salaries($1)`, [UA], "permission denied");
});

await test("friend_names reveals names only for friends and pending requests", async () => {
  await db.query(`insert into friendships (requester_id, addressee_id) values ($1,$2)`, [B, A]);
  await asUser(A);
  const seen = await all(`select display_name from friend_names($1::uuid[])`, [[B]]);
  assert.equal(seen.length, 1);
  await db.exec("reset role");
  await db.query(`delete from friendships`);
  await asUser(A);
  assert.equal((await all(`select display_name from friend_names($1::uuid[])`, [[B]])).length, 0);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
