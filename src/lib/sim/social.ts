import "server-only";
import { aiExchange, reserveAiCall } from "@/lib/ai/claude";
import { randomStreetPoint } from "@/lib/world/neighbourhoods";
import { must } from "./db";
import { generateExchange, type Speaker } from "./dialogue";
import type { SimChar, TickCtx } from "./context";

const HOME_ACTIVITIES = ["reading by the window", "cooking dinner", "tidying the living room", "napping on the sofa", "redecorating", "writing in a journal"];
const STREET_ACTIVITIES = ["strolling down the street", "window-shopping", "jogging", "walking to the market", "people-watching", "humming a tune"];
const KID_ACTIVITIES = ["playing tag", "drawing with chalk", "building a fort", "chasing butterflies", "doing homework"];
const BABY_ACTIVITIES = ["napping", "giggling", "playing with blocks", "being carried around"];
const VISIT_ACTIVITIES = ["a backyard barbecue", "a board-game night", "a garden treasure hunt", "an impromptu play rehearsal", "a stargazing session", "a tea party", "a jam session", "a story-telling circle"];

async function housePositions(ctx: TickCtx, ids: string[]) {
  if (!ids.length) return new Map<string, { x: number; y: number }>();
  const rows = must(await ctx.db.from("houses").select("id, lot_x, lot_y").in("id", ids), "house pos") as { id: string; lot_x: number; lot_y: number }[];
  return new Map(rows.map((r) => [r.id, { x: r.lot_x + 4, y: r.lot_y + 4 }]));
}

/** Autonomous movement: AIs walk, work, play and head home. */
export async function movement(ctx: TickCtx) {
  const { rng } = ctx;
  const movers = rng.pickN(ctx.chars.filter((c) => (c.status === "active" || c.status === "escaped") && c.neighbourhood_id), 60);
  const homes = await housePositions(ctx, [...new Set(movers.map((m) => m.house_id).filter(Boolean) as string[])]);
  const moves = movers.map((c) => {
    const hood = ctx.hoodById.get(c.neighbourhood_id!)!;
    const lots = Math.max(hood?.population ?? 50, 50);
    const roll = rng.next();
    let target = randomStreetPoint(rng, lots);
    let activity = rng.pick(STREET_ACTIVITIES);
    let location_kind = "street";
    const job = ctx.jobOf.get(c.id);
    if (c.life_stage === "baby") {
      target = homes.get(c.house_id ?? "") ?? target; activity = rng.pick(BABY_ACTIVITIES); location_kind = "home";
    } else if (roll < 0.3 && homes.get(c.house_id ?? "")) {
      target = homes.get(c.house_id!)!; activity = c.life_stage === "child" ? rng.pick(KID_ACTIVITIES) : rng.pick(HOME_ACTIVITIES); location_kind = "home";
    } else if (roll < 0.5 && hood?.public_spaces?.length) {
      const sp = rng.pick(hood.public_spaces);
      target = { x: sp.x + rng.float(1, sp.w - 1), y: sp.y + rng.float(1, sp.h - 1) };
      activity = c.life_stage === "child" ? rng.pick(KID_ACTIVITIES) : `${rng.pick(c.hobbies.length ? c.hobbies : ["relaxing"])} at ${sp.name}`;
      location_kind = "park";
    } else if (roll < 0.7 && job && c.life_stage === "adult") {
      activity = `working as ${job.replace("_", " ")}`; location_kind = "work";
    } else if (c.status === "escaped") {
      activity = "keeping a low profile (fictional event)";
    }
    return {
      id: c.id, x: c.target_x ?? c.x ?? target.x, y: c.target_y ?? c.y ?? target.y,
      tx: Math.round(target.x * 10) / 10, ty: Math.round(target.y * 10) / 10,
      activity, location_kind, visiting_house_id: "",
      mood: rng.chance(0.2) ? rng.pick(["content", "curious", "excited", "thoughtful", "cheerful", "sleepy", "restless", "inspired"]) : undefined,
    };
  });
  if (moves.length) must(await ctx.db.rpc("bulk_move", { p_universe: ctx.universeId, p_moves: moves }), "bulk move");
}

/** AIs visit each other's houses and backyards and start fictional activities. */
export async function visits(ctx: TickCtx) {
  const { rng } = ctx;
  if (!rng.chance(0.25)) return;
  const adults = ctx.chars.filter((c) => c.status === "active" && c.life_stage !== "baby" && c.house_id);
  const visitor = rng.pick(adults);
  if (!visitor) return;
  const rels = must(await ctx.db.from("relationships").select("a_id, b_id, strength")
    .or(`a_id.eq.${visitor.id},b_id.eq.${visitor.id}`).gt("strength", 0).limit(10), "rels") as { a_id: string; b_id: string }[];
  const friendIds = rels.map((r) => (r.a_id === visitor.id ? r.b_id : r.a_id));
  const host = ctx.byId.get(rng.pick(friendIds.length ? friendIds : [rng.pick(adults).id]));
  if (!host || host.id === visitor.id || !host.house_id || host.status !== "active") return;
  const backyard = rng.chance(0.5);
  const homes = await housePositions(ctx, [host.house_id]);
  const pos = homes.get(host.house_id)!;
  const activity = rng.pick(VISIT_ACTIVITIES);
  must(await ctx.db.rpc("bulk_move", { p_universe: ctx.universeId, p_moves: [{
    id: visitor.id, x: visitor.target_x ?? pos.x, y: visitor.target_y ?? pos.y, tx: pos.x + 1, ty: pos.y + (backyard ? 3 : 0),
    activity: `visiting ${host.name}'s ${backyard ? "backyard" : "house"} for ${activity}`,
    location_kind: backyard ? "backyard" : "visiting", visiting_house_id: host.house_id,
  }] }), "visit");
  ctx.visitPairs.push([visitor.id, host.id]);
  await ctx.log("visit", `${visitor.name} visited ${host.name}'s ${backyard ? "backyard" : "home"} and they started ${activity}.`, [visitor.id, host.id], host.neighbourhood_id, { house_id: host.house_id });
}

function toSpeaker(c: SimChar): Speaker & { description: string; personality: SimChar["personality"] } {
  return {
    id: c.id, name: c.name, category_id: c.category_id, speaking_style: c.speaking_style, interests: c.interests, hobbies: c.hobbies,
    preferences: c.preferences, is_villainous: c.is_villainous, life_stage: c.life_stage, description: c.description, personality: c.personality,
  };
}

/** Produce lines with Claude when allowed and budgeted, otherwise templates. */
export async function speak(ctx: TickCtx, speakers: SimChar[], lines: number, topic?: string, hoodName?: string) {
  const hood = speakers[0]?.neighbourhood_id ? ctx.hoodById.get(speakers[0].neighbourhood_id) : undefined;
  const c = { neighbourhood: hoodName ?? hood?.name, climate: hood?.climate, news: ctx.news.slice(0, 3), topic };
  const useAi = ctx.rng.chance(ctx.settings.autonomous_ai_share / 100) && (await reserveAiCall(ctx.universeId));
  if (useAi) {
    const out = await aiExchange(speakers.map(toSpeaker), c, lines);
    if (out) return { lines: out, source: "ai" as const };
  }
  return { lines: generateExchange(ctx.rng, speakers.map(toSpeaker), c, lines), source: "template" as const };
}

async function postLines(ctx: TickCtx, conversationId: string, lines: { speakerId: string; text: string }[], source: "ai" | "template") {
  for (const l of lines) {
    must(await ctx.db.from("messages").insert({ universe_id: ctx.universeId, conversation_id: conversationId, character_id: l.speakerId, content: l.text, source }), "post");
  }
}

/** Relationship drift after interacting. */
export async function bumpRelationships(ctx: TickCtx, ids: string[], delta: number) {
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const [a, b] = ids[i] < ids[j] ? [ids[i], ids[j]] : [ids[j], ids[i]];
      const { data } = await ctx.db.from("relationships").select("id, kind, strength").eq("a_id", a).eq("b_id", b).maybeSingle();
      if (!data) {
        await ctx.db.from("relationships").insert({ universe_id: ctx.universeId, a_id: a, b_id: b, kind: "acquaintance", strength: Math.max(-100, Math.min(100, 5 + delta)) });
        continue;
      }
      const strength = Math.max(-100, Math.min(100, (data.strength as number) + delta));
      let kind = data.kind as string;
      if (["acquaintance", "neighbour", "colleague"].includes(kind) && strength >= 40) {
        kind = "friend";
        await ctx.log("relationship", `${ctx.byId.get(a)?.name} and ${ctx.byId.get(b)?.name} became friends.`, [a, b]);
      } else if (kind === "friend" && strength >= 85) {
        kind = "best_friend";
        await ctx.log("relationship", `${ctx.byId.get(a)?.name} and ${ctx.byId.get(b)?.name} are now best friends.`, [a, b]);
      } else if (strength <= -40 && kind !== "rival" && kind !== "former_teammate") {
        kind = "rival";
      }
      await ctx.db.from("relationships").update({ strength, kind, updated_at: new Date().toISOString() }).eq("id", data.id);
    }
  }
}

/** Autonomous AI-to-AI conversations, joining, visiting and inviting. */
export async function conversations(ctx: TickCtx) {
  const { rng, settings, db, universeId } = ctx;
  if (!settings.autonomous_enabled || ctx.quiet) return;
  if (!rng.chance(settings.conversation_frequency / 10)) return;

  const talkers = ctx.chars.filter((c) => c.ai_enabled && (c.status === "active" || c.status === "imprisoned") && c.life_stage !== "baby");
  if (talkers.length < 2) return;

  // Continue an ongoing conversation, possibly with a newcomer joining.
  if (rng.chance(0.45)) {
    const open = must(await db.from("conversations").select("id, title, message_count, kind")
      .eq("universe_id", universeId).eq("kind", "ai_to_ai").eq("status", "open").eq("archived", false)
      .order("last_message_at", { ascending: false }).limit(6), "open convs") as { id: string; title: string; message_count: number }[];
    const conv = open.length ? rng.pick(open) : null;
    if (conv) {
      const members = must(await db.from("conversation_members").select("character_id").eq("conversation_id", conv.id).is("left_at", null), "members") as { character_id: string }[];
      const speakers = members.map((m) => ctx.byId.get(m.character_id)).filter((c): c is SimChar => !!c && c.ai_enabled && c.status !== "deceased");
      if (rng.chance(0.25)) {
        const visitor = rng.pick(talkers);
        if (!speakers.some((s) => s.id === visitor.id)) {
          await db.from("conversation_members").insert({ universe_id: universeId, conversation_id: conv.id, character_id: visitor.id, invited_by: rng.chance(0.5) ? "self" : speakers[0]?.name ?? "self" });
          await db.from("messages").insert({ universe_id: universeId, conversation_id: conv.id, content: `${visitor.name} joined the conversation.`, source: "system" });
          speakers.push(visitor);
        }
      }
      if (speakers.length >= 2) {
        const remaining = settings.max_conversation_length - conv.message_count;
        const n = Math.max(0, Math.min(2, remaining));
        if (n > 0) {
          const { lines, source } = await speak(ctx, rng.pickN(speakers, Math.min(3, speakers.length)), n);
          await postLines(ctx, conv.id, lines, source);
          await bumpRelationships(ctx, speakers.map((s) => s.id).slice(0, 3), rng.int(1, 4));
        }
        if (conv.message_count + n >= settings.max_conversation_length) {
          await db.from("conversations").update({ status: "ended" }).eq("id", conv.id);
        }
        return;
      }
    }
  }

  // Start a new conversation — visiting friends first, else neighbours who are nearby.
  let group: SimChar[] = [];
  const pair = ctx.visitPairs[0];
  if (pair) group = pair.map((id) => ctx.byId.get(id)).filter((c): c is SimChar => !!c);
  if (group.length < 2) {
    const a = rng.pick(talkers);
    const near = talkers.filter((c) => c.id !== a.id && c.neighbourhood_id === a.neighbourhood_id);
    const b = near.length ? rng.pick(near) : rng.pick(talkers.filter((c) => c.id !== a.id));
    group = [a, b];
  }
  if (rng.chance(0.3)) {
    const third = rng.pick(talkers.filter((c) => !group.some((g) => g.id === c.id)));
    if (third) group.push(third);
  }
  const hood = group[0].neighbourhood_id ? ctx.hoodById.get(group[0].neighbourhood_id) : undefined;
  const topic = rng.pick(["neighbourhood life", "city news", "their hobbies", "weekend plans", "a mystery in town", "the latest event", "their pets", "work"]);
  const conv = must(await db.from("conversations").insert({
    universe_id: universeId, kind: "ai_to_ai", started_by_character: group[0].id, topic,
    title: `${group.map((g) => g.name).join(", ")}${hood ? ` · ${hood.name}` : ""}`,
  }).select("id").single(), "new conv") as { id: string };
  must(await db.from("conversation_members").insert(group.map((g, i) => ({
    universe_id: universeId, conversation_id: conv.id, character_id: g.id, invited_by: i === 0 ? "self" : group[0].name,
  }))), "members");
  if (group.length > 2) await db.from("messages").insert({ universe_id: universeId, conversation_id: conv.id, content: `${group[0].name} invited ${group[2].name} to join.`, source: "system" });
  const { lines, source } = await speak(ctx, group, Math.min(settings.max_conversation_length, rng.int(3, 4)), topic);
  await postLines(ctx, conv.id, lines, source);
  await bumpRelationships(ctx, group.map((g) => g.id), rng.int(2, 6));
}

/** AIs post unprompted into the user's own chats that include them. */
export async function joinUserChats(ctx: TickCtx) {
  const { rng, db, universeId, settings } = ctx;
  if (!settings.autonomous_enabled || ctx.quiet || !rng.chance(settings.conversation_frequency / 40)) return;
  const convs = must(await db.from("conversations").select("id, kind").eq("universe_id", universeId)
    .in("kind", ["group", "friends", "direct"]).eq("archived", false).eq("status", "open")
    .order("last_message_at", { ascending: false }).limit(5), "user convs") as { id: string }[];
  if (!convs.length) return;
  const conv = rng.pick(convs);
  const recent = must(await db.from("messages").select("character_id, user_id").eq("conversation_id", conv.id).order("created_at", { ascending: false }).limit(4), "recent") as { character_id: string | null; user_id: string | null }[];
  if (recent.length >= 3 && recent.slice(0, 3).every((m) => m.character_id)) return; // don't flood without a human reply
  const members = must(await db.from("conversation_members").select("character_id").eq("conversation_id", conv.id).not("character_id", "is", null).is("left_at", null), "members") as { character_id: string }[];
  const speakers = members.map((m) => ctx.byId.get(m.character_id)).filter((c): c is SimChar => !!c && c.ai_enabled && c.status !== "deceased");
  if (!speakers.length) return;
  const { lines, source } = await speak(ctx, speakers.length > 1 ? rng.pickN(speakers, 2) : [speakers[0], speakers[0]], speakers.length > 1 ? 2 : 1);
  await postLines(ctx, conv.id, lines.slice(0, speakers.length > 1 ? 2 : 1), source);
}
