import "server-only";
import { aiInventNeighbourhood, reserveAiCall } from "@/lib/ai/claude";
import { LIFE_STAGE_TICKS } from "@/lib/types";
import { ANIMAL_PERSONALITIES, JOB_AFFINITY, PET_NAMES, inventName, type CategoryId } from "@/lib/world/content";
import { generateCharacter, inheritAppearance } from "@/lib/world/generator";
import { lotPosition, roadsFor, type HoodTemplate, inventNeighbourhood } from "@/lib/world/neighbourhoods";
import { buildHouseFor, createOriginalNeighbourhood, insertResident, nextLotIndex, takenNames } from "@/lib/world/population";
import { isRuleError, must } from "./db";
import { activeAdults, type SimChar, type TickCtx } from "./context";

// ---------------------------------------------------------------------------
// Growth & births
// ---------------------------------------------------------------------------
export async function growth(ctx: TickCtx) {
  const promoted = must(await ctx.db.rpc("advance_ages", {
    p_universe: ctx.universeId, p_child_at: LIFE_STAGE_TICKS.childAt, p_adult_at: LIFE_STAGE_TICKS.adultAt,
  }), "advance ages") as { id: string; new_stage: string }[];
  for (const p of promoted.slice(0, 10)) {
    const c = ctx.byId.get(p.id);
    if (!c) continue;
    if (p.new_stage === "child") {
      await ctx.log("growth", `${c.name} grew from a baby into a child.`, [c.id], c.neighbourhood_id);
    } else if (p.new_stage === "adult" && c.neighbourhood_id) {
      await buildHouseFor(ctx.db, ctx.universeId, c.neighbourhood_id, c, ctx.rng, "cottage");
      await ctx.log("growth", `${c.name} grew up and moved into a home of their own.`, [c.id], c.neighbourhood_id);
    }
  }
}

export async function births(ctx: TickCtx) {
  const { rng, db, universeId } = ctx;
  if (!rng.chance(0.06)) return;
  const partners = must(await db.from("relationships").select("a_id, b_id").eq("universe_id", universeId).eq("kind", "partner").limit(60), "partners") as { a_id: string; b_id: string }[];
  const eligible = partners.map((p) => [ctx.byId.get(p.a_id), ctx.byId.get(p.b_id)] as const)
    .filter(([a, b]) => a && b && a.status === "active" && b.status === "active" && a.life_stage === "adult" && b.life_stage === "adult") as [SimChar, SimChar][];
  let parents: [SimChar, SimChar | null] | null = null;
  if (eligible.length && rng.chance(0.75)) parents = rng.pick(eligible);
  else {
    const singles = activeAdults(ctx).filter((c) => ["caring", "romantic", "cheerful"].includes(c.category_id));
    if (singles.length) parents = [rng.pick(singles), null];
  }
  if (!parents) {
    // New partnerships form between close friends.
    const close = must(await db.from("relationships").select("id, a_id, b_id").eq("universe_id", universeId).eq("kind", "best_friend").limit(20), "close") as { id: string; a_id: string; b_id: string }[];
    const pick = close.length ? rng.pick(close) : null;
    if (pick) {
      await db.from("relationships").update({ kind: "partner", strength: 90 }).eq("id", pick.id);
      await ctx.log("relationship", `${ctx.byId.get(pick.a_id)?.name} and ${ctx.byId.get(pick.b_id)?.name} became partners.`, [pick.a_id, pick.b_id]);
    }
    return;
  }
  const [p1, p2] = parents;
  const names = await takenNames(db, universeId);
  const name = inventName(rng, names);
  const base = generateCharacter(rng, { name, lifeStage: "baby", generation: Math.max(p1.generation, p2?.generation ?? 1) + 1, category: (p2 && rng.chance(0.5) ? p2 : p1).category_id === "villainous" ? "mischievous" : ((rng.chance(0.5) ? p1 : p2 ?? p1).category_id as CategoryId) });
  base.appearance = inheritAppearance(rng, p1.appearance as never, (p2?.appearance as never) ?? null, base.category_id as CategoryId);

  // The DB trigger enforces the cap; insertResident redirects if the parents' neighbourhood is full.
  const child = await insertResident(db, universeId, {
    universe_id: universeId, ...base, house_id: p1.house_id, x: p1.x, y: p1.y, target_x: p1.x, target_y: p1.y, born_tick: ctx.tick,
  }, p1.neighbourhood_id, rng, ctx.tick);
  if (child.redirected) {
    await buildHouseFor(db, universeId, child.neighbourhood_id, child, rng, "cottage");
  }

  // Family + birth record.
  const fm = must(await db.from("family_members").select("family_id").eq("character_id", p1.id).eq("role", "parent").limit(1), "family") as { family_id: string }[];
  let familyId = fm[0]?.family_id;
  if (!familyId) {
    const fam = must(await db.from("families").insert({ universe_id: universeId, name: `House of ${p1.name}`, founded_tick: ctx.tick }).select("id").single(), "new family") as { id: string };
    familyId = fam.id;
    const rows = [{ family_id: familyId, character_id: p1.id, universe_id: universeId, role: "parent" }];
    if (p2) rows.push({ family_id: familyId, character_id: p2.id, universe_id: universeId, role: "parent" });
    await db.from("family_members").upsert(rows, { onConflict: "family_id,character_id", ignoreDuplicates: true });
  }
  must(await db.from("family_members").insert({ family_id: familyId, character_id: child.id, universe_id: universeId, role: "child" }), "child member");
  must(await db.from("births").insert({
    universe_id: universeId, child_id: child.id, parent1_id: p1.id, parent2_id: p2?.id ?? null, family_id: familyId,
    neighbourhood_id: child.neighbourhood_id, generation: base.generation, tick: ctx.tick,
  }), "birth");
  const where = ctx.hoodById.get(child.neighbourhood_id)?.name ?? "a brand-new neighbourhood";
  await ctx.log("birth", `${p1.name}${p2 ? ` and ${p2.name}` : ""} welcomed baby ${name} (generation ${base.generation})` +
    (child.redirected ? ` — ${ctx.hoodById.get(p1.neighbourhood_id ?? "")?.name ?? "their neighbourhood"} was full, so ${name} was placed in ${where}.` : "."),
    [child.id, p1.id, ...(p2 ? [p2.id] : [])], child.neighbourhood_id);
}

/** An adult moves to another neighbourhood (frees space in the old one). */
export async function moves(ctx: TickCtx) {
  const { rng, db, universeId } = ctx;
  if (!rng.chance(0.03)) return;
  const busy = new Set(must(await db.from("work_sentences").select("worker_id").eq("universe_id", universeId).eq("status", "active"), "busy").map((w: { worker_id: string }) => w.worker_id));
  const mover = rng.pick(activeAdults(ctx).filter((c) => !busy.has(c.id) && c.neighbourhood_id));
  if (!mover) return;
  const targets = ctx.hoods.filter((h) => h.id !== mover.neighbourhood_id && h.population < h.max_population);
  if (!targets.length) return;
  const to = rng.pick(targets);
  const from = ctx.hoodById.get(mover.neighbourhood_id!);
  const res = await db.from("characters").update({ neighbourhood_id: to.id }).eq("id", mover.id);
  if (res.error) {
    if (isRuleError(new Error(res.error.message), "NEIGHBOURHOOD_FULL")) return; // filled concurrently
    throw new Error(res.error.message);
  }
  if (mover.house_id) await db.from("houses").update({ owner_character_id: null, name: "Vacant home" }).eq("id", mover.house_id);
  await buildHouseFor(db, universeId, to.id, mover, rng);
  await ctx.log("move", `${mover.name} moved from ${from?.name} to ${to.name}, freeing a home in ${from?.name}.`, [mover.id], to.id);
}

// ---------------------------------------------------------------------------
// Animals
// ---------------------------------------------------------------------------
export async function animals(ctx: TickCtx) {
  const { rng, db, universeId } = ctx;
  const list = must(await db.from("animals").select("id, species, emoji, name, is_pet, adoptable, owner_character_id, life_stage, habitat_id, neighbourhood_id, x, y")
    .eq("universe_id", universeId).limit(600), "animals") as { id: string; species: string; emoji: string; name: string | null; is_pet: boolean; adoptable: boolean; owner_character_id: string | null; life_stage: string; habitat_id: string | null; neighbourhood_id: string | null; x: number | null; y: number | null }[];
  const moving = rng.pickN(list.filter((a) => !a.adoptable), 25).map((a) => {
    const owner = a.owner_character_id ? ctx.byId.get(a.owner_character_id) : null;
    const base = owner?.target_x != null ? { x: owner.target_x + rng.float(-1.5, 1.5), y: (owner.target_y ?? 0) + rng.float(-1.5, 1.5) } : { x: rng.float(3, 97), y: rng.float(4, 22) };
    return { id: a.id, x: Math.max(0, base.x), y: Math.max(0, base.y), activity: owner ? `following ${owner.name}` : rng.pick(["grazing", "napping", "exploring", "playing", "sunbathing", "foraging"]) };
  });
  if (moving.length) await db.rpc("bulk_move_animals", { p_universe: universeId, p_moves: moving });

  if (rng.chance(0.04)) {
    const parent = rng.pick(list.filter((a) => !a.is_pet && a.life_stage === "adult" && a.habitat_id));
    if (parent) {
      const { count } = await db.from("animals").select("id", { count: "exact", head: true }).eq("habitat_id", parent.habitat_id!);
      const hab = must(await db.from("habitats").select("capacity, name").eq("id", parent.habitat_id!).single(), "habitat") as { capacity: number; name: string };
      if ((count ?? 0) < hab.capacity) {
        await db.from("animals").insert({ universe_id: universeId, species: parent.species, emoji: parent.emoji, personality: rng.pick(ANIMAL_PERSONALITIES), life_stage: "baby", age_ticks: 0,
          parent_id: parent.id, habitat_id: parent.habitat_id, neighbourhood_id: parent.neighbourhood_id, x: parent.x, y: parent.y, activity: "wobbling after its parent" });
        await ctx.log("animal", `A baby ${parent.species.toLowerCase()} was born in ${hab.name}.`, [], parent.neighbourhood_id);
      }
    }
  }
  if (rng.chance(0.03)) {
    const pet = rng.pick(list.filter((a) => a.adoptable));
    const adopter = rng.pick(activeAdults(ctx).filter((c) => c.neighbourhood_id === pet?.neighbourhood_id && ["caring", "cheerful", "romantic", "eccentric"].includes(c.category_id)));
    if (pet && adopter) {
      const name = pet.name ?? rng.pick(PET_NAMES);
      await db.from("animals").update({ adoptable: false, owner_character_id: adopter.id, home_house_id: adopter.house_id, habitat_id: null, name, activity: "settling into a new home" }).eq("id", pet.id);
      await ctx.log("animal", `${adopter.name} adopted ${name} the ${pet.species.toLowerCase()} from the shelter.`, [adopter.id], adopter.neighbourhood_id);
    }
  }
}

// ---------------------------------------------------------------------------
// Jobs & economy
// ---------------------------------------------------------------------------
export async function jobs(ctx: TickCtx) {
  const { rng, db, universeId } = ctx;
  if (ctx.tick % 20 === 0) {
    const n = must(await db.rpc("pay_salaries", { p_universe: universeId }), "payday") as number;
    if (n) await ctx.log("economy", `Payday: ${n} working AIs received their fictional-coin salaries.`);
  }
  if (!rng.chance(0.12)) return;
  const unemployed = activeAdults(ctx).filter((c) => !ctx.jobOf.has(c.id));
  const who = rng.pick(unemployed);
  if (!who) return;
  const jobRows = must(await db.from("jobs").select("id, kind, title, max_positions").eq("universe_id", universeId), "jobs") as { id: string; kind: string; title: string; max_positions: number }[];
  const counts = new Map<string, number>();
  for (const k of ctx.jobOf.values()) counts.set(k, (counts.get(k) ?? 0) + 1);
  // Keep police staffed so investigations and guard duties always have officers.
  const policeShort = (counts.get("police_officer") ?? 0) < 8 && !who.is_villainous;
  const prefs = policeShort ? ["police_officer"] : (JOB_AFFINITY[who.category_id as CategoryId] ?? ["shopkeeper"]).filter((k) => k !== "mayor");
  const job = jobRows.find((j) => prefs.includes(j.kind as never) && (counts.get(j.kind) ?? 0) < j.max_positions);
  if (!job) return;
  const ins = await db.from("employment").insert({ universe_id: universeId, job_id: job.id, character_id: who.id, assigned_by: "simulation" });
  if (!ins.error) {
    ctx.jobOf.set(who.id, job.kind);
    await ctx.log("job", `${who.name} started work as a ${job.title}.`, [who.id], who.neighbourhood_id);
  }
}

/** AIs spend fictional coins on decorations. */
export async function purchases(ctx: TickCtx) {
  const { rng, db, universeId } = ctx;
  if (!rng.chance(0.05)) return;
  const buyer = rng.pick(activeAdults(ctx).filter((c) => c.coins >= 30 && c.house_id));
  if (!buyer) return;
  const catalog = must(await db.from("decoration_catalog").select("id, name, kind, price").gt("price", 0).lte("price", buyer.coins), "catalog") as { id: string; name: string; kind: string; price: number }[];
  const item = rng.pick(catalog);
  if (!item) return;
  const res = await db.rpc("purchase_item", { p_universe: universeId, p_character: buyer.id, p_user: null, p_item: item.id });
  if (res.error) return;
  if (item.kind === "avatar_decor") {
    await db.from("owned_items").update({ equipped: true }).eq("id", res.data as string);
  } else {
    await db.from("placed_items").insert({ universe_id: universeId, house_id: buyer.house_id, area: item.kind === "backyard_decor" ? "backyard" : "room", room_index: 0, item_id: item.id, x: rng.int(0, 8), y: rng.int(0, 5) });
  }
  await ctx.log("economy", `${buyer.name} bought a ${item.name} for ${item.price} coins.`, [buyer.id], buyer.neighbourhood_id);
}

// ---------------------------------------------------------------------------
// Builder AIs & city projects
// ---------------------------------------------------------------------------
const MAX_NEIGHBOURHOODS = 30;
const PROJECT_IDEAS = [
  { kind: "road", title: (h: string) => `New boulevard through ${h}` },
  { kind: "park", title: (h: string) => `${h} pocket park` },
  { kind: "public_space", title: (h: string) => `${h} community hall` },
  { kind: "housing", title: (h: string) => `Affordable homes in ${h}` },
] as const;

export async function builders(ctx: TickCtx) {
  const { rng, db, universeId } = ctx;
  const builderIds = [...ctx.jobOf.entries()].filter(([, k]) => k === "builder").map(([id]) => id).filter((id) => ctx.byId.get(id)?.status === "active");
  const projects = must(await db.from("city_projects").select("*").eq("universe_id", universeId).in("status", ["planned", "in_progress"]).order("created_at").limit(10), "projects") as { id: string; kind: string; title: string; progress: number; status: string; neighbourhood_id: string | null; lead_character_id: string | null; details: Record<string, unknown> }[];

  for (const p of projects) {
    if (p.status === "planned") {
      const lead = p.lead_character_id ?? rng.pick(builderIds) ?? null;
      if (!lead) continue;
      await db.from("city_projects").update({ status: "in_progress", lead_character_id: lead }).eq("id", p.id);
      await ctx.log("construction", `${ctx.byId.get(lead)?.name ?? "A builder"} broke ground on "${p.title}".`, [lead], p.neighbourhood_id);
      continue;
    }
    const step = Math.max(3, Math.min(25, Math.round(builderIds.length * rng.float(0.6, 1.6))));
    const progress = Math.min(100, p.progress + step);
    await db.from("city_projects").update({ progress, ...(progress >= 100 ? { status: "completed", completed_at: new Date().toISOString() } : {}) }).eq("id", p.id);
    if (progress >= 100) await completeProject(ctx, p);
  }

  // Builder AIs propose new projects on their own.
  if (builderIds.length && rng.chance(0.05)) {
    const lead = ctx.byId.get(rng.pick(builderIds))!;
    const hood = ctx.hoodById.get(lead.neighbourhood_id ?? "") ?? rng.pick(ctx.hoods);
    const fullness = ctx.hoods.reduce((s, h) => s + h.population, 0) / ctx.hoods.reduce((s, h) => s + h.max_population, 0);
    const wantsNewHood = ctx.hoods.length < MAX_NEIGHBOURHOODS && (rng.chance(0.15) || fullness > 0.9);
    if (wantsNewHood) {
      await db.from("city_projects").insert({ universe_id: universeId, title: `${lead.name}'s dream: a brand-new neighbourhood`, kind: "new_neighbourhood", status: "in_progress", lead_character_id: lead.id });
      await ctx.log("construction", `Builder ${lead.name} began designing a completely original neighbourhood.`, [lead.id]);
    } else {
      const idea = rng.pick(PROJECT_IDEAS);
      await db.from("city_projects").insert({ universe_id: universeId, neighbourhood_id: hood.id, title: idea.title(hood.name), kind: idea.kind, status: "in_progress", lead_character_id: lead.id });
      await ctx.log("construction", `Builder ${lead.name} started "${idea.title(hood.name)}".`, [lead.id], hood.id);
    }
  }
}

async function completeProject(ctx: TickCtx, p: { id: string; kind: string; title: string; neighbourhood_id: string | null; lead_character_id: string | null; details: Record<string, unknown> }) {
  const { db, rng, universeId } = ctx;
  const lead = p.lead_character_id ? ctx.byId.get(p.lead_character_id) : undefined;
  if (p.kind === "new_neighbourhood") {
    let template: HoodTemplate | undefined;
    if (lead && (await reserveAiCall(universeId))) {
      const idea = await aiInventNeighbourhood({ ...lead, description: lead.description }, ctx.hoods.map((h) => h.name));
      if (idea && !ctx.hoods.some((h) => h.name.toLowerCase() === idea.name.toLowerCase())) {
        const base = inventNeighbourhood(rng, new Set());
        template = {
          ...base, name: idea.name.slice(0, 40), description: idea.description, architecture: idea.architecture, climate: idea.climate,
          wildlife: idea.wildlife.slice(0, 5), houseStyles: idea.house_styles.slice(0, 5).length ? idea.house_styles.slice(0, 5) : base.houseStyles,
          spaces: idea.public_spaces.slice(0, 4).map((s) => ({ name: s.name, kind: s.kind, icon: s.emoji })),
        };
      }
    }
    const created = await createOriginalNeighbourhood(db, universeId, rng, ctx.tick, lead?.id ?? null, template);
    const hood = must(await db.from("neighbourhoods").select("name, description").eq("id", created.hoodId).single(), "new hood") as { name: string; description: string };
    await ctx.log("neighbourhood", `Builder ${lead?.name ?? "AI"} completed ${hood.name}: ${hood.description} 50 new residents moved in.`, lead ? [lead.id] : [], created.hoodId);
    return;
  }
  if (!p.neighbourhood_id) return;
  const hoodRow = must(await db.from("neighbourhoods").select("public_spaces, roads, damage").eq("id", p.neighbourhood_id).single(), "hood") as { public_spaces: Record<string, unknown>[]; roads: Record<string, unknown>[]; damage: number };
  if (p.kind === "park" || p.kind === "public_space") {
    const lot = await nextLotIndex(db, p.neighbourhood_id);
    const pos = lotPosition(lot);
    const space = { name: p.title, kind: p.kind === "park" ? "park" : "hall", icon: p.kind === "park" ? "🌳" : "🏢", x: pos.x, y: pos.y, w: 8.5, h: 9, lot };
    await db.from("neighbourhoods").update({ public_spaces: [...hoodRow.public_spaces, space], roads: roadsFor(lot + 1) }).eq("id", p.neighbourhood_id);
  } else if (p.kind === "road") {
    const x = rng.int(10, 90);
    await db.from("neighbourhoods").update({ roads: [...hoodRow.roads, { x1: x, y1: 24, x2: x, y2: 200, name: p.title }] }).eq("id", p.neighbourhood_id);
  } else if (p.kind === "housing" || p.kind === "house") {
    for (let i = 0; i < 3; i++) {
      const lot = await nextLotIndex(db, p.neighbourhood_id);
      const pos = lotPosition(lot);
      await db.from("houses").insert({ universe_id: universeId, neighbourhood_id: p.neighbourhood_id, name: "Vacant new-build", style: "New build", size: "house", lot_x: pos.x, lot_y: pos.y,
        rooms: [{ name: "Living Room", width: 10, height: 7, floor: "#d6b48a", wall: "#f1f5f9" }, { name: "Bedroom", width: 9, height: 6, floor: "#e5e7eb", wall: "#e0f2fe" }], exterior: { wall: "#f5f5f4", roof: "#94a3b8", door: "#1e3a8a" } });
    }
  } else if (p.kind === "repair") {
    const damage = Math.max(0, hoodRow.damage - 40);
    await db.from("neighbourhoods").update({ damage, status: damage === 0 ? "normal" : "restoring" }).eq("id", p.neighbourhood_id);
  }
  await ctx.log("construction", `"${p.title}" was completed${lead ? ` by ${lead.name}'s crew` : ""}.`, lead ? [lead.id] : [], p.neighbourhood_id);
}

// ---------------------------------------------------------------------------
// Events & fictional prizes
// ---------------------------------------------------------------------------
const EVENT_FIT: Record<string, CategoryId[]> = {
  trivia: ["scholarly", "eccentric", "stoic"], building: ["ambitious", "adventurous", "artistic"], party: ["cheerful", "romantic", "mischievous"],
  drama: ["artistic", "eccentric", "villainous", "romantic"], creative: ["artistic", "eccentric", "romantic"], social: ["cheerful", "caring", "sporty"],
};

export async function events(ctx: TickCtx) {
  const { db, rng, universeId, tick } = ctx;
  const list = must(await db.from("events").select("*").eq("universe_id", universeId).in("status", ["scheduled", "running"]), "events") as { id: string; title: string; kind: string; status: string; start_tick: number; end_tick: number; prize_pool: number; max_participants: number; neighbourhood_id: string | null }[];
  for (const ev of list) {
    if (ev.status === "scheduled" && tick >= ev.start_tick) {
      const { data: existing } = await db.from("event_participants").select("character_id").eq("event_id", ev.id);
      const already = new Set((existing ?? []).map((e: { character_id: string }) => e.character_id));
      const fit = EVENT_FIT[ev.kind] ?? [];
      const pool = activeAdults(ctx).filter((c) => !already.has(c.id) && c.ai_enabled).sort((a, b) => Number(fit.includes(b.category_id as CategoryId)) - Number(fit.includes(a.category_id as CategoryId)) + rng.float(-0.6, 0.6));
      const joiners = pool.slice(0, Math.max(0, ev.max_participants - already.size));
      if (joiners.length) await db.from("event_participants").insert(joiners.map((c) => ({ event_id: ev.id, character_id: c.id, universe_id: universeId })));
      await db.from("events").update({ status: "running" }).eq("id", ev.id);
      await ctx.log("event", `"${ev.title}" has begun with ${joiners.length + already.size} AI participants!`, joiners.map((j) => j.id).slice(0, 10), ev.neighbourhood_id);
    } else if (ev.status === "running") {
      const parts = must(await db.from("event_participants").select("character_id, score").eq("event_id", ev.id), "parts") as { character_id: string; score: number }[];
      const fit = EVENT_FIT[ev.kind] ?? [];
      for (const p of parts) {
        const c = ctx.byId.get(p.character_id);
        const bonus = c && fit.includes(c.category_id as CategoryId) ? 4 : 0;
        await db.from("event_participants").update({ score: p.score + rng.int(0, 10) + bonus }).eq("event_id", ev.id).eq("character_id", p.character_id);
      }
      if (tick >= ev.end_tick) await finishEvent(ctx, ev);
    }
  }
}

async function finishEvent(ctx: TickCtx, ev: { id: string; title: string; prize_pool: number; neighbourhood_id: string | null }) {
  const { db, universeId } = ctx;
  const ranked = must(await db.from("event_participants").select("character_id, score").eq("event_id", ev.id).order("score", { ascending: false }), "ranked") as { character_id: string; score: number }[];
  const shares = [0.5, 0.3, 0.2];
  const results: { character_id: string; name: string; placement: number; score: number; coins: number }[] = [];
  for (let i = 0; i < ranked.length; i++) {
    const coins = i < 3 ? Math.floor(ev.prize_pool * shares[i]) : 0;
    const name = ctx.byId.get(ranked[i].character_id)?.name ?? "AI";
    await db.from("event_participants").update({ placement: i + 1, coins_won: coins }).eq("event_id", ev.id).eq("character_id", ranked[i].character_id);
    if (coins > 0) {
      await db.rpc("apply_coins", { p_universe: universeId, p_character: ranked[i].character_id, p_user: null, p_amount: coins, p_kind: "event_prize", p_reason: `Prize: ${ev.title}`, p_ref: ev.id });
    }
    if (i < 10) results.push({ character_id: ranked[i].character_id, name, placement: i + 1, score: ranked[i].score, coins });
  }
  await db.from("events").update({ status: "completed", results }).eq("id", ev.id);
  if (results[0]) await ctx.log("event", `🏆 ${results[0].name} won "${ev.title}" and ${results[0].coins} fictional coins!`, results.slice(0, 3).map((r) => r.character_id), ev.neighbourhood_id);
}
