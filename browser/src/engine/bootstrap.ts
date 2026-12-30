import { createRng, type Rng } from "@/lib/rng";
import { JOB_AFFINITY, JOB_DEFS, NON_VILLAIN_CATEGORIES, SECRET_BASE_KINDS, STARTING_GUILTY, STARTING_VILLAINS, type CategoryId, type JobKind } from "@/lib/world/content";
import type { CharacterSeed } from "@/lib/world/generator";
import { STARTING_NEIGHBOURHOODS } from "@/lib/world/neighbourhoods";
import { allChars, createHood, log, moveCoins, newName, relate, uid } from "./core";
import { refreshLegal, sentence } from "./justice";
import { autonomousChat } from "./social";
import type { Case, Char, Sentence, World } from "./types";

const GUILTY: Record<string, { charge: string; kind: Sentence["kind"]; duration: number; duties?: string[]; category: CategoryId }> = {
  Jab: { charge: "releasing glitter bombs in the council chamber", kind: "prison", duration: 60, category: "mischievous" },
  Bob: { charge: "running an unlicensed midnight snail race on Central Way", kind: "prison", duration: 35, category: "eccentric" },
  Malete: { charge: "painting moustaches on every statue in Concordia Commons", kind: "work", duration: 40, duties: ["gardening", "cleaning"], category: "ambitious" },
  Crumble: { charge: "swapping every bakery's sugar for salt on Festival Day", kind: "work", duration: 30, duties: ["cooking", "cleaning"], category: "sporty" },
  Dax: { charge: "changing every street sign to 'Dax Avenue'", kind: "fine", duration: 0, category: "stoic" },
  Fenn: { charge: "setting off fireworks over the duck pond", kind: "community_service", duration: 10, category: "cheerful" },
};

export function createWorld(name: string, seed: string): World {
  const rng = createRng(seed);
  const now = Date.now();
  const w: World = {
    version: 1, seed, tick: 0, created: now, lastTickAt: now, nextId: 1,
    me: { name, coins: 0, job: null, items: {} }, treasury: 1500, policies: [],
    settings: { paused: false, autonomous: true, frequency: 5, maxLength: 6, quiet: false, quietStart: 22, quietEnd: 7, catchUp: true },
    chars: {}, houses: {}, hoods: {}, animals: {}, convs: [], events: [], tx: [], orgs: [], bases: [], takeovers: [], cases: [], sentences: [], projects: [], births: [], log: [],
  };
  moveCoins(w, "me", 500, "starting_balance", "Welcome to AI City, landlord!");

  // Exactly 50 founders, ten to each starting neighbourhood; citizens fill each one to 50.
  const names = new Set([...STARTING_VILLAINS, ...STARTING_GUILTY].map((n) => n.toLowerCase()));
  const founders: CharacterSeed[] = [
    ...STARTING_VILLAINS.map((n) => ({ name: n, isVillain: true, isFounder: true })),
    ...STARTING_GUILTY.map((n) => ({ name: n, category: GUILTY[n].category, isFounder: true })),
  ];
  while (founders.length < 50) founders.push({ name: newName(rng, names), category: rng.pick(NON_VILLAIN_CATEGORIES), isFounder: true });
  rng.shuffle(founders);
  STARTING_NEIGHBOURHOODS.forEach((t, i) => createHood(w, rng, t, null, founders.slice(i * 10, i * 10 + 10), names));
  const f = allChars(w).filter((c) => c.is_founder);
  for (const c of f) { const o = rng.pick(f); if (o.id !== c.id && !c.rels[o.id]) relate(w, c.id, o.id, "friend", rng.int(20, 70)); }

  log(w, "universe", `AI Universe was born: 5 neighbourhoods, 250 residents and 50 founding AIs.`);
  seedJobs(w, rng);
  seedVillains(w, rng);
  seedGuilty(w, rng);
  const sunshine = Object.values(w.hoods).find((h) => h.kind === "sunshine")!;
  w.events.push({ id: uid(w, "e"), title: "Founders' Welcome Party", kind: "party", description: "The whole city celebrates its founding with music, lemonade and a dance-off.", hood: sunshine.id, prize: 150, start: 3, end: 20, status: "scheduled", by: f[0].id, entries: [], winners: [] });
  for (let i = 0; i < 8; i++) autonomousChat(w, rng);
  return w;
}

function seedJobs(w: World, rng: Rng) {
  const special = new Set<string>([...STARTING_GUILTY, ...STARTING_VILLAINS]);
  const pool = rng.shuffle(allChars(w).filter((c) => c.life_stage === "adult" && !special.has(c.name)));
  const ensure: [JobKind, number][] = [["mayor", 1], ["treasurer", 1], ["city_planner", 2], ["housing_manager", 2], ["police_officer", 12], ["builder", 10]];
  for (const [k, n] of ensure) for (let i = 0; i < n; i++) pool.shift()!.job = k;
  for (const c of pool) if (rng.chance(0.65)) giveSuitableJob(w, rng, c);
}
export function giveSuitableJob(w: World, rng: Rng, c: Char): JobKind | null {
  const options = (JOB_AFFINITY[c.category_id] ?? ["shopkeeper"]).filter((k) => k !== "mayor" && !(k === "police_officer" && c.is_villainous));
  const kind = rng.pick(options);
  const def = JOB_DEFS.find((d) => d.kind === kind);
  if (!def || allChars(w).filter((x) => x.job === kind && x.status !== "deceased").length >= def.positions) return null;
  c.job = kind;
  return kind;
}

function seedVillains(w: World, rng: Rng) {
  const by = (n: string) => allChars(w).find((c) => c.name === n)!;
  const defs = [
    { name: "The Obsidian Circle", motto: "Every city deserves a dramatic ruler.", emblem: "🌑", team: ["Malvora", "Onyx", "Vex"], base: "mountain_fortress", hood: "antarctica" },
    { name: "The Mischief Syndicate", motto: "Chaos, but make it fabulous.", emblem: "🃏", team: ["Jinx", "Zoey", "Metlate"], base: "underwater_hideout", hood: "underwater" },
  ];
  for (const d of defs) {
    const ids = d.team.map((n) => by(n).id);
    const id = uid(w, "o");
    w.orgs.push({ id, name: d.name, motto: d.motto, emblem: d.emblem, leader: ids[0], influence: 35, founded: 0, disbanded: false, history: [{ tick: 0, text: `Founded by ${d.team[0]}.` }],
      members: ids.map((who, i) => ({ who, role: i === 0 ? "leader" : i === 1 ? "lieutenant" : "member", status: "active", offer: "founder", tick: 0 })) });
    for (const a of ids) for (const b of ids) if (a < b) relate(w, a, b, "teammate", 60);
    const k = SECRET_BASE_KINDS.find((x) => x.kind === d.base)!;
    w.bases.push({ id: uid(w, "b"), org: id, name: `${d.name.replace("The ", "")} ${k.label}`, kind: k.kind, label: k.label, description: k.blurb, hood: Object.values(w.hoods).find((h) => h.kind === d.hood)!.id, security: rng.int(55, 85) });
    log(w, "organisation", `${d.name} was founded by ${d.team[0]}.`, [ids[0]]);
  }
}

function seedGuilty(w: World, rng: Rng) {
  for (const n of STARTING_GUILTY) {
    const plan = GUILTY[n];
    const a = allChars(w).find((c) => c.name === n)!;
    const witnesses = rng.pickN(allChars(w).filter((c) => c.hood === a.hood && c.life_stage === "adult" && c.id !== a.id && !c.is_villainous), 2);
    const c: Case = {
      id: uid(w, "k"), accused: a.id, reporter: witnesses[0].id, charge: plan.charge, opened: 0, lead: null, stage: "decided", strength: 82,
      evidence: [{ text: "Two eyewitness statements and a very guilty grin.", strength: 82 }],
      witnesses: witnesses.map((x, i) => ({ who: x.id, side: "prosecution", text: i ? `${n} was laughing the whole time.` : `I saw ${n} do it with my own eyes.` })),
      defence: "It was performance art, Your Honour.", hearing: 0, verdict: "guilty", reasoning: "The evidence and testimony were conclusive.", overturned: false, decided: 0,
    };
    w.cases.push(c);
    refreshLegal(w, a);
    sentence(w, rng, c, plan.kind, { duration: plan.duration, ...(plan.duties ? { duties: plan.duties } : {}) });
  }
}
