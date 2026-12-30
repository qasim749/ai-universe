// Everything the landlord can do. Each returns an error message, or null when it worked.
import type { JobKind } from "@/lib/world/content";
import { JOB_DEFS } from "@/lib/world/content";
import { answers } from "./replies";
import { HOUSE_SIZES, ITEM, POLICIES, PROJECTS, TRIVIA, type EventKind, type HouseSize, type PolicyId, type ProjectKind } from "./catalog";
import { allChars, buildHouse, jobTitle, log, moveCoins, nameOf, openConv, say } from "./core";
import { fileAppeal, fileReport, negotiate } from "./justice";
import { negotiateTakeover, repair, sendPolice, startStory } from "./social";
import { act, rng } from "./store";
import { makeEvent, startProject } from "./tick";
import type { Char, World } from "./types";

type Err = string | null;
export const chatWith = (ids: string[], title?: string): string => act((w) => {
  if (ids.length === 1) { const old = w.convs.find((v) => v.kind === "direct" && v.mine && v.members[0] === ids[0]); if (old) { old.archived = false; return old.id; } }
  const names = ids.map((i) => nameOf(w, i));
  return openConv(w, { kind: ids.length === 1 ? "direct" : "group", title: title?.trim().slice(0, 60) || names.slice(0, 4).join(", "), members: ids, mine: true, hood: w.chars[ids[0]].at }).id;
});
export function send(convId: string, text: string, typing: (who: string | null) => void) {
  const queue = act((w) => {
    const v = w.convs.find((x) => x.id === convId)!;
    if (!v.mine) { v.mine = true; say(w, v, "narrator", `${w.me.name} joined the conversation.`); }
    say(w, v, "me", text);
    return answers(w, rng, v, text);
  });
  const next = () => {
    const r = queue.shift();
    if (!r) return typing(null);
    typing(r.from);
    setTimeout(() => {
      act((w) => { const v = w.convs.find((x) => x.id === convId); if (v) say(w, v, r.from, r.text, !location.hash.endsWith(convId)); });
      next();
    }, 500 + Math.min(1400, r.text.length * 14));
  };
  next();
}
export const invite = (convId: string, who: string) => act((w) => {
  const v = w.convs.find((x) => x.id === convId)!;
  if (v.members.includes(who)) return;
  v.members.push(who); if (v.kind !== "story") v.kind = "group"; v.mine = true;
  if (v.title === nameOf(w, v.members[0])) v.title = v.members.map((m) => nameOf(w, m)).join(", ");
  say(w, v, "narrator", `${w.me.name} invited ${nameOf(w, who)}.`);
  say(w, v, who, rng.pick(["Hello everyone! What did I miss?", "Thanks for the invite!", "Oh good, I was hoping someone would ask."]));
});
export const patchConv = (id: string, p: { archived?: boolean; unread?: number }) => act((w) => { Object.assign(w.convs.find((x) => x.id === id) ?? {}, p); });
export const toggleAi = (id: string) => act((w) => { w.chars[id].enabled = !w.chars[id].enabled; });
export const patchSettings = (p: Partial<World["settings"]>) => act((w) => { Object.assign(w.settings, p); });
export const rename = (n: string) => act((w) => { if (n.trim()) w.me.name = n.trim().slice(0, 24); });
export const story = (hood: string, theme: string) => act((w) => startStory(w, rng, hood, theme)?.id ?? null);

export const buy = (id: string): Err => act((w) => {
  const it = ITEM.get(id);
  if (!it || !moveCoins(w, "me", -it.price, "purchase", `Bought: ${it.name}`)) return "You don't have enough coins for that.";
  w.me.items[id] = (w.me.items[id] ?? 0) + 1; return null;
});
export const giveDecor = (item: string, who: string): Err => act((w) => {
  const c = w.chars[who];
  if (!c || !(w.me.items[item] > 0) || ITEM.get(item)?.kind !== "avatar_decor") return "You don't own that yet.";
  if (c.decor.includes(item)) return `${c.name} already wears one.`;
  w.me.items[item]--; c.decor.push(item); c.mood = "delighted";
  log(w, "shop", `${w.me.name} gave ${c.name} a gift: ${ITEM.get(item)!.name.toLowerCase()}.`, [who]); return null;
});
export const takeDecor = (item: string, who: string) => act((w) => { const c = w.chars[who]; if (c.decor.includes(item)) { c.decor = c.decor.filter((d) => d !== item); w.me.items[item] = (w.me.items[item] ?? 0) + 1; } });

export const placeItem = (houseId: string, itemId: string, area: "room" | "backyard", room: number, x: number, y: number): string => act((w) => {
  const it = ITEM.get(itemId)!;
  if (it.price > 0) { if (!(w.me.items[itemId] > 0)) throw new Error("Buy this in the shop first."); w.me.items[itemId]--; }
  const id = `i${(w.nextId++).toString(36)}`;
  w.houses[houseId].items.push({ id, item_id: itemId, area, room_index: room, x, y, rotation: 0 });
  return id;
});
export const moveItem = (houseId: string, id: string, x: number, y: number, rotation: number) => act((w) => { const i = w.houses[houseId].items.find((q) => q.id === id); if (i) Object.assign(i, { x, y, rotation }); });
export const removeItem = (houseId: string, id: string) => act((w) => {
  const h = w.houses[houseId]; const i = h.items.find((q) => q.id === id); if (!i) return;
  h.items = h.items.filter((q) => q !== i);
  if ((ITEM.get(i.item_id)?.price ?? 0) > 0) w.me.items[i.item_id] = (w.me.items[i.item_id] ?? 0) + 1;
});
export const paintHouse = (id: string, p: { name?: string; wall?: string; roof?: string; door?: string; theme?: string; room?: number; floor?: string; roomWall?: string }) => act((w) => {
  const h = w.houses[id];
  if (p.name?.trim()) h.name = p.name.trim().slice(0, 50);
  if (p.wall) h.wall = p.wall; if (p.roof) h.roof = p.roof; if (p.door) h.door = p.door; if (p.theme) h.yard.theme = p.theme;
  if (p.room != null) { if (p.floor) h.rooms[p.room].floor = p.floor; if (p.roomWall) h.rooms[p.room].wall = p.roomWall; }
});
export const build = (hood: string, size: HouseSize): { id?: string; error?: string } => act((w) => {
  const s = HOUSE_SIZES.find((x) => x.size === size)!;
  if (!moveCoins(w, "me", -s.price, "purchase", `Built a ${size}`)) return { error: `A ${size} costs ${s.price} coins. You have ${w.me.coins}.` };
  const h = buildHouse(w, rng, w.hoods[hood], null, size, true);
  log(w, "construction", `${w.me.name} built a ${size} in ${w.hoods[hood].name}.`, [], hood);
  return { id: h.id };
});
export const housePrice = (size: HouseSize) => Math.round(HOUSE_SIZES.find((x) => x.size === size)!.price * 0.8);
export const buyHouse = (id: string): Err => act((w) => {
  const h = w.houses[id];
  if (h.owner || h.mine) return "That home isn't for sale.";
  if (!moveCoins(w, "me", -housePrice(h.size), "purchase", `Bought a ${h.size}`)) return "You don't have enough coins for that.";
  h.mine = true; h.name = `${w.me.name}'s ${h.style}`; return null;
});

export const createEvent = (e: { title: string; kind: EventKind; description: string; hood: string; prize: number }): { id?: string; error?: string } => act((w) => {
  const prize = Math.floor(e.prize);
  if (!e.title.trim()) return { error: "Give your event a name." };
  if (!(prize >= 0) || !moveCoins(w, "me", -prize, "event_prize", `Prize pot: ${e.title.slice(0, 40)}`)) return { error: `The prize must be between 0 and your ${w.me.coins} coins.` };
  const ev = makeEvent(w, rng, { ...e, prize, title: e.title.trim().slice(0, 60), description: e.description.trim().slice(0, 400), by: "me" }, 1, 10);
  log(w, "event", `${w.me.name} announced “${ev.title}” in ${w.hoods[e.hood].name}.`, [], e.hood);
  return { id: ev.id };
});
export const enterEvent = (id: string, text: string, picks?: number[]) => act((w) => {
  const e = w.events.find((x) => x.id === id);
  if (!e || e.status !== "running" || e.entries.some((n) => n.who === "me")) return;
  const right = picks && e.trivia ? e.trivia.filter((q, i) => TRIVIA[q].answer === picks[i]).length : 0;
  const words = new Set(text.toLowerCase().split(/\s+/).filter((x) => x.length > 2)).size;
  const score = picks ? right * 20 : Math.min(100, 40 + Math.min(35, words * 2) + rng.int(0, 25));
  e.entries.push({ who: "me", score, text: picks ? `Got ${right} of 5 right.` : text.trim().slice(0, 500) });
});

export const setJob = (who: string, kind: JobKind | null): Err => act((w) => {
  const def = JOB_DEFS.find((j) => j.kind === kind);
  const c: Char | undefined = w.chars[who];
  if (who !== "me" && (!c || c.life_stage !== "adult" || c.status !== "active")) return "Only active adults can work.";
  if (def) {
    const held = allChars(w).filter((x) => x.job === kind && x.status !== "deceased" && x.id !== who);
    if (kind === "mayor") { for (const m of held) m.job = null; if (w.me.job === "mayor") w.me.job = null; }
    else if (held.length + (w.me.job === kind && who !== "me" ? 1 : 0) >= def.positions) return `All ${def.positions} ${def.title.toLowerCase()} positions are filled.`;
  }
  if (who === "me") w.me.job = kind; else c.job = kind;
  log(w, "job", kind ? `${nameOf(w, who)} became ${jobTitle(kind).toLowerCase()}, by order of the landlord.` : `${nameOf(w, who)} left their job.`, c ? [who] : []);
  return null;
});
export const fund = (amount: number): Err => act((w) => { if (!(amount > 0) || !moveCoins(w, "me", -amount, "project_funding", "Gift to the city treasury")) return "You don't have enough coins for that."; w.treasury += amount; return null; });
export const project = (kind: ProjectKind, hood: string | null): Err => act((w) => {
  const def = PROJECTS.find((p) => p.kind === kind)!;
  if (w.treasury < def.cost) return `The treasury needs ${def.cost} coins for that. It has ${w.treasury}.`;
  return startProject(w, rng, kind, kind === "neighbourhood" ? null : hood, "me") ? null : "Every builder is busy. Wait for a project to finish or hire more builders.";
});
export const policy = (id: PolicyId) => act((w) => {
  const on = !w.policies.includes(id); const p = POLICIES.find((x) => x.id === id)!;
  w.policies = on ? [...w.policies, id] : w.policies.filter((x) => x !== id);
  log(w, "government", `The landlord ${on ? "introduced" : "ended"} ${p.label.toLowerCase()}.`);
});

export const report = (who: string, charge: string): { id?: string; error?: string } => act((w) => { const c = fileReport(w, "me", who, charge); return c ? { id: c.id } : { error: "There is already an open case against them, or they can't be reported." }; });
export const appeal = (id: string): Err => act((w) => (fileAppeal(w, w.sentences.find((s) => s.id === id)!, "The landlord asks the court to look again.") ? null : "This sentence can't be appealed."));
export const prisonTalk = (id: string): string => act((w) => {
  const s = w.sentences.find((x) => x.id === id)!;
  if (s.kind !== "prison" || s.status !== "active" || w.chars[s.who].status !== "imprisoned") return "No talks are possible right now.";
  if (s.log?.some((l) => l.tick === w.tick && l.text.startsWith("Met"))) return "You've already met this tick. Try again on the next one.";
  return negotiate(w, rng, s) === "released" ? "Early release agreed. They go home on the next tick." : `Good meeting. Conduct is now ${s.conduct}/100. Early release needs 80, plus half the term served.`;
});
export const resolveComplaint = (id: string, i: number) => act((w) => { const s = w.sentences.find((x) => x.id === id)!; s.complaints![i].resolved = true; s.conduct = Math.min(100, (s.conduct ?? 50) + 3); });
export const takeoverAct = (id: string, what: "police" | "talk" | "repair"): Err => act((w) => {
  const t = w.takeovers.find((x) => x.id === id)!;
  if (what === "police" && t.status !== "restoring" && t.status !== "restored") sendPolice(w, rng, t);
  else if (what === "talk" && t.status !== "restoring" && t.status !== "restored") { if (!negotiateTakeover(w, rng, t, Math.min(0.8, 0.2 + t.police.length * 0.07))) return "They're still thinking about it. More police makes agreement likelier."; }
  else if (what === "repair" && t.status === "restoring") { if (w.treasury < 60) return "Repairs cost 60 coins from the treasury."; w.treasury -= 60; repair(w, rng, t, 20); }
  return null;
});

export const adopt = (id: string, name: string): Err => act((w) => {
  const a = w.animals[id];
  if (a.owner) return "They already have a home.";
  a.owner = "me"; a.habitat = "home"; a.name = name.trim().slice(0, 24) || a.name;
  log(w, "animal", `${w.me.name} adopted ${a.name} the ${a.species.toLowerCase()}.`, [], a.hood); return null;
});
export const renamePet = (id: string, name: string) => act((w) => { if (w.animals[id].owner === "me" && name.trim()) w.animals[id].name = name.trim().slice(0, 24); });
