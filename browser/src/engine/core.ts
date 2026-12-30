// Shared helpers. Every change to coins, population or legal status goes through here.
import type { Rng } from "@/lib/rng";
import { generateCharacter, generateRooms, starterFurniture, BACKYARD_THEMES, animalPersonality, type CharacterSeed } from "@/lib/world/generator";
import { ANIMAL_TYPES, PET_NAMES, inventName, type JobKind, JOB_DEFS } from "@/lib/world/content";
import { type HoodTemplate, inventNeighbourhood, randomStreetPoint, roadsFor, starterSpaces } from "@/lib/world/neighbourhoods";
import type { Animal, Char, Conv, Hood, House, RelKind, World } from "./types";
import type { HouseSize } from "./catalog";

export const MAX_POPULATION = 10_000;
export const STARTING_RESIDENTS = 50;
export const MAP_LOTS = 60; // lots per district page of the map

export const uid = (w: World, prefix: string) => `${prefix}${(w.nextId++).toString(36)}`;
export const allChars = (w: World) => Object.values(w.chars);
export const alive = (w: World) => allChars(w).filter((c) => c.status !== "deceased");
export const activeAdults = (w: World) => allChars(w).filter((c) => c.status === "active" && c.life_stage === "adult");
export const officers = (w: World) => activeAdults(w).filter((c) => c.job === "police_officer");
export const population = (w: World, hood: string) => allChars(w).reduce((n, c) => n + (c.hood === hood && c.status !== "deceased" ? 1 : 0), 0);
export const nameOf = (w: World, id: string) => (id === "me" ? w.me.name : id === "narrator" ? "Narrator" : w.chars[id]?.name ?? "Someone");
export const jobTitle = (k: JobKind | null) => JOB_DEFS.find((j) => j.kind === k)?.title ?? "No job";
export const takenNames = (w: World) => new Set(allChars(w).map((c) => c.name.toLowerCase()));

export function log(w: World, kind: string, text: string, who: string[] = [], hood: string | null = null) {
  w.log.push({ id: w.nextId++, tick: w.tick, at: Date.now(), kind, text, who, hood });
  if (w.log.length > 800) w.log.splice(0, w.log.length - 600);
  if (kind !== "chat") for (const id of who) {
    const c = w.chars[id];
    if (c) { c.history.push({ tick: w.tick, text }); if (c.history.length > 40) c.history.shift(); }
  }
}

/** The only way coins move. Balances can never go below zero. */
export function moveCoins(w: World, who: string, amount: number, kind: string, reason: string): boolean {
  const holder = who === "me" ? w.me : w.chars[who];
  if (!holder || !Number.isFinite(amount) || holder.coins + amount < 0) return false;
  holder.coins += amount;
  w.tx.push({ id: uid(w, "t"), who, amount, kind, reason, tick: w.tick });
  // Keep the landlord's own history far longer than the residents'.
  if (w.tx.length > 1500) {
    const mine = w.tx.filter((t) => t.who === "me").slice(-500);
    w.tx = [...mine, ...w.tx.filter((t) => t.who !== "me").slice(-500)].sort((a, b) => a.tick - b.tick);
  }
  return true;
}

export function relate(w: World, a: string, b: string, kind: RelKind, strength: number, back: RelKind = kind) {
  if (a === b || !w.chars[a] || !w.chars[b]) return;
  const s = Math.max(-100, Math.min(100, Math.round(strength)));
  w.chars[a].rels[b] = { kind, strength: s };
  w.chars[b].rels[a] = { kind: back, strength: s };
}
export const isFamily = (k: RelKind) => k === "parent" || k === "child" || k === "sibling" || k === "partner";
export function warm(w: World, a: string, b: string, delta: number) {
  const r = w.chars[a]?.rels[b];
  if (!r) { if (delta !== 0) relate(w, a, b, delta > 0 ? "friend" : "rival", delta * 5); return; }
  const s = r.strength + delta;
  if (isFamily(r.kind)) return relate(w, a, b, r.kind, s, w.chars[b].rels[a].kind);
  relate(w, a, b, s >= 75 ? "best_friend" : s >= 5 ? (r.kind === "teammate" ? "teammate" : "friend") : s <= -15 ? "rival" : r.kind, s);
}

const EXTERIORS = ["#fef3c7", "#fee2e2", "#e0f2fe", "#ede9fe", "#dcfce7", "#ffedd5", "#fce7f3", "#f5f5f4"];
export function buildHouse(w: World, rng: Rng, hood: Hood, owner: Char | null, size: HouseSize, mine = false): House {
  const rooms = generateRooms(rng, size);
  const id = uid(w, "h");
  const house: House = {
    id, name: owner ? `${owner.name}'s ${rng.pick(hood.houseStyles)}` : mine ? `${w.me.name}'s ${size}` : `Vacant ${rng.pick(hood.houseStyles)}`,
    hood: hood.id, lot: hood.lots++, size, style: rng.pick(hood.houseStyles), owner: owner?.id ?? null, mine,
    wall: rng.pick(EXTERIORS), roof: rng.chance(0.6) ? hood.palette.roof : rng.pick(["#b45309", "#7c3aed", "#0f766e", "#be123c", "#334155"]), door: rng.pick(["#7c2d12", "#1e3a8a", "#14532d", "#701a75"]),
    rooms, yard: { theme: rng.pick(BACKYARD_THEMES), width: size === "mansion" ? 14 : 10, height: 7 },
    items: starterFurniture(rng, rooms).map((i) => ({ ...i, id: uid(w, "i"), rotation: 0 })),
  };
  w.houses[id] = house;
  hood.roads = [...roadsFor(Math.min(hood.lots, MAP_LOTS)), ...hood.lanes];
  return house;
}

/** Adds a resident. The caller must have checked capacity through `hoodWithSpace`. */
export function addChar(w: World, rng: Rng, seed: CharacterSeed, hood: Hood, houseId?: string): Char {
  const g = generateCharacter(rng, seed);
  const p = randomStreetPoint(rng, Math.min(hood.lots || 1, MAP_LOTS));
  const c: Char = {
    ...g, faction: seed.isVillain ? "villainous" : "good", id: uid(w, "c"), legal_status: "clear", status: "active", saved_outfit: null, prisoner_badge: null,
    hood: hood.id, at: hood.id, house: "", visiting: null, yard: false, x: p.x, y: p.y, tx: p.x, ty: p.y, activity: "settling in",
    enabled: true, job: null, decor: [], rels: {}, parents: [], born: w.tick, history: [],
  };
  w.chars[c.id] = c;
  c.house = houseId ?? buildHouse(w, rng, hood, c, rng.pick(["cottage", "house", "house", "villa"] as const)).id;
  return c;
}

/** Finds room for a newcomer: their preferred neighbourhood, another one, or a brand-new one. */
export function hoodWithSpace(w: World, rng: Rng, preferred: string | null, need = 1, not?: string): Hood {
  const fits = (h: Hood | undefined) => h && h.id !== not && population(w, h.id) + need <= MAX_POPULATION;
  const first = preferred ? w.hoods[preferred] : undefined;
  if (first && fits(first)) return first;
  const others = Object.values(w.hoods).filter(fits).filter((h) => h.status !== "occupied");
  if (others.length) return rng.pick(others);
  const hood = createHood(w, rng, inventNeighbourhood(rng, new Set(Object.values(w.hoods).map((h) => h.name.toLowerCase()))), null);
  log(w, "neighbourhood", `Every neighbourhood was full, so ${hood.name} was founded.`, [], hood.id);
  return hood;
}

/** Creates a neighbourhood with 50 residents (or the seeds supplied). */
export function createHood(w: World, rng: Rng, t: HoodTemplate, inventedBy: string | null, seeds?: CharacterSeed[], names?: Set<string>, makeName?: (names: Set<string>) => string): Hood {
  const { spaces: _unused, ...rest } = t;
  void _unused;
  const hood: Hood = { ...rest, id: uid(w, "n"), spaces: starterSpaces(t), roads: [], lanes: [], lots: 0, status: "normal", damage: 0, controlledBy: null, inventedBy, born: w.tick };
  w.hoods[hood.id] = hood;
  const taken = names ?? takenNames(w);
  const list = seeds ? [...seeds] : [];
  while (list.length < STARTING_RESIDENTS) {
    const k = list.length;
    list.push({ name: makeName ? makeName(taken) : newName(rng, taken), lifeStage: k % 10 === 7 ? "child" : k % 13 === 5 ? "baby" : "adult" });
  }
  const adults: Char[] = list.filter((s) => (s.lifeStage ?? "adult") === "adult").map((s) => addChar(w, rng, s, hood));
  // Some neighbours are already couples; children live with a family.
  const singles = rng.shuffle(adults.filter((a) => !a.is_villainous));
  const couples: [Char, Char][] = [];
  for (let i = 0; i + 1 < singles.length && couples.length < 8; i += 2) { relate(w, singles[i].id, singles[i + 1].id, "partner", rng.int(60, 95)); couples.push([singles[i], singles[i + 1]]); }
  for (const s of list.filter((x) => x.lifeStage === "child" || x.lifeStage === "baby")) {
    const pair = rng.pick(couples);
    addToFamily(w, addChar(w, rng, { ...s, generation: 2 }, hood, pair[0].house), pair);
  }
  for (const a of adults) for (const b of rng.pickN(adults, 3)) if (a.id !== b.id && !a.rels[b.id]) {
    const s = rng.chance(0.15) ? rng.int(-60, -20) : rng.int(10, 75);
    relate(w, a.id, b.id, s < 0 ? "rival" : s > 70 ? "best_friend" : "friend", s);
  }
  for (let i = 0; i < 3; i++) buildHouse(w, rng, hood, null, rng.pick(["cottage", "house", "villa"] as const));
  for (let i = 0; i < 6; i++) addAnimal(w, rng, hood, i < 4 ? "wild" : "park");
  return hood;
}

export function addToFamily(w: World, child: Char, parents: Char[]) {
  child.parents = parents.map((p) => p.id);
  for (const p of parents) {
    for (const o of Object.entries(p.rels)) if (o[1].kind === "child" && o[0] !== child.id) relate(w, child.id, o[0], "sibling", 60);
    relate(w, p.id, child.id, "child", 90, "parent"); // to the parent, this AI is their child
  }
}

export const newName = (rng: Rng, taken: Set<string>) => inventName(rng, taken);

export function addAnimal(w: World, rng: Rng, hood: Hood, habitat: "wild" | "park", parent?: Animal): Animal {
  const t = parent ?? rng.pick(ANIMAL_TYPES[hood.animalKey] ?? ANIMAL_TYPES.default);
  const p = randomStreetPoint(rng, Math.min(hood.lots || 10, MAP_LOTS));
  const a: Animal = {
    id: uid(w, "a"), name: rng.pick(PET_NAMES), species: t.species, emoji: t.emoji, personality: animalPersonality(rng), hood: hood.id, habitat,
    owner: null, stage: parent ? "baby" : "adult", age: parent ? 0 : rng.int(40, 300), x: p.x, y: p.y, parent: parent?.id ?? null, doing: "exploring",
  };
  w.animals[a.id] = a;
  return a;
}

/** Moving home frees a space in the old neighbourhood; the cap on the new one is always checked. */
export function moveHome(w: World, rng: Rng, c: Char, to: Hood): boolean {
  if (c.hood === to.id || population(w, to.id) >= MAX_POPULATION) return false;
  const old = w.houses[c.house];
  if (old?.owner === c.id) {
    const heir = allChars(w).find((o) => o.id !== c.id && o.house === old.id && o.status !== "deceased");
    old.owner = heir?.id ?? null;
    old.name = heir ? `${heir.name}'s ${old.style}` : `Vacant ${old.style}`;
  }
  const vacant = Object.values(w.houses).find((h) => h.hood === to.id && !h.owner && !h.mine);
  if (vacant) { vacant.owner = c.id; vacant.name = `${c.name}'s ${vacant.style}`; }
  c.house = vacant?.id ?? buildHouse(w, rng, to, c, "house").id;
  c.hood = to.id; c.at = to.id; c.visiting = null;
  return true;
}

export function openConv(w: World, c: Pick<Conv, "kind" | "title" | "members" | "mine"> & Partial<Conv>): Conv {
  const conv: Conv = { id: uid(w, "v"), archived: false, hood: null, place: "", msgs: [], unread: 0, updated: Date.now(), live: false, ...c };
  w.convs.unshift(conv);
  // Autonomous chats are trimmed; anything the landlord joined, or that involves an archived AI, is kept.
  const auto = w.convs.filter((v) => !v.mine && !v.members.some((m) => w.chars[m]?.status === "deceased"));
  if (auto.length > 250) { const drop = new Set(auto.slice(200).map((v) => v.id)); w.convs = w.convs.filter((v) => !drop.has(v.id)); }
  return conv;
}
export function say(w: World, conv: Conv, from: string, text: string, unread = false) {
  conv.msgs.push({ id: uid(w, "m"), from, text: text.slice(0, 1000), tick: w.tick, at: Date.now() });
  if (conv.msgs.length > 400) conv.msgs.splice(0, conv.msgs.length - 400);
  conv.updated = Date.now();
  if (unread) conv.unread++;
}
