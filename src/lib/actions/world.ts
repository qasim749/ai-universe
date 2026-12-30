"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUniverse } from "@/lib/auth";
import { liveRng } from "@/lib/rng";
import { setPendingLegalStatus } from "@/lib/sim/context";
import { logActivity } from "@/lib/sim/db";
import { admin } from "@/lib/supabase/admin";
import { lotPosition, roadsFor } from "@/lib/world/neighbourhoods";
import { generateRooms, BACKYARD_THEMES } from "@/lib/world/generator";
import { nextLotIndex } from "@/lib/world/population";
import { assertInUniverse, int, str, uuid } from "./guard";

async function currentTick(universeId: string) {
  const { data } = await admin().from("universes").select("tick_count").eq("id", universeId).single();
  return Number(data?.tick_count ?? 0);
}

// ---------------------------------------------------------------------------
// AI controls
// ---------------------------------------------------------------------------
export async function toggleAi(characterId: string, enabled: boolean) {
  const { universeId } = await requireUniverse();
  await assertInUniverse("characters", [characterId], universeId);
  await admin().from("characters").update({ ai_enabled: enabled }).eq("id", characterId).neq("status", "deceased");
  revalidatePath(`/ai/${characterId}`);
  revalidatePath("/directory");
}

/** The landlord can report an AI. This opens an investigation — never a conviction. */
export async function reportCharacter(characterId: string, fd: FormData) {
  const { universeId } = await requireUniverse();
  await assertInUniverse("characters", [characterId], universeId);
  const description = str(fd, "description", 400) || "Reported by the landlord.";
  const db = admin();
  const tick = await currentTick(universeId);
  const { data: c } = await db.from("characters").select("name, status").eq("id", characterId).single();
  if (!c || c.status === "deceased") throw new Error("That AI is not active.");
  const { count } = await db.from("reports").select("id", { count: "exact", head: true }).eq("accused_id", characterId).in("status", ["filed", "investigating", "referred_to_court"]);
  if (count) throw new Error(`${c.name} already has an open report.`);
  await db.from("reports").insert({ universe_id: universeId, accused_id: characterId, reporter_user: true, description, created_tick: tick });
  await setPendingLegalStatus({ db }, characterId, "reported");
  await logActivity(db, universeId, tick, "report", `The landlord reported ${c.name}. An investigation will decide whether there is a case.`, [characterId]);
  revalidatePath(`/ai/${characterId}`);
}

// ---------------------------------------------------------------------------
// Houses & decorating
// ---------------------------------------------------------------------------
const Place = z.object({
  houseId: z.string().regex(uuid), itemId: z.string().max(40), area: z.enum(["room", "backyard"]),
  roomIndex: z.number().int().min(0).max(10), x: z.number().int().min(0).max(40), y: z.number().int().min(0).max(30),
});

async function ownedCount(universeId: string, userId: string, itemId: string) {
  const db = admin();
  const { data: item } = await db.from("decoration_catalog").select("price, kind").eq("id", itemId).single();
  if (!item) throw new Error("Unknown item");
  if (item.price === 0) return { free: true, kind: item.kind as string };
  const { count: owned } = await db.from("owned_items").select("id", { count: "exact", head: true }).eq("universe_id", universeId).eq("owner_user_id", userId).eq("item_id", itemId);
  const { count: placedByUser } = await db.from("placed_items").select("id", { count: "exact", head: true }).eq("universe_id", universeId).eq("item_id", itemId).eq("tint", "landlord");
  return { free: false, available: (owned ?? 0) - (placedByUser ?? 0), kind: item.kind as string };
}

export async function placeItem(input: z.infer<typeof Place>) {
  const { userId, universeId } = await requireUniverse();
  const p = Place.parse(input);
  await assertInUniverse("houses", [p.houseId], universeId);
  const stock = await ownedCount(universeId, userId, p.itemId);
  if (stock.kind === "avatar_decor") throw new Error("Avatar decorations go on AIs, not in houses.");
  if (stock.kind === "backyard_decor" && p.area !== "backyard") throw new Error("That item belongs in a backyard.");
  if (stock.kind !== "backyard_decor" && p.area === "backyard" && stock.kind !== "furniture") throw new Error("That item belongs indoors.");
  if (!stock.free && (stock.available ?? 0) <= 0) throw new Error("Buy this item in the shop first.");
  const { data, error } = await admin().from("placed_items").insert({
    universe_id: universeId, house_id: p.houseId, area: p.area, room_index: p.roomIndex, item_id: p.itemId, x: p.x, y: p.y, tint: stock.free ? null : "landlord",
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath(`/houses/${p.houseId}`);
  return data.id as string;
}

export async function moveItem(id: string, x: number, y: number, rotation: number) {
  const { universeId } = await requireUniverse();
  const pos = z.object({ x: z.number().int().min(0).max(40), y: z.number().int().min(0).max(30), r: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]) }).parse({ x, y, r: rotation });
  await admin().from("placed_items").update({ x: pos.x, y: pos.y, rotation: pos.r }).eq("id", id).eq("universe_id", universeId);
}

export async function removeItem(id: string) {
  const { universeId } = await requireUniverse();
  await admin().from("placed_items").delete().eq("id", id).eq("universe_id", universeId);
}

export async function recolourRoom(houseId: string, roomIndex: number, fd: FormData) {
  const { universeId } = await requireUniverse();
  await assertInUniverse("houses", [houseId], universeId);
  const colour = /^#[0-9a-f]{6}$/i;
  const wall = str(fd, "wall", 7), floor = str(fd, "floor", 7), name = str(fd, "name", 30);
  const db = admin();
  const { data: h } = await db.from("houses").select("rooms").eq("id", houseId).single();
  const rooms = (h?.rooms ?? []) as { name: string; wall: string; floor: string }[];
  if (!rooms[roomIndex]) throw new Error("No such room");
  rooms[roomIndex] = { ...rooms[roomIndex], ...(colour.test(wall) ? { wall } : {}), ...(colour.test(floor) ? { floor } : {}), ...(name ? { name } : {}) };
  await db.from("houses").update({ rooms }).eq("id", houseId);
  revalidatePath(`/houses/${houseId}/edit`);
}

export async function setBackyardTheme(houseId: string, fd: FormData) {
  const { universeId } = await requireUniverse();
  await assertInUniverse("houses", [houseId], universeId);
  const theme = str(fd, "theme", 40);
  await admin().from("backyards").update({ theme: theme || BACKYARD_THEMES[0] }).eq("house_id", houseId);
  revalidatePath(`/houses/${houseId}/edit`);
}

const HOUSE_COST = { cottage: 200, house: 400, villa: 700, mansion: 1200 } as const;

/** The landlord builds their own home (including a mansion) with fictional coins. */
export async function buildMyHouse(fd: FormData) {
  const { userId, universeId } = await requireUniverse();
  const size = z.enum(["cottage", "house", "villa", "mansion"]).parse(str(fd, "size"));
  const hoodId = str(fd, "neighbourhoodId");
  const name = str(fd, "name", 60) || (size === "mansion" ? "The Landlord's Mansion" : "The Landlord's Home");
  await assertInUniverse("neighbourhoods", [hoodId], universeId);
  const db = admin();
  const { error: payErr } = await db.rpc("apply_coins", { p_universe: universeId, p_character: null, p_user: userId, p_amount: -HOUSE_COST[size], p_kind: "purchase", p_reason: `Built a ${size}`, p_ref: null });
  if (payErr) throw new Error(payErr.message.includes("check") ? "Not enough coins." : payErr.message);
  const lot = await nextLotIndex(db, hoodId);
  const pos = lotPosition(lot);
  const rng = liveRng();
  const { data: house, error } = await db.from("houses").insert({
    universe_id: universeId, neighbourhood_id: hoodId, owner_user_id: userId, name, style: size === "mansion" ? "Grand Mansion" : "Landlord's Residence",
    size, lot_x: pos.x, lot_y: pos.y, rooms: generateRooms(rng, size), exterior: { wall: "#fef3c7", roof: "#a855f7", door: "#4c1d95" },
  }).select("id").single();
  if (error || !house) throw new Error(error?.message ?? "Could not build");
  await db.from("backyards").insert({ universe_id: universeId, house_id: house.id, theme: "Grand garden", width: size === "mansion" ? 16 : 12, height: size === "mansion" ? 10 : 8 });
  await db.from("neighbourhoods").update({ roads: roadsFor(lot + 1) }).eq("id", hoodId);
  await logActivity(db, universeId, await currentTick(universeId), "construction", `The landlord built ${name}.`, [], hoodId);
  redirect(`/houses/${house.id}/edit`);
}

// ---------------------------------------------------------------------------
// Shop & coins (fictional only — no real money, no gambling)
// ---------------------------------------------------------------------------
export async function buyItem(itemId: string) {
  const { userId, universeId } = await requireUniverse();
  const { error } = await admin().rpc("purchase_item", { p_universe: universeId, p_character: null, p_user: userId, p_item: itemId });
  if (error) throw new Error(error.message.includes("INSUFFICIENT") ? "Not enough fictional coins." : error.message);
  revalidatePath("/events/shop");
}

/** Gift an avatar decoration you own to an AI (they wear it). */
export async function giftAvatarItem(characterId: string, fd: FormData) {
  const { userId, universeId } = await requireUniverse();
  await assertInUniverse("characters", [characterId], universeId);
  const itemId = str(fd, "itemId", 40);
  const db = admin();
  const { data: owned } = await db.from("owned_items").select("id, decoration_catalog(kind)").eq("universe_id", universeId).eq("owner_user_id", userId).eq("item_id", itemId).limit(1).maybeSingle();
  const kind = (owned?.decoration_catalog as unknown as { kind: string } | null)?.kind;
  if (!owned || kind !== "avatar_decor") throw new Error("You don't own that avatar decoration.");
  await db.from("owned_items").update({ owner_user_id: null, owner_character_id: characterId, equipped: true }).eq("id", owned.id);
  revalidatePath(`/ai/${characterId}`);
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
const NewEvent = z.object({
  title: z.string().min(3).max(80), kind: z.enum(["trivia", "building", "party", "drama", "creative", "social"]),
  description: z.string().min(3).max(500), neighbourhoodId: z.string().regex(uuid).nullable(),
  prize: z.number().int().min(0).max(5000), startIn: z.number().int().min(1).max(200), duration: z.number().int().min(2).max(200),
  maxParticipants: z.number().int().min(2).max(100),
});

export async function createEvent(fd: FormData) {
  const { userId, universeId } = await requireUniverse();
  const e = NewEvent.parse({
    title: str(fd, "title", 80), kind: str(fd, "kind"), description: str(fd, "description", 500),
    neighbourhoodId: str(fd, "neighbourhoodId") || null, prize: int(fd, "prize", 0, 5000, 100),
    startIn: int(fd, "startIn", 1, 200, 2), duration: int(fd, "duration", 2, 200, 10), maxParticipants: int(fd, "maxParticipants", 2, 100, 12),
  });
  if (e.neighbourhoodId) await assertInUniverse("neighbourhoods", [e.neighbourhoodId], universeId);
  const db = admin();
  const tick = await currentTick(universeId);
  const { data: ev, error } = await db.from("events").insert({
    universe_id: universeId, title: e.title, kind: e.kind, description: e.description, neighbourhood_id: e.neighbourhoodId,
    prize_pool: e.prize, start_tick: tick + e.startIn, end_tick: tick + e.startIn + e.duration, max_participants: e.maxParticipants,
  }).select("id").single();
  if (error || !ev) throw new Error(error?.message ?? "Could not create event");
  // The landlord funds the fictional prize pool.
  if (e.prize > 0) {
    const pay = await db.rpc("apply_coins", { p_universe: universeId, p_character: null, p_user: userId, p_amount: -e.prize, p_kind: "project_funding", p_reason: `Prize pool: ${e.title}`, p_ref: ev.id });
    if (pay.error) { await db.from("events").delete().eq("id", ev.id); throw new Error("Not enough coins for that prize pool."); }
  }
  const invited = fd.getAll("characterIds").map(String).filter((x) => uuid.test(x)).slice(0, e.maxParticipants);
  if (invited.length) {
    await assertInUniverse("characters", invited, universeId);
    await db.from("event_participants").insert(invited.map((id) => ({ event_id: ev.id, character_id: id, universe_id: universeId })));
  }
  await logActivity(db, universeId, tick, "event", `The landlord announced "${e.title}" (${e.kind}). Prize pool: ${e.prize} coins.`, invited.slice(0, 10), e.neighbourhoodId);
  redirect(`/events/${ev.id}`);
}

export async function cancelEvent(eventId: string) {
  const { userId, universeId } = await requireUniverse();
  const db = admin();
  const { data: ev } = await db.from("events").select("status, prize_pool, title, created_by_user").eq("id", eventId).eq("universe_id", universeId).single();
  if (!ev || ev.status === "completed" || ev.status === "cancelled") return;
  await db.from("events").update({ status: "cancelled" }).eq("id", eventId);
  if (ev.created_by_user && ev.prize_pool > 0) await db.rpc("apply_coins", { p_universe: universeId, p_character: null, p_user: userId, p_amount: ev.prize_pool, p_kind: "grant", p_reason: `Refund: ${ev.title}`, p_ref: eventId });
  revalidatePath(`/events/${eventId}`);
}

// ---------------------------------------------------------------------------
// Pets
// ---------------------------------------------------------------------------
export async function adoptPet(animalId: string, fd: FormData) {
  const { userId, universeId } = await requireUniverse();
  await assertInUniverse("animals", [animalId], universeId);
  const name = str(fd, "name", 30);
  const ownerCharacterId = str(fd, "ownerCharacterId");
  const db = admin();
  const { data: a } = await db.from("animals").select("adoptable, species, name").eq("id", animalId).single();
  if (!a?.adoptable) throw new Error("This animal isn't up for adoption.");
  let patch: Record<string, unknown> = { adoptable: false, habitat_id: null, name: name || a.name, activity: "settling into a new home" };
  if (ownerCharacterId) {
    await assertInUniverse("characters", [ownerCharacterId], universeId);
    const { data: c } = await db.from("characters").select("house_id").eq("id", ownerCharacterId).single();
    patch = { ...patch, owner_character_id: ownerCharacterId, home_house_id: c?.house_id ?? null };
  } else {
    patch = { ...patch, owner_user_id: userId };
  }
  await db.from("animals").update(patch).eq("id", animalId);
  await logActivity(db, universeId, await currentTick(universeId), "animal", `${name || a.name || "A " + a.species.toLowerCase()} was adopted${ownerCharacterId ? "" : " by the landlord"}.`, ownerCharacterId ? [ownerCharacterId] : []);
  revalidatePath(`/animals/${animalId}`);
}

export async function renameAnimal(animalId: string, fd: FormData) {
  const { userId, universeId } = await requireUniverse();
  const name = str(fd, "name", 30);
  if (!name) return;
  await admin().from("animals").update({ name }).eq("id", animalId).eq("universe_id", universeId).or(`owner_user_id.eq.${userId},is_pet.eq.true`);
  revalidatePath(`/animals/${animalId}`);
}
