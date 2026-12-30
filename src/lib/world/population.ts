import "server-only";
import type { Rng } from "@/lib/rng";
import { type Db, insertMany, isRuleError, logActivity, must } from "@/lib/sim/db";
import { ANIMAL_TYPES, PET_NAMES, PET_TYPES, inventName } from "./content";
import {
  BACKYARD_THEMES, animalPersonality, generateCharacter, generateRooms, starterFurniture, type CharacterSeed,
} from "./generator";
import {
  type HoodTemplate, inventNeighbourhood, lotPosition, roadsFor, starterSpaces,
} from "./neighbourhoods";

export const STARTING_RESIDENTS = 50;
export const MAX_POPULATION = 10_000;

export async function takenNames(db: Db, universeId: string): Promise<Set<string>> {
  const rows = must(await db.from("characters").select("name").eq("universe_id", universeId), "names") as { name: string }[];
  return new Set(rows.map((r) => r.name.toLowerCase()));
}

/** Next free lot index in a neighbourhood (houses + lot-based public spaces). */
export async function nextLotIndex(db: Db, hoodId: string): Promise<number> {
  const { count } = await db.from("houses").select("id", { count: "exact", head: true }).eq("neighbourhood_id", hoodId);
  const hood = must(await db.from("neighbourhoods").select("public_spaces").eq("id", hoodId).single(), "hood") as { public_spaces: { lot?: number }[] };
  const extraLots = hood.public_spaces.filter((s) => typeof s.lot === "number").length;
  return (count ?? 0) + extraLots;
}

type CreateHoodOptions = {
  universeId: string;
  template: HoodTemplate;
  seeds: CharacterSeed[];
  rng: Rng;
  tick: number;
  inventedBy?: string | null;
};

/**
 * Create a neighbourhood with its residents, their homes, backyards,
 * starter furniture, a few families, local wildlife and pets.
 */
export async function createNeighbourhood(db: Db, opts: CreateHoodOptions) {
  const { universeId, template, seeds, rng, tick } = opts;
  if (seeds.length > MAX_POPULATION) throw new Error("Too many residents for one neighbourhood");

  const hood = must(
    await db.from("neighbourhoods").insert({
      universe_id: universeId, name: template.name, kind: template.kind, description: template.description,
      architecture: template.architecture, climate: template.climate, wildlife: template.wildlife,
      public_spaces: starterSpaces(template), palette: template.palette, max_population: MAX_POPULATION,
      invented_by: opts.inventedBy ?? null, map_seed: rng.int(1, 1_000_000),
    }).select("id, name").single(),
    "create neighbourhood",
  ) as { id: string; name: string };

  // Decide who is a child of whom before inserting, so children share their parents' home.
  const adults = seeds.filter((s) => (s.lifeStage ?? "adult") === "adult");
  const kids = seeds.filter((s) => s.lifeStage && s.lifeStage !== "adult");

  const houseRows: Record<string, unknown>[] = [];
  const charRows: Record<string, unknown>[] = [];
  const furniture: Record<string, unknown>[] = [];
  const backyards: Record<string, unknown>[] = [];
  const ownerPairs: { house: string; owner: string }[] = [];
  const adultIds: string[] = [];

  adults.forEach((seed, i) => {
    const id = crypto.randomUUID();
    const houseId = crypto.randomUUID();
    const size = seed.isFounder && rng.chance(0.3) ? "villa" : rng.pick(["cottage", "house", "house"] as const);
    const rooms = generateRooms(rng, size);
    const pos = lotPosition(i);
    houseRows.push({
      id: houseId, universe_id: universeId, neighbourhood_id: hood.id, name: `${seed.name}'s ${rng.pick(template.houseStyles)}`,
      style: rng.pick(template.houseStyles), size, lot_x: pos.x, lot_y: pos.y, rooms,
      exterior: { wall: rng.pick(["#fde68a", "#bfdbfe", "#fecaca", "#ddd6fe", "#bbf7d0", "#f5f5f4", "#fed7aa"]), roof: template.palette.roof, door: rng.pick(["#7c2d12", "#1e3a8a", "#065f46", "#701a75"]) },
    });
    backyards.push({ universe_id: universeId, house_id: houseId, theme: rng.pick(BACKYARD_THEMES), features: [] });
    starterFurniture(rng, rooms).forEach((f) => furniture.push({ ...f, universe_id: universeId, house_id: houseId }));
    charRows.push({
      id, universe_id: universeId, ...generateCharacter(rng, seed), neighbourhood_id: hood.id, house_id: houseId,
      x: pos.x + 4, y: pos.y + 4, target_x: pos.x + 4, target_y: pos.y + 4, born_tick: tick,
    });
    ownerPairs.push({ house: houseId, owner: id });
    adultIds.push(id);
  });

  // Families: pair up adults and attach the child seeds to them.
  const families: Record<string, unknown>[] = [];
  const familyMembers: Record<string, unknown>[] = [];
  const births: Record<string, unknown>[] = [];
  const relationships = new Map<string, Record<string, unknown>>();
  const relate = (a: string, b: string, kind: string, strength: number) => {
    const [x, y] = a < b ? [a, b] : [b, a];
    if (x === y || relationships.has(`${x}:${y}`)) return;
    relationships.set(`${x}:${y}`, { universe_id: universeId, a_id: x, b_id: y, kind, strength });
  };

  const parentPool = rng.shuffle(charRows.filter((c) => !(c as { is_villainous: boolean }).is_villainous).map((c) => c.id as string));
  kids.forEach((seed, k) => {
    const p1 = parentPool[(k * 2) % parentPool.length];
    const p2 = parentPool[(k * 2 + 1) % parentPool.length];
    if (!p1) return;
    const parent = charRows.find((c) => c.id === p1)!;
    let fam = families.find((f) => (f as { parents: string[] }).parents?.includes(p1));
    if (!fam) {
      fam = { id: crypto.randomUUID(), universe_id: universeId, name: `House of ${parent.name}`, founded_tick: tick, parents: [p1, p2] };
      families.push(fam);
      familyMembers.push({ family_id: fam.id, character_id: p1, universe_id: universeId, role: "parent" });
      if (p2 && p2 !== p1) familyMembers.push({ family_id: fam.id, character_id: p2, universe_id: universeId, role: "parent" });
      if (p2 && p2 !== p1) relate(p1, p2, "partner", 80);
    }
    const id = crypto.randomUUID();
    charRows.push({
      id, universe_id: universeId, ...generateCharacter(rng, { ...seed, generation: 2 }), neighbourhood_id: hood.id,
      house_id: parent.house_id, x: parent.x, y: parent.y, target_x: parent.x, target_y: parent.y, born_tick: tick,
    });
    familyMembers.push({ family_id: fam.id, character_id: id, universe_id: universeId, role: "child" });
    births.push({ universe_id: universeId, child_id: id, parent1_id: p1, parent2_id: p2 !== p1 ? p2 : null, family_id: fam.id, neighbourhood_id: hood.id, generation: 2, tick });
  });

  await insertMany(db, "houses", houseRows, "houses");
  await insertMany(db, "characters", charRows, "characters", 100);
  must(await db.rpc("link_house_owners", { p_universe: universeId, p_pairs: ownerPairs }), "link owners");
  await insertMany(db, "backyards", backyards, "backyards");
  await insertMany(db, "placed_items", furniture, "furniture", 400);
  await insertMany(db, "families", families.map((f) => { const { parents, ...row } = f; void parents; return row; }), "families");
  await insertMany(db, "family_members", familyMembers, "family members");
  await insertMany(db, "births", births, "births");

  // Neighbours, friends and rivals.
  for (let i = 0; i < adultIds.length; i++) {
    relate(adultIds[i], adultIds[(i + 1) % adultIds.length], "neighbour", rng.int(5, 30));
    for (let k = 0; k < 2; k++) {
      const other = rng.pick(adultIds);
      const roll = rng.next();
      relate(adultIds[i], other, roll < 0.6 ? "friend" : roll < 0.75 ? "best_friend" : roll < 0.9 ? "acquaintance" : "rival", roll < 0.9 ? rng.int(20, 80) : rng.int(-60, -10));
    }
  }
  await insertMany(db, "relationships", [...relationships.values()], "relationships");

  must(await db.from("neighbourhoods").update({ roads: roadsFor(adults.length) }).eq("id", hood.id), "roads");

  await seedAnimals(db, universeId, hood.id, template, adultIds, charRows, rng);
  await logActivity(db, universeId, tick, "neighbourhood", `${hood.name} was founded with ${charRows.length} residents.`, [], hood.id);
  return { hoodId: hood.id, characterIds: charRows.map((c) => c.id as string), adultIds };
}

async function seedAnimals(db: Db, universeId: string, hoodId: string, template: HoodTemplate, adultIds: string[], charRows: Record<string, unknown>[], rng: Rng) {
  const habitats = must(await db.from("habitats").insert([
    { universe_id: universeId, neighbourhood_id: hoodId, name: `${template.name} Wilds`, kind: "wild", capacity: 60 },
    { universe_id: universeId, neighbourhood_id: hoodId, name: `${template.name} Animal Park`, kind: "park", capacity: 30 },
    { universe_id: universeId, neighbourhood_id: hoodId, name: `${template.name} Pet Shelter`, kind: "shelter", capacity: 20 },
  ]).select("id, kind"), "habitats") as { id: string; kind: string }[];
  const wild = habitats.find((h) => h.kind === "wild")!.id;
  const park = habitats.find((h) => h.kind === "park")!.id;
  const shelter = habitats.find((h) => h.kind === "shelter")!.id;
  const local = ANIMAL_TYPES[template.animalKey] ?? ANIMAL_TYPES.default;
  const animals: Record<string, unknown>[] = [];
  for (let i = 0; i < 8; i++) {
    const t = rng.pick(local);
    animals.push({ universe_id: universeId, species: t.species, emoji: t.emoji, personality: animalPersonality(rng), neighbourhood_id: hoodId,
      habitat_id: i < 5 ? wild : park, life_stage: rng.chance(0.2) ? "baby" : "adult", age_ticks: rng.int(0, 200),
      name: i >= 5 ? rng.pick(PET_NAMES) : null, x: rng.float(5, 95), y: rng.float(5, 20), activity: rng.pick(["grazing", "napping", "exploring", "playing"]) });
  }
  for (let i = 0; i < 3; i++) {
    const owner = charRows.find((c) => c.id === rng.pick(adultIds))!;
    const t = rng.pick(PET_TYPES);
    animals.push({ universe_id: universeId, species: t.species, emoji: t.emoji, name: rng.pick(PET_NAMES), personality: animalPersonality(rng),
      is_pet: true, owner_character_id: owner.id, home_house_id: owner.house_id, neighbourhood_id: hoodId, x: owner.x, y: owner.y, activity: "following its owner" });
  }
  for (let i = 0; i < 2; i++) {
    const t = rng.pick(PET_TYPES);
    animals.push({ universe_id: universeId, species: t.species, emoji: t.emoji, name: rng.pick(PET_NAMES), personality: animalPersonality(rng),
      is_pet: true, adoptable: true, habitat_id: shelter, neighbourhood_id: hoodId, activity: "waiting for a family" });
  }
  await insertMany(db, "animals", animals, "animals");
}

/** Build a home + backyard for a character in their neighbourhood. */
export async function buildHouseFor(db: Db, universeId: string, hoodId: string, character: { id: string; name: string }, rng: Rng, size: "cottage" | "house" | "villa" | "mansion" = "house") {
  const hood = must(await db.from("neighbourhoods").select("palette, architecture").eq("id", hoodId).single(), "hood") as { palette: { roof: string }; architecture: string };
  const idx = await nextLotIndex(db, hoodId);
  const pos = lotPosition(idx);
  const rooms = generateRooms(rng, size);
  const house = must(await db.from("houses").insert({
    universe_id: universeId, neighbourhood_id: hoodId, owner_character_id: character.id, name: `${character.name}'s Home`,
    style: hood.architecture.split(/[,.]/)[0].slice(0, 40), size, lot_x: pos.x, lot_y: pos.y, rooms,
    exterior: { wall: rng.pick(["#fde68a", "#bfdbfe", "#fecaca", "#ddd6fe", "#bbf7d0"]), roof: hood.palette.roof, door: "#7c2d12" },
  }).select("id").single(), "house") as { id: string };
  must(await db.from("backyards").insert({ universe_id: universeId, house_id: house.id, theme: rng.pick(BACKYARD_THEMES) }), "backyard");
  await insertMany(db, "placed_items", starterFurniture(rng, rooms).map((f) => ({ ...f, universe_id: universeId, house_id: house.id })), "furniture");
  must(await db.from("characters").update({ house_id: house.id, x: pos.x + 4, y: pos.y + 4 }).eq("id", character.id), "assign house");
  must(await db.from("neighbourhoods").update({ roads: roadsFor(idx + 1) }).eq("id", hoodId), "roads");
  return { houseId: house.id, ...pos };
}

/**
 * Find a neighbourhood with room for `needed` newcomers. If every
 * neighbourhood is full, a builder-style original neighbourhood is
 * created (with its own 50 starting residents) and returned.
 */
export async function neighbourhoodWithRoom(db: Db, universeId: string, preferred: string | null, rng: Rng, tick: number, needed = 1): Promise<{ hoodId: string; created: boolean }> {
  const found = must(await db.rpc("find_neighbourhood_with_room", { p_universe: universeId, p_preferred: preferred, p_needed: needed }), "find hood") as string | null;
  if (found) return { hoodId: found, created: false };
  const created = await createOriginalNeighbourhood(db, universeId, rng, tick, null);
  return { hoodId: created.hoodId, created: true };
}

export async function createOriginalNeighbourhood(db: Db, universeId: string, rng: Rng, tick: number, inventedBy: string | null, template?: HoodTemplate) {
  const hoods = must(await db.from("neighbourhoods").select("name").eq("universe_id", universeId), "hood names") as { name: string }[];
  const t = template ?? inventNeighbourhood(rng, new Set(hoods.map((h) => h.name.toLowerCase())));
  const names = await takenNames(db, universeId);
  const seeds: CharacterSeed[] = Array.from({ length: STARTING_RESIDENTS }, (_, i) => ({
    name: inventName(rng, names), lifeStage: i % 12 === 11 ? "child" : "adult",
  }));
  return createNeighbourhood(db, { universeId, template: t, seeds, rng, tick, inventedBy });
}

/**
 * Insert a new character into a neighbourhood, retrying elsewhere if a
 * concurrent birth/move filled it first (the database trigger is the
 * final authority on the 10,000 cap).
 */
export async function insertResident(db: Db, universeId: string, row: Record<string, unknown>, preferred: string | null, rng: Rng, tick: number) {
  let hoodPref = preferred;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { hoodId } = await neighbourhoodWithRoom(db, universeId, hoodPref, rng, tick);
    const res = await db.from("characters").insert({ ...row, neighbourhood_id: hoodId }).select("id, name, neighbourhood_id").single();
    if (!res.error) return { ...(res.data as { id: string; name: string; neighbourhood_id: string }), redirected: hoodId !== preferred };
    if (!isRuleError(new Error(res.error.message), "NEIGHBOURHOOD_FULL")) throw new Error(`insert resident: ${res.error.message}`);
    hoodPref = null;
  }
  throw new Error("Could not place resident after several attempts");
}
