import type { Rng } from "@/lib/rng";
import { generateExchange, rebellionReactions, type Speaker } from "@/lib/sim/dialogue";
import { SECRET_BASE_KINDS } from "@/lib/world/content";
import { STORY_THEMES } from "./catalog";
import { activeAdults, allChars, log, nameOf, officers, openConv, relate, say, uid, warm } from "./core";
import { fileReport } from "./justice";
import type { Char, Conv, Org, Takeover, World } from "./types";

const NEWSY = new Set(["birth", "event", "takeover", "neighbourhood", "organisation", "rebellion", "court"]);
export const news = (w: World) => w.log.filter((l) => NEWSY.has(l.kind)).slice(-6).map((l) => l.text);
export const speaker = (c: Char): Speaker => c;

export function isQuiet(w: World, hour = new Date().getHours()) {
  const { quiet, quietStart: a, quietEnd: b } = w.settings;
  return quiet && a !== b && (a < b ? hour >= a && hour < b : hour >= a || hour < b);
}

/** Residents talk to each other without being asked. */
export function autonomousChat(w: World, rng: Rng) {
  const pool = allChars(w).filter((c) => c.status === "active" && c.enabled && c.life_stage !== "baby");
  const a = rng.pick(pool);
  if (!a) return;
  const near = pool.filter((c) => c.at === a.at && c.id !== a.id);
  const known = near.filter((c) => a.rels[c.id]);
  const b = rng.pick(known.length && rng.chance(0.65) ? known : near);
  if (!b) return;
  const people = [a, b];
  while (people.length < 4 && rng.chance(0.25)) { const extra = rng.pick(near); if (extra && !people.includes(extra)) people.push(extra); }
  const hood = w.hoods[a.at];
  const indoors = rng.chance(0.4);
  const yard = rng.chance(0.4);
  const place = indoors ? `${nameOf(w, a.id)}'s ${yard ? "backyard" : "house"}` : rng.pick(hood.spaces).name;
  // Often an earlier chat between the same people carries on.
  const prev = w.convs.find((v) => v.kind === "ai_to_ai" && !v.archived && v.members.length === people.length && people.every((p) => v.members.includes(p.id)));
  for (const v of w.convs) if (v.live && !v.mine) v.live = v.updated > Date.now() - 60_000;
  const conv = prev ?? openConv(w, { kind: "ai_to_ai", title: people.map((p) => p.name).join(" & "), members: people.map((p) => p.id), mine: false });
  conv.hood = hood.id; conv.place = place; conv.live = true;
  const lines = rng.int(2, Math.max(2, w.settings.maxLength));
  for (const l of generateExchange(rng, people.map(speaker), { neighbourhood: hood.name, climate: hood.climate, news: news(w) }, lines)) say(w, conv, l.speakerId, l.text);
  for (const p of people) { p.activity = `chatting with ${people.filter((x) => x !== p).map((x) => x.name).join(", ")}`; if (indoors) { p.visiting = p === a ? null : a.house; p.yard = yard; } }
  const delta = rng.chance(0.15) ? -rng.int(3, 8) : rng.int(2, 6);
  const before = a.rels[b.id]?.kind;
  warm(w, a.id, b.id, delta);
  const after = a.rels[b.id]?.kind;
  if (before !== after && after) log(w, "relationship", `${a.name} and ${b.name} are now ${after === "rival" ? "rivals" : after === "best_friend" ? "best friends" : "friends"}.`, [a.id, b.id], hood.id);
  else if (rng.chance(0.25)) log(w, "chat", `${a.name} ${indoors ? `invited ${b.name} over to ${yard ? "the backyard" : "the house"}` : `met ${b.name} at ${place}`}.`, [a.id, b.id], hood.id);
}

/** Now and then an AI starts a conversation with the landlord, or drops into a group chat. */
export function reachOut(w: World, rng: Rng) {
  if (rng.chance(0.012)) {
    const c = rng.pick(allChars(w).filter((x) => x.is_founder && x.status === "active" && x.enabled));
    if (!c) return;
    const conv = w.convs.find((v) => v.kind === "direct" && v.mine && v.members[0] === c.id) ?? openConv(w, { kind: "direct", title: c.name, members: [c.id], mine: true, hood: c.hood });
    if (conv.unread > 2 || conv.archived) return;
    const latest = news(w).at(-1);
    say(w, conv, c.id, rng.pick([
      `Hello ${w.me.name}! I was at ${c.preferences.favouritePlace} and thought of you. How is my favourite landlord?`,
      `${w.me.name}, quick question: would you allow ${c.hobbies[0]} in the city park?`,
      latest ? `${w.me.name}, have you heard? ${latest}` : `It's a good day in ${w.hoods[c.at].name}, ${w.me.name}. Come and visit!`,
      `I'm making ${c.preferences.favouriteFood} tonight, ${w.me.name}. There's a seat for you.`,
    ]), true);
    log(w, "chat", `${c.name} sent you a message.`, [c.id]);
  }
  const groups = w.convs.filter((v) => v.mine && v.kind === "group" && !v.archived);
  if (groups.length && rng.chance(0.1)) {
    const g = rng.pick(groups);
    const here = g.members.map((m) => w.chars[m]).filter((c) => c.status === "active" && c.enabled);
    if (here.length < 2 || g.unread > 8) return;
    if (rng.chance(0.15) && here.length < 8) {
      const friend = Object.entries(here[0].rels).find(([id, r]) => r.strength > 40 && !g.members.includes(id) && w.chars[id].status === "active" && w.chars[id].enabled && w.chars[id].life_stage !== "baby");
      if (friend) { g.members.push(friend[0]); say(w, g, "narrator", `${here[0].name} invited ${nameOf(w, friend[0])}.`, true); return; }
    }
    for (const l of generateExchange(rng, rng.pickN(here, 2).map(speaker), { neighbourhood: w.hoods[here[0].at].name, news: news(w) }, 2)) say(w, g, l.speakerId, l.text, true);
  }
}

export function startStory(w: World, rng: Rng, hoodId: string, themeId: string): Conv | null {
  const theme = STORY_THEMES.find((t) => t.id === themeId) ?? STORY_THEMES[0];
  const hood = w.hoods[hoodId];
  const cast = rng.pickN(activeAdults(w).filter((c) => c.at === hoodId && c.enabled), 3);
  if (cast.length < 2) return null;
  const conv = openConv(w, { kind: "story", title: `${theme.icon} ${theme.label} in ${hood.name}`, members: cast.map((c) => c.id), mine: true, hood: hoodId, place: hood.spaces[0].name, live: true });
  say(w, conv, "narrator", `${hood.name}, ${hood.spaces[0].name}. ${cast.map((c) => c.name).join(", ")} gather as the story begins…`);
  theme.lines.forEach((line, i) => {
    const me = cast[i % cast.length];
    const others = cast.filter((c) => c !== me);
    say(w, conv, me.id, line.replaceAll("{a}", others[0].name).replaceAll("{b}", (others[1] ?? others[0]).name).replaceAll("{hood}", hood.name)
      .replaceAll("{place}", rng.pick(hood.spaces).name).replaceAll("{hobby}", rng.pick(me.hobbies)));
  });
  for (const c of cast) c.activity = `acting out a ${theme.label.toLowerCase()} story`;
  log(w, "story", `${cast.map((c) => c.name).join(", ")} began a ${theme.label.toLowerCase()} story in ${hood.name}.`, cast.map((c) => c.id), hoodId);
  return conv;
}

// ---- Villainous organisations ----------------------------------------------------
const ACCEPT: Record<string, number> = { villainous: 0.9, mischievous: 0.5, ambitious: 0.45, eccentric: 0.35, sporty: 0.15, stoic: 0.08, caring: 0.03 };
export const activeMembers = (o: Org) => o.members.filter((m) => m.status === "active");
const orgNote = (w: World, o: Org, text: string) => { o.history.push({ tick: w.tick, text }); if (o.history.length > 120) o.history.shift(); };

export function orgTick(w: World, rng: Rng) {
  const orgs = w.orgs.filter((o) => !o.disbanded);
  const committed = new Set(orgs.flatMap((o) => o.members.filter((m) => m.status === "active" || m.status === "invited").map((m) => m.who)));
  for (const o of orgs) {
    // Members who were archived drop off; leadership passes on.
    o.members = o.members.filter((m) => w.chars[m.who].status !== "deceased" || m.status !== "active");
    const active = activeMembers(o);
    if (!active.length) { o.disbanded = true; o.influence = 0; orgNote(w, o, "Disbanded: no members left."); log(w, "organisation", `${o.name} has disbanded.`); continue; }
    if (!active.some((m) => m.role === "leader")) { active[0].role = "leader"; o.leader = active[0].who; orgNote(w, o, `${nameOf(w, o.leader)} became leader.`); }
    o.influence = Math.max(0, Math.min(100, 8 + active.length * 9));
    for (const m of o.members.filter((x) => x.status === "invited")) {
      const c = w.chars[m.who];
      if (c.status !== "active" || !rng.chance(0.35)) continue;
      const yes = c.job !== "police_officer" && rng.chance(ACCEPT[c.category_id] ?? 0.12);
      m.status = yes ? "active" : "rejected"; m.tick = w.tick;
      if (yes) { c.is_villainous = true; c.faction = "villainous"; c.loyalty = rng.int(35, 75); for (const t of active) relate(w, c.id, t.who, c.rels[t.who] ? c.rels[t.who].kind === "friend" ? "teammate" : c.rels[t.who].kind : "teammate", 40, c.rels[t.who] && c.rels[t.who].kind !== "friend" ? w.chars[t.who].rels[c.id].kind : "teammate"); }
      const text = yes ? `${c.name} accepted an offer and joined ${o.name}.` : `${c.name} turned down ${o.name}.`;
      orgNote(w, o, text); log(w, "organisation", text, [c.id], c.hood);
    }
  }
  const live = orgs.filter((o) => !o.disbanded);
  if (live.length && rng.chance(0.07)) {
    const o = rng.pick(live);
    const boss = w.chars[rng.pick(activeMembers(o)).who];
    const target = rng.pick(activeAdults(w).filter((c) => !committed.has(c.id) && c.job !== "police_officer"));
    if (target && boss.status === "active") {
      const hire = rng.chance(0.4);
      o.members = o.members.filter((m) => m.who !== target.id || m.status === "rebelled");
      o.members.push({ who: target.id, role: "member", status: "invited", offer: hire ? `hired for ${rng.int(10, 40)} coins` : "recruited", tick: w.tick });
      const text = `${boss.name} ${hire ? "offered to hire" : "tried to recruit"} ${target.name} for ${o.name}.`;
      orgNote(w, o, text); log(w, "organisation", text, [boss.id, target.id], target.hood);
    }
  }
  if (rng.chance(0.01) && live.length < 8) {
    const founder = rng.pick(activeAdults(w).filter((c) => c.is_villainous && !committed.has(c.id)));
    if (founder) {
      const name = `The ${rng.pick(["Velvet", "Crimson", "Midnight", "Gilded", "Whispering", "Iron", "Neon"])} ${rng.pick(["Conclave", "Cabal", "Brigade", "Society", "Guild", "Network"])}`;
      const k = rng.pick(SECRET_BASE_KINDS);
      const id = uid(w, "o");
      w.orgs.push({ id, name, motto: rng.pick(["Tomorrow belongs to the bold.", "We plan, they wonder.", "Style first, schemes second."]), emblem: rng.pick(["🦂", "🕷️", "🎭", "🐍"]), leader: founder.id, influence: 17, founded: w.tick, disbanded: false,
        history: [{ tick: w.tick, text: `Founded by ${founder.name}.` }], members: [{ who: founder.id, role: "leader", status: "active", offer: "founder", tick: w.tick }] });
      w.bases.push({ id: uid(w, "b"), org: id, name: `${name.replace("The ", "")} ${k.label}`, kind: k.kind, label: k.label, description: k.blurb, hood: founder.hood, security: rng.int(40, 80) });
      log(w, "organisation", `${founder.name} founded ${name} and set up a secret ${k.label.toLowerCase()}.`, [founder.id], founder.hood);
    }
  }
  if (live.length && rng.chance(w.policies.includes("second_chances") ? 0.05 : 0.02)) {
    const o = rng.pick(live);
    const m = rng.pick(activeMembers(o).filter((x) => x.role !== "leader" && w.chars[x.who].status === "active"));
    if (m) rebel(w, rng, o, m.who);
  }
  takeoverTick(w, rng);
}

export function rebel(w: World, rng: Rng, o: Org, who: string) {
  const c = w.chars[who];
  const m = o.members.find((x) => x.who === who && x.status === "active")!;
  m.status = "rebelled"; m.tick = w.tick;
  c.is_villainous = false; c.faction = "good"; c.loyalty = 50; c.mood = "relieved";
  const mates = activeMembers(o).map((x) => w.chars[x.who]);
  for (const t of mates) if (!["partner", "parent", "child", "sibling"].includes(c.rels[t.id]?.kind)) relate(w, c.id, t.id, "former_teammate", rng.int(-50, 10));
  const friend = rng.pick(activeAdults(w).filter((x) => !x.is_villainous && x.id !== who && !c.rels[x.id]));
  if (friend) relate(w, who, friend.id, "friend", 45);
  const conv = openConv(w, { kind: "ai_to_ai", title: `${c.name} leaves ${o.name}`, members: [who, ...mates.slice(0, 3).map((t) => t.id)], mine: false, hood: c.hood, place: "a secret base" });
  say(w, conv, who, `I'm done with ${o.name}. I'm going back to the good side, and I mean it.`);
  rebellionReactions(rng, c.name, o.name).slice(0, mates.length).forEach((t, i) => say(w, conv, mates[i].id, t));
  const text = `${c.name} rebelled against ${o.name} and returned to the good side.`;
  orgNote(w, o, text); log(w, "rebellion", text, [who], c.hood);
}

export const openTakeovers = (w: World) => w.takeovers.filter((t) => t.status !== "restored");
const step = (w: World, t: Takeover, text: string, who: string[] = []) => { t.log.push({ tick: w.tick, text }); log(w, "takeover", text, who, t.hood); };
export function sendPolice(w: World, rng: Rng, t: Takeover) {
  const squad = rng.pickN(officers(w).filter((o) => !t.police.includes(o.id)), 3);
  t.police.push(...squad.map((o) => o.id));
  for (const o of squad) { o.at = t.hood; o.activity = "responding to a takeover"; }
  if (t.status === "occupied") t.status = "police_response";
  step(w, t, `${squad.length} officers were sent to ${w.hoods[t.hood].name}.`, squad.map((o) => o.id));
}
export function negotiateTakeover(w: World, rng: Rng, t: Takeover, odds: number): boolean {
  const o = w.orgs.find((x) => x.id === t.org)!;
  const h = w.hoods[t.hood];
  if (t.status !== "negotiating") { t.status = "negotiating"; step(w, t, `Negotiations opened with ${o.name}.`); }
  if (!rng.chance(odds)) { t.log.push({ tick: w.tick, text: "Talks continue over a very long table." }); return false; }
  t.status = "restoring"; h.status = "restoring"; h.controlledBy = null;
  step(w, t, `${o.name} agreed to leave ${h.name}. Repairs begin.`);
  return true;
}
export function repair(w: World, rng: Rng, t: Takeover, amount: number) {
  const h = w.hoods[t.hood];
  t.damage = h.damage = Math.max(0, t.damage - amount);
  if (t.damage > 0) { t.log.push({ tick: w.tick, text: `Repairs cut the damage to ${t.damage}%.` }); return; }
  t.status = "restored"; h.status = "normal"; h.controlledBy = null;
  step(w, t, `${h.name} is fully restored.`);
  const o = w.orgs.find((x) => x.id === t.org)!;
  const officer = rng.pick(officers(w).filter((x) => x.id !== o.leader));
  if (officer) fileReport(w, officer.id, o.leader, `leading the takeover of ${h.name}`);
}
export function takeoverTick(w: World, rng: Rng) {
  for (const t of openTakeovers(w)) {
    if (!rng.chance(0.4)) continue;
    if (t.status === "occupied") sendPolice(w, rng, t);
    else if (t.status === "police_response") negotiateTakeover(w, rng, t, 0);
    else if (t.status === "negotiating") negotiateTakeover(w, rng, t, 0.5);
    else repair(w, rng, t, rng.int(6, 15));
  }
  if (!rng.chance(0.012)) return;
  const strong = w.orgs.filter((o) => !o.disbanded && activeMembers(o).length >= 3 && !openTakeovers(w).some((t) => t.org === o.id));
  const o = rng.pick(strong);
  const h = rng.pick(Object.values(w.hoods).filter((x) => x.status === "normal"));
  if (!o || !h) return;
  const damage = rng.int(15, 40);
  h.status = "occupied"; h.damage = damage; h.controlledBy = o.id;
  const t: Takeover = { id: uid(w, "x"), org: o.id, hood: h.id, status: "occupied", damage, police: [], start: w.tick, log: [] };
  w.takeovers.push(t);
  orgNote(w, o, `Took over ${h.name}.`);
  step(w, t, `${o.name} took over ${h.name}. Fictional damage: ${damage}%.`, [o.leader]);
}
