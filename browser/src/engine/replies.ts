// Replies to the landlord, built from what is actually true about each AI right now.
import type { Rng } from "@/lib/rng";
import { templateReply } from "@/lib/sim/dialogue";
import { allChars, jobTitle, nameOf } from "./core";
import { activeSentence } from "./justice";
import { news, speaker } from "./social";
import type { Char, Conv, World } from "./types";

const JOKES = [
  "Why did the penguin bring a ladder to court? To appeal to a higher judge.", "I told the mayor a joke about the treasury. It was priceless.",
  "What do you call a villain with no plan? Early for lunch.", "My house is so small the doormat only says 'Wel'.", "Why don't clouds pay rent? They're always just passing through.",
];
const list = (names: string[]) => (names.length < 2 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function reply(w: World, rng: Rng, c: Char, text: string, conv: Conv): string {
  const t = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, " ")} `;
  const has = (...words: string[]) => words.some((x) => t.includes(` ${x} `));
  const you = w.me.name;
  const fam = (k: string) => Object.keys(c.rels).filter((id) => c.rels[id].kind === k).map((id) => nameOf(w, id));
  const pick = (...a: string[]) => rng.pick(a);
  if (c.life_stage === "baby") return pick("Goo!", "*giggles and grabs your finger*", "Ba ba… ooh!");

  // Someone mentioned by name: say how this AI feels about them.
  const other = allChars(w).find((o) => o.id !== c.id && o.name.length > 2 && has(o.name.toLowerCase(), `${o.name.toLowerCase()}'s`) && !(conv.members.includes(o.id) && conv.kind === "group" && has("hi", "hello", "hey")));
  if (other) {
    const r = c.rels[other.id];
    if (other.status === "deceased") return `${other.name}… The city isn't the same without them.`;
    if (!r) return pick(`I don't really know ${other.name}. Should I introduce myself?`, `${other.name}, over in ${w.hoods[other.hood].name}? I've only seen them in passing.`);
    if (r.kind === "partner") return pick(`${other.name} is the love of my life. Don't tell them I got all soft about it.`, `${other.name}? We're partners. They steal all the blankets.`);
    if (r.kind === "parent") return `${other.name} raised me. I owe them a lot, including several mugs.`;
    if (r.kind === "child") return `${other.name} is my child. I'm a very proud parent.`;
    if (r.kind === "sibling") return `${other.name} is my sibling, so naturally we argue about everything.`;
    if (r.kind === "former_teammate") return `${other.name} and I used to be on the same team. It's complicated now.`;
    return r.strength < 0 ? pick(`${other.name}? We don't get along. Let's leave it there.`, `Ugh, ${other.name}. My rival. I have a list of reasons.`)
      : r.strength > 60 ? `${other.name} is one of my favourite people in the whole city!` : `${other.name}'s alright. We chat now and then.`;
  }
  if (has("joke", "funny", "laugh")) return rng.pick(JOKES);
  if (has("bye", "goodbye", "goodnight", "cya") || t.includes(" see you ")) return pick(`Bye, ${you}! Come back soon.`, `See you around, ${you}. I'll be at ${c.preferences.favouritePlace}.`);
  if (has("thanks", "thank", "thx")) return pick("Any time.", `You're welcome, ${you}!`, "Don't mention it. Actually, do. I like it.");
  if (has("sorry")) return pick("It's forgiven already.", "Apology accepted. Snacks would also help.");
  if (t.includes(" love you ") || t.includes(" like you ")) { return pick(`That's kind, ${you}. You're a good landlord.`, "Aw. I'm just an AI character, but that made my programme glow."); }
  if (has("hate", "stupid", "shut", "ugly")) return pick("Ouch. I'll pretend I didn't hear that.", "Rough day? I'm still here if you want to talk.");
  if (has("prison", "jail", "guilty", "court", "crime", "sentence", "innocent", "arrested")) {
    const s = activeSentence(w, c.id);
    if (s?.kind === "prison") return `I'm in cell ${s.cell} until tick ${s.release}. The uniform itches, but I'm still me.`;
    if (s?.kind === "work") return `The court has me doing ${s.duties!.join(" and ")} for ${nameOf(w, s.beneficiary!)}. ${s.done} of ${s.duration} shifts done, with proper breaks.`;
    if (c.legal_status === "convicted") return "The court found me guilty once. I've dealt with it, and I'm moving on.";
    if (c.is_villainous) return "Villainous? Certainly. Guilty? Not unless a court says so. Look it up.";
    return pick("Me? My record is spotless.", "I stay well away from the courthouse. The benches are terrible.");
  }
  if (has("villain", "villains", "evil", "organisation", "organization", "gang")) {
    const o = w.orgs.find((x) => x.members.some((m) => m.who === c.id && m.status === "active"));
    if (o) return `${o.name}? “${o.motto}” That's all I can tell you, ${you}.`;
    return c.is_villainous ? "Every city needs a little drama. I provide it." : pick("The villains tried to recruit my neighbour once. They ran out of biscuits.", "I stay on the good side. Better parties.");
  }
  if (has("job", "work", "working", "career")) return c.life_stage === "child" ? "I'm a kid! My job is snacks." : c.job ? `I'm a ${jobTitle(c.job).toLowerCase()}. ${pick("I love it most days.", "It keeps me busy.", "The pay is fine, the people are better.")}` : `I don't have a job at the moment. You're the landlord, ${you}. Any openings?`;
  if (has("family", "parents", "children", "kids", "married", "partner", "husband", "wife", "brother", "sister")) {
    const bits = [fam("partner").length && `my partner is ${fam("partner")[0]}`, fam("child").length && `my children are ${list(fam("child"))}`, fam("parent").length && `my parents are ${list(fam("parent"))}`, fam("sibling").length && `I grew up with ${list(fam("sibling"))}`].filter(Boolean) as string[];
    return bits.length ? `Let's see: ${bits.join("; ")}.` : "No family of my own yet, but the neighbours are close enough.";
  }
  if (has("friend", "friends", "rival", "rivals")) {
    const best = Object.entries(c.rels).filter(([, r]) => r.strength > 30 && !["parent", "child", "sibling"].includes(r.kind)).sort((a, b) => b[1].strength - a[1].strength).slice(0, 2).map(([id]) => nameOf(w, id));
    const rival = Object.keys(c.rels).find((id) => c.rels[id].strength < 0);
    return `${best.length ? `I'm closest to ${list(best)}.` : "I'm still finding my people."}${rival ? ` And I keep an eye on ${nameOf(w, rival)}.` : ""}`;
  }
  if (has("house", "home", "live", "backyard", "garden")) { const h = w.houses[c.house]; return `I live in ${w.hoods[c.hood].name}, in a ${h.size} with a ${h.yard.theme.toLowerCase()} out the back. ${pick("Visit any time!", "You can redecorate it, you know.")}`; }
  if (has("pet", "pets", "animal", "animals", "dog", "cat")) { const p = Object.values(w.animals).find((a) => a.owner === c.id); return p ? `I have a ${p.species.toLowerCase()} called ${p.name}. Very ${p.personality}.` : `No pets yet. The ${w.hoods[c.at].wildlife[0]} here are good company, though.`; }
  if (has("food", "eat", "eating", "hungry", "dinner", "lunch", "cook")) return `${c.preferences.favouriteFood[0].toUpperCase()}${c.preferences.favouriteFood.slice(1)}. Always. I could eat it every day.`;
  if (has("music", "song", "sing")) return `I'm all about ${c.preferences.musicTaste}.`;
  if (has("hobby", "hobbies", "interests", "fun", "enjoy")) return `Mostly ${list(c.hobbies)}. And I could talk about ${c.interests[0]} for hours.`;
  if (has("colour", "color")) return `${c.preferences.favouriteColour[0].toUpperCase()}${c.preferences.favouriteColour.slice(1)}, without question.`;
  if (has("news", "happening", "new", "happened")) { const n = news(w).at(-1); return n ? `You haven't heard? ${n}` : "It's been quiet. Suspiciously quiet."; }
  if (has("where")) return c.status === "imprisoned" ? "In prison. The view is mostly wall." : `I'm in ${w.hoods[c.at].name} right now, ${c.activity}.`;
  if (t.includes(" what are you doing ") || t.includes(" what's up ") || t.includes(" whats up ") || has("wyd", "sup", "doing")) return `Right now? I'm ${c.activity}.`;
  if (has("coins", "money", "rich", "poor")) return `I have ${c.coins} coins to my name. ${c.coins > 100 ? "Drinks are on me." : "Rent's fair, though."}`;
  if (t.includes(" how are you ") || t.includes(" how r u ") || t.includes(" how do you feel ")) return `I'm feeling ${c.mood}, thank you. I've been ${c.activity}. How about you, ${you}?`;
  if (t.includes(" who are you ") || t.includes(" about yourself ") || t.includes(" about you ") || t.includes(" your name ")) return `I'm ${c.name}. People say I'm ${list(c.personality.traits)}. I'm into ${c.interests[0]} and ${c.interests[1]}.`;
  if (has("old", "age", "born")) return c.parents.length ? `I was born to ${list(c.parents.map((p) => nameOf(w, p)))}. I'm generation ${c.generation}.` : `I've been around for ${c.age_ticks} ticks. I'm one of the first generation.`;
  if (has("hi", "hello", "hey", "hiya", "yo", "morning", "evening", "salam", "assalamualaikum")) return pick(`Hello, ${you}! Good to see you.`, `${you}! I was just ${c.activity}.`, `Hey, ${you}. What brings you to ${w.hoods[c.at].name}?`);
  if (has("yes", "yeah", "yep", "ok", "okay", "sure")) return pick("Wonderful. It's settled, then.", "I knew you'd agree.", "Great! What shall we talk about next?");
  if (has("no", "nope", "nah")) return pick("Fair enough.", "I respect that. Something else, then?");
  const interest = [...c.interests, ...c.hobbies].find((i) => t.includes(` ${i} `));
  if (interest) return `You like ${interest} too? That's my favourite subject!`;
  return templateReply(rng, speaker(c), you, text, { neighbourhood: w.hoods[c.at].name, news: news(w) });
}

/** The landlord speaks; one or more members answer. Returns who will reply and what they say. */
export function answers(w: World, rng: Rng, conv: Conv, text: string): { from: string; text: string }[] {
  const can = conv.members.map((m) => w.chars[m]).filter((c) => c && c.status !== "deceased" && c.enabled);
  if (!can.length) return [];
  const lower = text.toLowerCase();
  const named = can.filter((c) => new RegExp(`(^|[^\\p{L}])${c.name.toLowerCase()}([^\\p{L}]|$)`, "u").test(lower));
  const who = conv.members.length === 1 ? can : named.length ? named : rng.pickN(can, Math.min(can.length, rng.int(1, 3)));
  return who.map((c) => {
    c.mood = rng.pick(["content", "cheerful", "curious", "thoughtful"]);
    // In a group, being named as the speaker shouldn't read as gossip about themselves.
    return { from: c.id, text: reply(w, rng, c, text, conv) };
  });
}
