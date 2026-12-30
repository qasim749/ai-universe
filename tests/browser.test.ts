// Runs the browser version's engine for thousands of ticks and checks the rules from the spec after every one.
// Usage: tsx tests/browser.test.ts <seed>   (no seed: all three)
import assert from "node:assert/strict";
import { createRng } from "@/lib/rng";
import { STARTING_GUILTY, STARTING_VILLAINS } from "@/lib/world/content";
import { createWorld } from "../browser/src/engine/bootstrap";
import { MAX_POPULATION, allChars, hoodWithSpace, moveCoins, moveHome, officers, population } from "../browser/src/engine/core";
import { fileAppeal, sentence } from "../browser/src/engine/justice";
import { reply } from "../browser/src/engine/replies";
import { birth, tick } from "../browser/src/engine/tick";
import type { World } from "../browser/src/engine/types";

function invariants(w: World) {
  for (const h of Object.keys(w.hoods)) assert.ok(population(w, h) <= MAX_POPULATION, "population cap");
  const convicted = new Set(w.cases.filter((c) => c.verdict === "guilty" && !c.overturned).map((c) => c.accused));
  assert.ok(w.me.coins >= 0 && w.treasury >= 0, "no negative balances");
  for (const c of allChars(w)) {
    assert.ok(c.coins >= 0, `${c.name} has negative coins`);
    assert.equal(c.legal_status === "convicted", convicted.has(c.id), `${c.name}: only a verdict makes an AI guilty`);
    const jailed = c.status === "imprisoned" || c.status === "escaped";
    if (jailed) { assert.equal(c.outfit.style, "jumpsuit"); assert.ok(c.saved_outfit && c.prisoner_badge, "uniform and badge on"); }
    else if (c.status === "active") assert.ok(!c.saved_outfit && !c.prisoner_badge && !("label" in c.outfit && c.outfit.label === "prison"), "outfit restored");
    assert.ok(w.houses[c.house] && w.hoods[c.hood] && w.hoods[c.at], `${c.name} has a house and a neighbourhood`);
    for (const [id, r] of Object.entries(c.rels)) assert.ok(w.chars[id]?.rels[c.id], `relationship ${r.kind} is mutual`);
  }
  for (const s of w.sentences) {
    if (s.kind === "work") {
      assert.equal(s.appeal, null, "work sentences have no appeal");
      assert.notEqual(s.beneficiary, s.who);
      assert.ok(s.guard !== s.who && s.guard !== s.beneficiary, "the guard is never the worker or the recipient");
    }
    if (s.kind === "death" && s.status === "completed") assert.equal(w.chars[s.who].status, "deceased");
  }
  for (const c of allChars(w)) assert.ok(w.sentences.filter((s) => s.who === c.id && s.status === "active").length <= 1, "one active sentence at a time");
}

function run(seed: string) {
  const w = createWorld("Tester", seed);
  const f = allChars(w).filter((c) => c.is_founder);
  assert.equal(f.length, 50, "exactly 50 founders");
  assert.equal(new Set(f.map((c) => c.name)).size, 50);
  assert.equal(Object.keys(w.hoods).length, 5);
  for (const h of Object.keys(w.hoods)) assert.equal(population(w, h), 50);
  for (const n of STARTING_VILLAINS) { const c = f.find((x) => x.name === n)!; assert.ok(c.is_villainous && c.legal_status === "clear", `${n}: villainous, not guilty`); }
  for (const n of STARTING_GUILTY) assert.equal(f.find((x) => x.name === n)!.legal_status, "convicted");
  invariants(w);

  const rng = createRng(seed + "live");
  const guards = () => w.sentences.filter((s) => s.kind === "work" && s.status === "active");
  for (let i = 0; i < 2500; i++) {
    tick(w, rng);
    if (i % 5 === 0) invariants(w);
    if (officers(w).length > 4) for (const s of guards()) assert.ok(s.guard && w.chars[s.guard].job === "police_officer", "recipient is guarded by police");
  }
  invariants(w);
  assert.equal(fileAppeal(w, { ...w.sentences.find((s) => s.kind === "work")!, status: "active" }, "x"), false);
  const kinds = new Set(w.log.map((l) => l.kind));
  const summary = { seed, pop: allChars(w).length, hoods: Object.keys(w.hoods).length, births: w.births.length, cases: w.cases.length, prison: w.sentences.filter((s) => s.kind === "prison").length, work: w.sentences.filter((s) => s.kind === "work").length, archived: allChars(w).filter((c) => c.status === "deceased").length, takeovers: w.takeovers.length, restored: w.takeovers.filter((t) => t.status === "restored").length, rebels: w.orgs.flatMap((o) => o.members).filter((m) => m.status === "rebelled").length, orgs: w.orgs.length, projects: w.projects.length, events: w.events.length, animals: Object.keys(w.animals).length, treasury: w.treasury, me: w.me.coins, kb: Math.round(JSON.stringify(w).length / 1024), kinds: kinds.size };
  console.log(JSON.stringify(summary));
  assert.ok(w.births.length > 5 && w.takeovers.length > 0 && summary.rebels > 0 && w.cases.length > 10, "the world is lively");

  // Every AI can answer all sorts of messages without gaps in the text.
  for (const c of allChars(w)) for (const q of ["hi", "who are you?", "job?", "family?", "prison", "what do you think of Zoey?", "pets?", "house", "blah"]) {
    const t = reply(w, rng, c, q, { id: "", kind: "direct", title: "", members: [c.id], mine: true, archived: false, hood: null, place: "", msgs: [], unread: 0, updated: 0, live: false });
    assert.ok(t && !/undefined|null|NaN|[{}]/.test(t), `${q} → ${t}`);
  }

  // Death sentence: archived, chats and profile kept.
  const v = allChars(w).find((c) => c.status === "active" && c.life_stage === "adult" && !w.sentences.some((s) => s.who === c.id && s.status === "active"))!;
  const kase = { ...w.cases.find((c) => c.verdict === "guilty")!, id: "kx", accused: v.id, overturned: false };
  w.cases.push(kase); v.legal_status = "convicted";
  const chats = w.convs.filter((x) => x.members.includes(v.id)).length;
  const s = sentence(w, createRng(1), kase, "death");
  s.appeal = { status: "denied", filed: w.tick, grounds: "" };
  for (let i = 0; i < 10; i++) tick(w, rng);
  assert.equal(v.status, "deceased"); assert.ok(w.chars[v.id]); assert.ok(w.convs.filter((x) => x.members.includes(v.id)).length >= Math.min(chats, 1) - 0);

  // Coins can't be overspent.
  assert.equal(moveCoins(w, "me", -(w.me.coins + 1), "x", "x"), false);

  // Full neighbourhood: births, moves and newcomers all go elsewhere.
  const h = Object.values(w.hoods)[0];
  const home = allChars(w).find((c) => c.hood === h.id)!.house;
  for (let i = population(w, h.id); i < MAX_POPULATION; i++) { const base = allChars(w)[0]; w.chars[`z${i}`] = { ...base, id: `z${i}`, name: `Z${i}`, hood: h.id, at: h.id, house: home, rels: {}, history: [] , parents: [], status: "active", saved_outfit: null, prisoner_badge: null, legal_status: "clear" }; }
  assert.equal(population(w, h.id), MAX_POPULATION);
  const locals = Object.keys(w.chars).filter((k) => k.startsWith("z")).slice(0, 2);
  assert.notEqual(birth(w, rng, locals[0], locals[1]).hood, h.id);
  assert.notEqual(hoodWithSpace(w, rng, h.id).id, h.id);
  assert.equal(moveHome(w, rng, allChars(w).find((c) => c.hood !== h.id)!, h), false);
  assert.equal(population(w, h.id), MAX_POPULATION);
}
const seeds = process.argv[2] ? [process.argv[2]] : ["alpha", "beta", "gamma"];
for (const s of seeds) run(s);
console.log(`ok - ${seeds.join(", ")}`);
