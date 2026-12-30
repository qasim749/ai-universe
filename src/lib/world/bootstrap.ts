import "server-only";
import { admin } from "@/lib/supabase/admin";
import { createRng, type Rng } from "@/lib/rng";
import { type Db, insertMany, logActivity, must } from "@/lib/sim/db";
import { generateExchange, type Speaker } from "@/lib/sim/dialogue";
import {
  JOB_AFFINITY, JOB_DEFS, NON_VILLAIN_CATEGORIES, SECRET_BASE_KINDS, STARTING_GUILTY, STARTING_VILLAINS,
  inventName, type CategoryId, type JobKind,
} from "./content";
import type { CharacterSeed } from "./generator";
import { STARTING_NEIGHBOURHOODS } from "./neighbourhoods";
import { STARTING_RESIDENTS, createNeighbourhood } from "./population";

/** Founders: the 50 named, featured AIs. Citizens fill each neighbourhood to 50. */
export const FOUNDER_COUNT = 50;

const GUILTY_CATEGORIES: CategoryId[] = ["mischievous", "eccentric", "ambitious", "sporty", "stoic", "cheerful"];

type Row = { id: string; name: string; category_id: string; is_villainous: boolean; life_stage: string; neighbourhood_id: string; house_id: string; is_founder: boolean };

export async function bootstrapUniverse(userId: string, partialUniverseId: string | null): Promise<string> {
  const db = admin();
  // A previous attempt failed midway: start clean (cascade removes partial rows).
  if (partialUniverseId) must(await db.from("universes").delete().eq("id", partialUniverseId), "reset universe");

  const ins = await db.from("universes").insert({ owner_id: userId, name: "AI Universe" }).select("id").single();
  if (ins.error) {
    // Another request is bootstrapping concurrently — wait for it.
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const { data } = await db.from("universes").select("id, bootstrapped").eq("owner_id", userId).maybeSingle();
      if (data?.bootstrapped) return data.id as string;
    }
    throw new Error(`Could not create universe: ${ins.error.message}`);
  }
  const universeId = (ins.data as { id: string }).id;
  const rng = createRng(universeId);
  must(await db.from("ai_settings").insert({ universe_id: universeId }), "settings");

  // ---- Seeds ---------------------------------------------------------------
  const names = new Set<string>([...STARTING_VILLAINS, ...STARTING_GUILTY].map((n) => n.toLowerCase()));
  const founders: CharacterSeed[] = [
    ...STARTING_VILLAINS.map((name) => ({ name, isVillain: true, isFounder: true })),
    ...STARTING_GUILTY.map((name, i) => ({ name, category: GUILTY_CATEGORIES[i], isFounder: true })),
  ];
  while (founders.length < FOUNDER_COUNT) {
    founders.push({ name: inventName(rng, names), category: rng.pick(NON_VILLAIN_CATEGORIES), isFounder: true });
  }
  rng.shuffle(founders);

  const perHood = FOUNDER_COUNT / STARTING_NEIGHBOURHOODS.length; // 10
  const allRows: Row[] = [];
  for (let h = 0; h < STARTING_NEIGHBOURHOODS.length; h++) {
    const seeds: CharacterSeed[] = founders.slice(h * perHood, (h + 1) * perHood);
    while (seeds.length < STARTING_RESIDENTS) {
      const k = seeds.length;
      seeds.push({ name: inventName(rng, names), lifeStage: k % 10 === 7 ? "child" : k % 13 === 5 ? "baby" : "adult" });
    }
    await createNeighbourhood(db, { universeId, template: STARTING_NEIGHBOURHOODS[h], seeds, rng, tick: 0 });
  }
  allRows.push(...(must(await db.from("characters")
    .select("id, name, category_id, is_villainous, life_stage, neighbourhood_id, house_id, is_founder")
    .eq("universe_id", universeId), "load characters") as Row[]));

  const byName = (n: string) => allRows.find((r) => r.name === n)!;
  const adults = allRows.filter((r) => r.life_stage === "adult");

  // Founders from different neighbourhoods know each other.
  const founderRows = allRows.filter((r) => r.is_founder);
  const rel: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const f of founderRows) {
    const other = rng.pick(founderRows);
    if (other.id === f.id || other.neighbourhood_id === f.neighbourhood_id) continue;
    const [a, b] = f.id < other.id ? [f.id, other.id] : [other.id, f.id];
    if (seen.has(a + b)) continue;
    seen.add(a + b);
    rel.push({ universe_id: universeId, a_id: a, b_id: b, kind: "friend", strength: rng.int(20, 70) });
  }
  // upsert to skip pairs already created inside a neighbourhood
  must(await db.from("relationships").upsert(rel, { onConflict: "a_id,b_id", ignoreDuplicates: true }), "founder friendships");

  const jobIds = await seedJobs(db, universeId, rng, adults);
  await seedVillains(db, universeId, rng, byName, adults);
  await seedGuilty(db, universeId, rng, byName, adults, jobIds);
  await seedConversations(db, universeId, rng);

  const square = must(await db.from("neighbourhoods").select("id").eq("universe_id", universeId).eq("kind", "sunshine").single(), "hood") as { id: string };
  must(await db.from("events").insert({
    universe_id: universeId, title: "Founders' Welcome Party", kind: "party", created_by_user: false,
    description: "The whole city celebrates its founding with music, lemonade and a dance-off.",
    neighbourhood_id: square.id, prize_pool: 150, start_tick: 3, end_tick: 20, max_participants: 16,
  }), "welcome event");

  await logActivity(db, universeId, 0, "universe", "AI Universe was born: 5 neighbourhoods, 250 residents and 50 founding AIs.");
  must(await db.from("universes").update({ bootstrapped: true }).eq("id", universeId), "mark bootstrapped");
  return universeId;
}

async function seedJobs(db: Db, universeId: string, rng: Rng, adults: Row[]) {
  const jobs = must(await db.from("jobs").insert(JOB_DEFS.map((j) => ({
    universe_id: universeId, kind: j.kind, title: j.title, description: j.description, salary: j.salary,
    max_positions: j.positions, is_government: j.gov,
  }))).select("id, kind"), "jobs") as { id: string; kind: JobKind }[];
  const jobId = Object.fromEntries(jobs.map((j) => [j.kind, j.id])) as Record<JobKind, string>;
  const counts: Partial<Record<JobKind, number>> = {};
  const employment: Record<string, unknown>[] = [];
  const protectedNames = new Set<string>([...STARTING_GUILTY, ...STARTING_VILLAINS]);
  const pool = rng.shuffle(adults.filter((a) => !protectedNames.has(a.name)));

  // Guarantee key public roles first.
  const ensure: [JobKind, number][] = [["police_officer", 10], ["mayor", 1], ["treasurer", 1], ["city_planner", 2], ["housing_manager", 2], ["builder", 10]];
  for (const [kind, n] of ensure) {
    for (let i = 0; i < n; i++) {
      const who = pool.shift();
      if (!who) break;
      employment.push({ universe_id: universeId, job_id: jobId[kind], character_id: who.id, assigned_by: "simulation" });
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
  }
  // Most others get a job that suits them.
  for (const who of [...pool, ...adults.filter((a) => protectedNames.has(a.name) && !STARTING_GUILTY.includes(a.name as never))]) {
    if (!rng.chance(0.65)) continue;
    const options = (JOB_AFFINITY[who.category_id as CategoryId] ?? ["shopkeeper"]).filter((k) => k !== "mayor" && k !== "police_officer");
    const kind = rng.pick(options);
    const def = JOB_DEFS.find((d) => d.kind === kind)!;
    if ((counts[kind] ?? 0) >= def.positions) continue;
    employment.push({ universe_id: universeId, job_id: jobId[kind], character_id: who.id, assigned_by: "simulation" });
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  await insertMany(db, "employment", employment, "employment");
  return jobId;
}

async function seedVillains(db: Db, universeId: string, rng: Rng, byName: (n: string) => Row, adults: Row[]) {
  const orgs = [
    { name: "The Obsidian Circle", motto: "Every city deserves a dramatic ruler.", emblem: "🜲", leader: "Malvora", lieutenants: ["Onyx"], members: ["Vex"], base: "mountain_fortress", hoodKind: "antarctica" },
    { name: "The Mischief Syndicate", motto: "Chaos, but make it fabulous.", emblem: "🃏", leader: "Jinx", lieutenants: ["Zoey"], members: ["Metlate"], base: "underwater_hideout", hoodKind: "underwater" },
  ];
  const hoods = must(await db.from("neighbourhoods").select("id, kind").eq("universe_id", universeId), "hoods") as { id: string; kind: string }[];
  const candidates = rng.shuffle(adults.filter((a) => !a.is_villainous && ["mischievous", "ambitious", "eccentric"].includes(a.category_id) && !(STARTING_GUILTY as readonly string[]).includes(a.name)));

  for (const o of orgs) {
    const leader = byName(o.leader);
    const org = must(await db.from("organisations").insert({
      universe_id: universeId, name: o.name, motto: o.motto, emblem: o.emblem, leader_id: leader.id, influence: rng.int(20, 35),
    }).select("id").single(), "org") as { id: string };
    const memberships: Record<string, unknown>[] = [
      { universe_id: universeId, org_id: org.id, character_id: leader.id, role: "leader", status: "active", joined_at: new Date().toISOString(), decided_tick: 0 },
      ...o.lieutenants.map((n) => ({ universe_id: universeId, org_id: org.id, character_id: byName(n).id, role: "lieutenant", status: "active", invited_by: leader.id, joined_at: new Date().toISOString(), decided_tick: 0 })),
      ...o.members.map((n) => ({ universe_id: universeId, org_id: org.id, character_id: byName(n).id, role: "member", status: "active", invited_by: leader.id, joined_at: new Date().toISOString(), decided_tick: 0 })),
    ];
    // One recruit who joined, one pending invitation that the recruit will decide on.
    const recruit = candidates.shift();
    if (recruit) {
      memberships.push({ universe_id: universeId, org_id: org.id, character_id: recruit.id, role: "member", status: "active", invited_by: leader.id, offer: "recruitment", joined_at: new Date().toISOString(), decided_tick: 0 });
      must(await db.from("characters").update({ is_villainous: true, faction: "villainous", loyalty: 45 }).eq("id", recruit.id), "recruit");
    }
    const invitee = candidates.shift();
    if (invitee) memberships.push({ universe_id: universeId, org_id: org.id, character_id: invitee.id, role: "member", status: "invited", invited_by: leader.id, offer: "hire: 25 coins per payday" });
    await insertMany(db, "org_memberships", memberships, "memberships");

    const kind = SECRET_BASE_KINDS.find((k) => k.kind === o.base)!;
    must(await db.from("secret_bases").insert({
      universe_id: universeId, org_id: org.id, name: `${o.name.replace("The ", "")} ${kind.label}`, kind: kind.kind, description: kind.blurb,
      neighbourhood_id: hoods.find((h) => h.kind === o.hoodKind)?.id ?? null, security: rng.int(55, 85),
    }), "base");
    await logActivity(db, universeId, 0, "organisation", `${o.name} was founded by ${o.leader}.`, [leader.id]);
  }
}

const GUILTY_PLANS: Record<string, { charge: string; sentence: "prison" | "work" | "fine" | "community_service"; duration: number; duties?: string[]; status: "active" | "completed" }> = {
  Jab: { charge: "Repeatedly releasing glitter bombs in the council chamber (fictional mischief).", sentence: "prison", duration: 60, status: "active" },
  Bob: { charge: "Running an unlicensed midnight snail race that blocked Central Way.", sentence: "prison", duration: 35, status: "active" },
  Malete: { charge: "Painting moustaches on every statue in Concordia Commons.", sentence: "work", duration: 40, duties: ["gardening", "cleaning"], status: "active" },
  Crumble: { charge: "Swapping every bakery's sugar for salt on Festival Day.", sentence: "work", duration: 30, duties: ["cooking", "cleaning"], status: "active" },
  Dax: { charge: "Rearranging all street signs so every road was called 'Dax Avenue'.", sentence: "fine", duration: 0, status: "completed" },
  Fenn: { charge: "Unauthorised fireworks display over the duck pond.", sentence: "community_service", duration: 10, status: "completed" },
};

async function seedGuilty(db: Db, universeId: string, rng: Rng, byName: (n: string) => Row, adults: Row[], jobId: Record<JobKind, string>) {
  const officers = must(await db.from("employment").select("character_id").eq("universe_id", universeId).eq("job_id", jobId.police_officer).eq("status", "active"), "officers") as { character_id: string }[];
  const officerIds = officers.map((o) => o.character_id);
  let prisonerNo = 100;
  for (const name of STARTING_GUILTY) {
    const plan = GUILTY_PLANS[name];
    const accused = byName(name);
    const witnesses = rng.pickN(adults.filter((a) => a.id !== accused.id && !officerIds.includes(a.id)), 2);
    const cs = must(await db.from("court_cases").insert({
      universe_id: universeId, accused_id: accused.id, charge: plan.charge, status: "closed", hearing_tick: 0, is_historical: true,
      prosecution: `Witnesses ${witnesses.map((w) => w.name).join(" and ")} saw it happen.`,
      defence: `${name} argued it was "performance art".`,
    }).select("id").single(), "case") as { id: string };
    await insertMany(db, "witnesses", witnesses.map((w, i) => ({ universe_id: universeId, case_id: cs.id, character_id: w.id, side: "prosecution", testimony: i === 0 ? `I saw ${name} do it with my own eyes.` : `${name} was laughing the whole time.` })), "witnesses");
    const verdict = must(await db.from("verdicts").insert({
      universe_id: universeId, case_id: cs.id, accused_id: accused.id, outcome: "guilty", reasoning: "The evidence and witness testimony were conclusive.", decided_tick: 0,
    }).select("id").single(), "verdict") as { id: string };
    // Fines never exceed what the AI can pay (balances cannot go negative).
    const fineAmount = plan.sentence === "fine"
      ? Math.min(60, Number((must(await db.from("characters").select("coins").eq("id", accused.id).single(), "coins") as { coins: number }).coins))
      : 0;
    const sentence = must(await db.from("sentences").insert({
      universe_id: universeId, case_id: cs.id, verdict_id: verdict.id, character_id: accused.id, kind: plan.sentence,
      duration_ticks: plan.duration, start_tick: 0, end_tick: plan.status === "completed" ? 0 : plan.duration, status: plan.status,
      details: plan.sentence === "fine" ? { amount: fineAmount } : {},
    }).select("id").single(), "sentence") as { id: string };

    if (plan.sentence === "prison") {
      must(await db.from("prison_records").insert({
        universe_id: universeId, character_id: accused.id, sentence_id: sentence.id, prisoner_number: `P-${++prisonerNo}`,
        cell: `${rng.pick(["A", "B", "C"])}-${rng.int(1, 12)}`, admitted_tick: 0, release_tick: plan.duration,
        release_conditions: "Serve the full term with good conduct; early release possible through negotiation.",
      }), "prison record");
    }
    if (plan.sentence === "work") {
      const beneficiary = witnesses[0];
      const ws = must(await db.from("work_sentences").insert({
        universe_id: universeId, sentence_id: sentence.id, worker_id: accused.id, beneficiary_id: beneficiary.id,
        duties: plan.duties, duration_ticks: plan.duration, completion_condition: `Complete ${plan.duration} supervised work shifts.`,
      }).select("id").single(), "work sentence") as { id: string };
      // Police guard the AI RECEIVING the work (the beneficiary), never the worker.
      must(await db.from("police_assignments").insert({
        universe_id: universeId, officer_id: rng.pick(officerIds), guarded_character_id: beneficiary.id, work_sentence_id: ws.id, duty: "guard_work_beneficiary",
      }), "police assignment");
    }
    if (plan.sentence === "fine" && fineAmount > 0) {
      must(await db.rpc("apply_coins", { p_universe: universeId, p_character: accused.id, p_user: null, p_amount: -fineAmount, p_kind: "fine", p_reason: "Court fine", p_ref: sentence.id }), "fine");
    }
    await logActivity(db, universeId, 0, "court", `${name} was found guilty: ${plan.charge}`, [accused.id]);
  }
}

async function seedConversations(db: Db, universeId: string, rng: Rng) {
  const hoods = must(await db.from("neighbourhoods").select("id, name, climate").eq("universe_id", universeId), "hoods") as { id: string; name: string; climate: string }[];
  for (const hood of hoods.slice(0, 3)) {
    const people = must(await db.from("characters")
      .select("id, name, category_id, speaking_style, interests, hobbies, preferences, is_villainous, life_stage")
      .eq("neighbourhood_id", hood.id).eq("life_stage", "adult").eq("status", "active").limit(20), "people") as Speaker[];
    const group = rng.pickN(people, 2);
    const conv = must(await db.from("conversations").insert({
      universe_id: universeId, title: `${group.map((g) => g.name).join(" & ")} in ${hood.name}`, kind: "ai_to_ai",
      started_by_character: group[0].id, topic: "neighbourhood life",
    }).select("id").single(), "conversation") as { id: string };
    await insertMany(db, "conversation_members", group.map((g) => ({ universe_id: universeId, conversation_id: conv.id, character_id: g.id, invited_by: "self" })), "members");
    const lines = generateExchange(rng, group, { neighbourhood: hood.name, climate: hood.climate, news: ["the city was just founded!"] }, 4);
    for (const l of lines) {
      must(await db.from("messages").insert({ universe_id: universeId, conversation_id: conv.id, character_id: l.speakerId, content: l.text, source: "template" }), "message");
    }
  }
}
