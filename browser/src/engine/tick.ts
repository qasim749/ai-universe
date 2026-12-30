import type { Rng } from "@/lib/rng";
import { ANIMAL_PERSONALITIES, INTERESTS, JOB_DEFS, NON_VILLAIN_CATEGORIES, PET_NAMES } from "@/lib/world/content";
import { inheritAppearance } from "@/lib/world/generator";
import { inventNeighbourhood, randomStreetPoint } from "@/lib/world/neighbourhoods";
import { LIFE_STAGE_TICKS } from "@/lib/types";
import { giveSuitableJob } from "./bootstrap";
import { CATALOG, EVENT_KINDS, POLICIES, PROJECTS, TRIVIA, type EventKind, type ProjectKind } from "./catalog";
import { MAP_LOTS, activeAdults, addAnimal, addChar, addToFamily, allChars, alive, buildHouse, createHood, hoodWithSpace, jobTitle, log, moveCoins, moveHome, nameOf, newName, relate, takenNames, uid } from "./core";
import { activeSentence, justiceTick } from "./justice";
import { autonomousChat, isQuiet, orgTick, reachOut } from "./social";
import type { CityEvent, Project, World } from "./types";

export const PAYDAY = 10;

/** Advance the whole world by one tick. */
export function tick(w: World, rng: Rng) {
  w.tick++;
  w.lastTickAt = Date.now();
  movement(w, rng);
  life(w, rng);
  animals(w, rng);
  if (w.settings.autonomous && !isQuiet(w)) {
    const target = (w.settings.frequency / 10) * 6;
    for (let n = Math.floor(target) + (rng.chance(target % 1) ? 1 : 0); n > 0; n--) autonomousChat(w, rng);
    reachOut(w, rng);
  }
  work(w, rng);
  events(w, rng);
  projects(w, rng);
  orgTick(w, rng);
  justiceTick(w, rng);
}

const STROLL = ["strolling", "people-watching", "humming a tune", "window shopping", "enjoying the view", "looking for a snack"];
function movement(w: World, rng: Rng) {
  for (const c of alive(w)) {
    if (c.status === "imprisoned") continue;
    c.x = c.tx; c.y = c.ty;
    if (!rng.chance(0.55)) continue;
    c.visiting = null; c.yard = false;
    if (c.at !== c.hood && rng.chance(0.4)) c.at = c.hood;
    else if (c.life_stage === "adult" && rng.chance(0.03)) c.at = rng.pick(Object.keys(w.hoods));
    const hood = w.hoods[c.at];
    const p = randomStreetPoint(rng, Math.min(hood.lots, MAP_LOTS));
    c.tx = p.x; c.ty = p.y;
    if (c.status === "escaped") continue;
    const roll = rng.next();
    if (c.life_stage === "baby") c.activity = rng.pick(["napping", "giggling at a cloud", "discovering their own feet"]);
    else if (roll < 0.2) {
      const friend = rng.pick(Object.keys(c.rels).filter((id) => c.rels[id].strength > 15 && w.chars[id].hood === c.at && w.chars[id].status === "active" && w.chars[id].house !== c.house));
      if (friend) { c.visiting = w.chars[friend].house; c.yard = rng.chance(0.5); c.activity = `visiting ${nameOf(w, friend)}'s ${c.yard ? "backyard" : "house"}`; }
      else c.activity = "relaxing at home";
    } else if (roll < 0.5 && c.job) c.activity = `working as a ${jobTitle(c.job).toLowerCase()}`;
    else if (roll < 0.75) c.activity = `enjoying some ${rng.pick(c.hobbies)}`;
    else c.activity = c.life_stage === "child" ? rng.pick(["playing tag", "drawing dragons", "asking 'why?'"]) : `${rng.pick(STROLL)} near ${rng.pick(hood.spaces).name}`;
    if (rng.chance(0.1)) c.mood = rng.pick(["content", "curious", "excited", "thoughtful", "cheerful", "restless", "dreamy", "proud"]);
  }
}

function life(w: World, rng: Rng) {
  for (const c of alive(w)) {
    c.age_ticks++;
    if (c.life_stage === "baby" && c.age_ticks >= LIFE_STAGE_TICKS.childAt) {
      c.life_stage = "child";
      log(w, "growth", `${c.name} is no longer a baby and has started exploring.`, [c.id], c.hood);
    } else if (c.life_stage === "child" && c.age_ticks >= LIFE_STAGE_TICKS.adultAt) {
      c.life_stage = "adult";
      c.description = `${c.name} is ${c.personality.traits.join(", ")}, and passionate about ${c.interests[0]} and ${c.interests[1]}. Born and raised in ${w.hoods[c.hood].name}.`;
      c.house = buildHouse(w, rng, w.hoods[c.hood], c, "cottage").id;
      log(w, "growth", `${c.name} grew up and moved into a home of their own.`, [c.id], c.hood);
    }
  }
  // Couples form.
  if (rng.chance(0.06)) {
    const a = rng.pick(activeAdults(w));
    const id = a && Object.keys(a.rels).find((o) => (a.rels[o].kind === "best_friend" || a.rels[o].kind === "friend") && a.rels[o].strength > 55 && w.chars[o].status === "active" && w.chars[o].life_stage === "adult" && !partnerOf(w, o));
    if (a && id && !partnerOf(w, a.id)) { relate(w, a.id, id, "partner", 85); log(w, "relationship", `${a.name} and ${nameOf(w, id)} are now partners.`, [a.id, id], a.hood); }
  }
  if (rng.chance(w.policies.includes("family_grants") ? 0.1 : 0.05)) {
    const a = rng.pick(activeAdults(w).filter((c) => partnerOf(w, c.id) && w.chars[partnerOf(w, c.id)!].status === "active"));
    if (a) birth(w, rng, a.id, partnerOf(w, a.id)!);
  }
  if (rng.chance(0.03)) {
    const c = rng.pick(activeAdults(w).filter((x) => !activeSentence(w, x.id) && !allChars(w).some((k) => k.house === x.house && k.life_stage !== "adult")));
    if (c) {
      const from = w.hoods[c.hood].name;
      const to = hoodWithSpace(w, rng, null, 1, c.hood);
      if (moveHome(w, rng, c, to)) log(w, "move", `${c.name} moved from ${from} to ${to.name}.`, [c.id], to.id);
    }
  }
}
export const partnerOf = (w: World, id: string) => Object.keys(w.chars[id].rels).find((o) => w.chars[id].rels[o].kind === "partner") ?? null;

export function birth(w: World, rng: Rng, aId: string, bId: string) {
  const a = w.chars[aId], b = w.chars[bId];
  const hood = hoodWithSpace(w, rng, a.hood); // full neighbourhoods send newcomers elsewhere
  const category = rng.chance(0.6) ? rng.pick([a.category_id, b.category_id].map((k) => (k === "villainous" ? rng.pick(NON_VILLAIN_CATEGORIES) : k))) : rng.pick(NON_VILLAIN_CATEGORIES);
  const seed = { name: newName(rng, takenNames(w)), category, lifeStage: "baby" as const, generation: Math.max(a.generation, b.generation) + 1 };
  const c = addChar(w, rng, seed, hood, hood.id === a.hood ? a.house : undefined);
  c.appearance = inheritAppearance(rng, a.appearance, b.appearance, c.category_id);
  c.interests = [rng.pick(a.interests), ...rng.pickN(INTERESTS, 3)].filter((x, i, l) => l.indexOf(x) === i).slice(0, 3);
  c.coins = 0;
  addToFamily(w, c, [a, b]);
  w.births.push({ child: c.id, parents: [aId, bId], tick: w.tick, hood: hood.id });
  log(w, "birth", `${c.name} was born to ${a.name} and ${b.name}.`, [c.id, aId, bId], hood.id);
  return c;
}

function animals(w: World, rng: Rng) {
  const all = Object.values(w.animals);
  for (const a of all) {
    a.age++;
    if (a.stage === "baby" && a.age >= 30) { a.stage = "adult"; log(w, "animal", `${a.name} the ${a.species.toLowerCase()} is all grown up.`, [], a.hood); }
    if (rng.chance(0.4)) {
      const p = randomStreetPoint(rng, Math.min(w.hoods[a.hood].lots, MAP_LOTS));
      a.x = p.x; a.y = p.y; a.doing = rng.pick(["exploring", "napping in the sun", "chasing a leaf", "looking for snacks", "making a new friend", "staring at nothing"]);
    }
  }
  if (rng.chance(0.03)) {
    const mum = rng.pick(all.filter((a) => a.stage === "adult" && all.filter((x) => x.hood === a.hood && !x.owner).length < 30));
    if (mum) {
      const baby = addAnimal(w, rng, w.hoods[mum.hood], mum.habitat === "wild" ? "wild" : "park", mum);
      if (mum.owner) { baby.owner = mum.owner; baby.habitat = "home"; }
      log(w, "animal", `${mum.name} the ${mum.species.toLowerCase()} had a baby, ${baby.name}.`, [], mum.hood);
    }
  }
  if (rng.chance(0.03)) {
    const c = rng.pick(activeAdults(w));
    const pet = c && rng.pick(all.filter((a) => !a.owner && a.hood === c.hood));
    if (pet) { pet.owner = c.id; pet.habitat = "home"; pet.name = rng.pick(PET_NAMES); pet.personality = rng.pick(ANIMAL_PERSONALITIES); log(w, "animal", `${c.name} adopted a ${pet.species.toLowerCase()} and named them ${pet.name}.`, [c.id], c.hood); }
  }
}

function work(w: World, rng: Rng) {
  if (rng.chance(0.15)) {
    const c = rng.pick(activeAdults(w).filter((x) => !x.job));
    const got = c && giveSuitableJob(w, rng, c);
    if (got) log(w, "job", `${c.name} started work as a ${jobTitle(got).toLowerCase()}.`, [c.id], c.hood);
  }
  // Key public roles are always refilled.
  for (const [kind, min] of [["mayor", 1], ["police_officer", 6], ["builder", 4]] as const) {
    if (w.me.job === kind) continue;
    if (activeAdults(w).filter((c) => c.job === kind).length < min) {
      const c = rng.pick(activeAdults(w).filter((x) => !x.is_villainous && x.job !== "mayor" && x.job !== "police_officer" && x.job !== kind && x.legal_status !== "convicted"));
      if (c) { if (kind === "mayor") for (const o of allChars(w)) if (o.job === "mayor") o.job = null; c.job = kind; log(w, "job", `${c.name} was appointed ${jobTitle(kind).toLowerCase()}.`, [c.id], c.hood); }
    }
  }
  if (w.tick % PAYDAY) return;
  for (const c of alive(w)) if (c.job && c.status === "active") {
    moveCoins(w, c.id, JOB_DEFS.find((j) => j.kind === c.job)!.salary, "salary", `Wages: ${jobTitle(c.job)}`);
    // Residents spend some of it in the shop.
    if (c.coins > 120 && c.decor.length < 2 && rng.chance(0.05)) {
      const item = rng.pick(CATALOG.filter((i) => i.kind === "avatar_decor" && i.price < c.coins && !c.decor.includes(i.id)));
      if (item && moveCoins(w, c.id, -item.price, "purchase", `Bought: ${item.name}`)) { c.decor.push(item.id); log(w, "shop", `${c.name} bought a ${item.name.toLowerCase()}.`, [c.id], c.hood); }
    }
  }
  const mine = Object.values(w.houses).filter((h) => h.mine).length;
  moveCoins(w, "me", 25 + mine * 10, "grant", `Landlord's income${mine ? ` (${mine} ${mine === 1 ? "property" : "properties"})` : ""}`);
  if (w.me.job) moveCoins(w, "me", JOB_DEFS.find((j) => j.kind === w.me.job)!.salary, "salary", `Wages: ${jobTitle(w.me.job)}`);
  w.treasury += Math.round(alive(w).length / 5);
  for (const id of [...w.policies]) {
    const p = POLICIES.find((x) => x.id === id)!;
    if (w.treasury >= p.cost * 5) w.treasury -= p.cost * 5;
    else { w.policies = w.policies.filter((x) => x !== id); log(w, "government", `The treasury could no longer afford ${p.label.toLowerCase()}.`); }
  }
}

const TITLES: Record<EventKind, string[]> = {
  trivia: ["Brains of the City", "Quiz Night"], building: ["Tallest Tower Contest", "Bridge Build-off"], party: ["Moonlight Party", "Street Party"],
  drama: ["One-Act Night", "The Big Monologue"], creative: ["Tiny Poem Prize", "Paint the Town"], social: ["Neighbours' Tea", "Community Picnic"],
};
export function makeEvent(w: World, rng: Rng, e: Pick<CityEvent, "title" | "kind" | "description" | "hood" | "prize" | "by">, startIn = 2, length = 12): CityEvent {
  const ev: CityEvent = { ...e, id: uid(w, "e"), start: w.tick + startIn, end: w.tick + startIn + length, status: "scheduled", entries: [], winners: [] };
  if (e.kind === "trivia") ev.trivia = rng.pickN(TRIVIA.map((_, i) => i), 5);
  w.events.push(ev);
  if (w.events.length > 200) w.events = w.events.filter((x, i) => x.status !== "finished" || x.by === "me" || i > 60);
  return ev;
}
const ENTRY: Record<EventKind, string[]> = {
  trivia: ["Answered with great confidence."], building: ["Built a tower of teacups.", "Made a bridge from bread sticks."], party: ["Brought {food}.", "Started the dance-off."],
  drama: ["Performed a tragedy about lost socks.", "Played every part at once."], creative: ["Wrote an ode to {interest}.", "Painted {place}."], social: ["Introduced two shy neighbours.", "Told a story about {interest}."],
};
function events(w: World, rng: Rng) {
  const live = w.events.filter((e) => e.status !== "finished");
  if (live.length < 6 && rng.chance(w.policies.includes("night_markets") ? 0.08 : 0.04)) {
    const host = rng.pick(activeAdults(w));
    const kind = rng.pick(EVENT_KINDS);
    const hood = w.hoods[host.at];
    const e = makeEvent(w, rng, { title: `${host.name}'s ${rng.pick(TITLES[kind.kind])}`, kind: kind.kind, description: `${host.name} invites everyone to ${rng.pick(hood.spaces).name}.`, hood: hood.id, prize: rng.int(4, 12) * 10, by: host.id });
    log(w, "event", `${host.name} announced “${e.title}” in ${hood.name}.`, [host.id], hood.id);
  }
  for (const e of live) {
    if (e.status === "scheduled" && w.tick >= e.start) { e.status = "running"; log(w, "event", `“${e.title}” has begun in ${w.hoods[e.hood].name}!`, [], e.hood); }
    if (e.status !== "running") continue;
    if (e.entries.length < 16 && rng.chance(0.8)) {
      const c = rng.pick(allChars(w).filter((x) => x.status === "active" && x.life_stage !== "baby" && (x.at === e.hood || rng.chance(0.05)) && !e.entries.some((n) => n.who === x.id)));
      if (c) {
        e.entries.push({ who: c.id, score: rng.int(20, 92), text: rng.pick(ENTRY[e.kind]).replace("{food}", c.preferences.favouriteFood).replace("{interest}", c.interests[0]).replace("{place}", c.preferences.favouritePlace) });
        c.at = e.hood; c.activity = `taking part in “${e.title}”`;
      }
    }
    if (w.tick >= e.end) finishEvent(w, e);
  }
}
export function finishEvent(w: World, e: CityEvent) {
  e.status = "finished";
  const top = [...e.entries].sort((a, b) => b.score - a.score).slice(0, 3);
  const shares = top.length === 1 ? [1] : top.length === 2 ? [0.7, 0.3] : [0.6, 0.25, 0.15];
  let left = e.prize;
  top.forEach((t, i) => {
    const amount = i === top.length - 1 ? left : Math.floor(e.prize * shares[i]);
    left -= amount;
    if (amount > 0) moveCoins(w, t.who, amount, "event_prize", `Prize: ${e.title}`);
    e.winners.push({ who: t.who, amount });
  });
  if (!top.length && e.by === "me" && e.prize) moveCoins(w, "me", e.prize, "refund", `Nobody entered: ${e.title}`);
  log(w, "event", top.length ? `${nameOf(w, top[0].who)} won “${e.title}” and ${e.winners[0].amount} coins!` : `“${e.title}” ended without any entries.`, top.map((t) => t.who).filter((x) => x !== "me"), e.hood);
}

export function startProject(w: World, rng: Rng, kind: ProjectKind, hood: string | null, by: string): Project | null {
  const def = PROJECTS.find((p) => p.kind === kind)!;
  const crew = rng.pickN(activeAdults(w).filter((c) => c.job === "builder" && !w.projects.some((p) => p.status === "building" && p.builders.includes(c.id))), 3);
  if (!crew.length || w.treasury < def.cost) return null;
  w.treasury -= def.cost;
  const p: Project = { id: uid(w, "p"), kind, title: `${def.label}${hood ? ` in ${w.hoods[hood].name}` : ""}`, hood, builders: crew.map((c) => c.id), progress: 0, work: def.work, by, status: "building", start: w.tick };
  w.projects.push(p);
  log(w, "construction", `${crew.map((c) => c.name).join(", ")} started building: ${p.title.toLowerCase()}.`, p.builders, hood);
  return p;
}
const PLACE_A = ["Lantern", "Whistling", "Copper", "Moonlit", "Giggling", "Velvet", "Upside-down", "Singing"];
function projects(w: World, rng: Rng) {
  if (rng.chance(0.012) && w.projects.filter((p) => p.status === "building").length < 3) {
    const roomForNew = Object.keys(w.hoods).length < 12 && w.treasury > 2000;
    const kind = roomForNew && rng.chance(0.3) ? "neighbourhood" : rng.pick(["park", "public_space", "road", "housing"] as const);
    if (w.treasury > 700) startProject(w, rng, kind, kind === "neighbourhood" ? null : rng.pick(Object.keys(w.hoods)), "council");
  }
  for (const p of w.projects.filter((x) => x.status === "building")) {
    p.builders = p.builders.filter((b) => w.chars[b].status === "active" && w.chars[b].job === "builder");
    if (!p.builders.length) { const c = rng.pick(activeAdults(w).filter((x) => x.job === "builder")); if (c) p.builders.push(c.id); else continue; }
    p.progress++;
    for (const b of p.builders) w.chars[b].activity = `building ${PROJECTS.find((x) => x.kind === p.kind)!.label.toLowerCase()}`;
    if (p.progress < p.work) continue;
    p.status = "done";
    const lead = p.builders[0];
    if (p.kind === "neighbourhood") {
      const t = inventNeighbourhood(rng, new Set(Object.values(w.hoods).map((h) => h.name.toLowerCase())));
      const h = createHood(w, rng, t, lead);
      p.hood = h.id; p.title = `The neighbourhood of ${h.name}`;
      log(w, "neighbourhood", `${nameOf(w, lead)} invented a new neighbourhood, ${h.name}. ${t.description}`, p.builders, h.id);
      continue;
    }
    const h = w.hoods[p.hood!];
    if (p.kind === "housing") for (let i = 0; i < 3; i++) buildHouse(w, rng, h, null, rng.pick(["cottage", "house", "villa"] as const));
    else if (p.kind === "road") {
      const x = [20, 35, 65, 80][h.lanes.length % 4];
      const lane = { x1: x, y1: 24, x2: x, y2: 92, name: `${rng.pick(PLACE_A)} Lane` };
      h.lanes.push(lane); h.roads.push(lane);
    }
    else { const n = h.spaces.length - 4; h.spaces.push({ name: `${rng.pick(PLACE_A)} ${p.kind === "park" ? "Park" : "Square"}`, kind: p.kind, icon: p.kind === "park" ? rng.pick(["🌳", "🌷", "🍄"]) : rng.pick(["🎪", "🎡", "🎠"]), x: 2 + (n % 8) * 12.2, y: 100 + Math.floor(n / 8) * 11, w: 11, h: 9 }); }
    log(w, "construction", `Finished: ${p.title.toLowerCase()}.`, p.builders, h.id);
  }
}
