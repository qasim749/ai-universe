// Template dialogue: varied, personality-driven, zero API cost.
import type { Rng } from "@/lib/rng";

export type Speaker = {
  id: string;
  name: string;
  category_id: string;
  speaking_style: string;
  interests: string[];
  hobbies: string[];
  preferences?: { favouriteFood?: string; favouritePlace?: string };
  is_villainous?: boolean;
  life_stage?: string;
};

export type Context = {
  neighbourhood?: string;
  climate?: string;
  news?: string[]; // recent city events
  topic?: string;
};

const OPENERS: Record<string, string[]> = {
  cheerful: ["Good day, {other}! Isn't {hood} glowing today?", "{other}! I was hoping I'd bump into you!", "Hello hello, {other}! Got a minute for a sunny chat?"],
  scholarly: ["{other}, did you know there's a fascinating fact about {interest}?", "Ah, {other}. I've been researching {interest} again.", "Greetings, {other}. I have a question about {interest}."],
  adventurous: ["{other}! I just got back from the far edge of {hood}.", "Want to explore something new with me, {other}?", "{other}, I found a path nobody's mapped yet!"],
  artistic: ["{other}, the light on {place} today was pure inspiration.", "I'm working on a piece about {interest}, {other}.", "{other}, if today were a colour, what would it be?"],
  caring: ["How are you holding up, {other}?", "{other}! Have you eaten? I made extra {food}.", "I was just thinking about you, {other}. Everything alright?"],
  mischievous: ["{other}… don't look now, but I may have rearranged the garden gnomes.", "Psst, {other}. Want to hear a harmless secret?", "{other}! Guess what I hid in the bakery? Kidding. Mostly."],
  stoic: ["{other}.", "Evening, {other}. Quiet day.", "{other}. Walk with me."],
  eccentric: ["{other}! I've invented a new holiday. It's about {interest}.", "Do clouds have opinions, {other}? I think they do.", "{other}, I bottled a sunrise sound this morning."],
  ambitious: ["{other}, I've got a plan for {hood} and I want you in.", "Big idea, {other}: a whole festival dedicated to {interest}.", "{other}, have you seen the council's project list?"],
  romantic: ["{other}, isn't {place} lovely at this hour?", "I wrote a poem about {interest} — may I read it to you, {other}?", "Oh, {other}, the evenings here feel like a story."],
  sporty: ["{other}! Race you to {place}!", "Morning, {other}! Did you hit your steps today?", "{other}, we need a team for the next tournament."],
  villainous: ["Ah, {other}. Fate brings you to me at last.", "{other}… have you ever wanted more from {hood}?", "Come closer, {other}. My plans are… magnificent."],
};

const RESPONSES = [
  "Ha! Honestly, {first}, that's the best thing I've heard all day.",
  "Funny you say that — I've been obsessed with {interest} lately.",
  "I'm alright. Busy with {hobby}, as usual.",
  "You always know how to start a conversation, {first}.",
  "Only if there's {food} involved.",
  "Hmm. Tell me more, but slowly.",
  "I saw something about that near {place}!",
  "Oh, absolutely. Count me in.",
  "Let's not get carried away… but yes, I'm curious.",
  "That reminds me of my last trip to {place}.",
];

const NEWS_LINES = [
  "Did you hear? {news}",
  "Everyone's talking about it: {news}",
  "I can't stop thinking about the news — {news}",
  "Apparently {news} What do you make of that?",
];

const CLOSERS = [
  "Let's catch up at {place} later.",
  "Same time tomorrow?",
  "I'll tell the others. See you around!",
  "Right, I'm off to do some {hobby}.",
  "Thanks for the chat, {other}.",
  "Mind how you go.",
  "Let's invite a few friends next time.",
];

const VILLAIN_LINES = [
  "Every great neighbourhood needs a firm, theatrical hand… mine.",
  "My organisation is always looking for talent. Think about it.",
  "The council won't see it coming. Purely metaphorically, of course.",
];

const KID_LINES = [
  "Can we play tag? Pleeease?", "I drew a dragon today!", "Is it snack time yet?", "My teacher says I'm good at {interest}!",
];

function styleWrap(rng: Rng, style: string, text: string): string {
  const s = style.toLowerCase();
  if (s.includes("question") && !text.endsWith("?")) return text.replace(/[.!]?$/, ", don't you think?");
  if (s.includes("nautical") && rng.chance(0.5)) return `${text} Steady as she goes.`;
  if (s.includes("cooking") && rng.chance(0.5)) return `${text} It's all in the seasoning.`;
  if (s.includes("third person")) return text.replace(/\bI\b/, "this one");
  if (s.includes("whispers")) return `*whispers* ${text}`;
  if (s.includes("theatrical")) return `${text.replace(/[.]$/, "!")} Behold!`;
  if (s.includes("commentator") && rng.chance(0.6)) return `And here we go — ${text}`;
  if (s.includes("invented words") && rng.chance(0.6)) return `${text} Utterly flimbulous.`;
  if (s.includes("short")) return text.split(/(?<=[.!?])\s/)[0];
  if (s.includes("darling") && rng.chance(0.6)) return `${text} Darling.`;
  if (s.includes("pauses")) return text.replace(/, /, "… ");
  if (s.includes("rhymes") && rng.chance(0.5)) return `${text} Oh my, oh me — how fun to be!`;
  return text;
}

function fill(rng: Rng, template: string, me: Speaker, other: Speaker, ctx: Context, first: Speaker): string {
  return template
    .replaceAll("{other}", other.name)
    .replaceAll("{first}", first.name)
    .replaceAll("{hood}", ctx.neighbourhood ?? "the city")
    .replaceAll("{interest}", rng.pick(me.interests.length ? me.interests : ["life"]))
    .replaceAll("{hobby}", rng.pick(me.hobbies.length ? me.hobbies : ["reading"]))
    .replaceAll("{food}", me.preferences?.favouriteFood ?? "soup")
    .replaceAll("{place}", me.preferences?.favouritePlace ?? "the plaza")
    .replaceAll("{news}", ctx.news?.length ? rng.pick(ctx.news) : "the city is busier than ever.");
}

/** Generate a short multi-speaker exchange. */
export function generateExchange(rng: Rng, speakers: Speaker[], ctx: Context, lines = 4): { speakerId: string; text: string }[] {
  const out: { speakerId: string; text: string }[] = [];
  const first = speakers[0];
  for (let i = 0; i < lines; i++) {
    const me = speakers[i % speakers.length];
    const other = speakers[(i + 1) % speakers.length];
    let template: string;
    if (me.life_stage && me.life_stage !== "adult") template = rng.pick(KID_LINES);
    else if (i === 0) template = rng.pick(OPENERS[me.category_id] ?? OPENERS.cheerful);
    else if (i === lines - 1) template = rng.pick(CLOSERS);
    else if (ctx.news?.length && rng.chance(0.45)) template = rng.pick(NEWS_LINES);
    else if (me.is_villainous && rng.chance(0.4)) template = rng.pick(VILLAIN_LINES);
    else template = rng.pick(RESPONSES);
    out.push({ speakerId: me.id, text: styleWrap(rng, me.speaking_style, fill(rng, template, me, other, ctx, first)) });
  }
  return out;
}

/** A single reply to a human message, used when AI calls are unavailable. */
export function templateReply(rng: Rng, me: Speaker, userName: string, userText: string, ctx: Context): string {
  const asked = userText.trim().endsWith("?");
  const pool = asked
    ? [`Good question, ${userName}. If you ask me, it all comes back to {interest}.`, "Hmm, I'd have to think about that over some {food}.", "Honestly? I'm not sure — but let's find out together.", "Ask me again at {place}, I think better there."]
    : [`I hear you, ${userName}.`, "That's wonderful to hear!", "Ha, you sound just like my neighbour.", "Tell me more — I'm all ears.", "That reminds me of {interest}.", "Ooh. Should we tell the others?"];
  return styleWrap(rng, me.speaking_style, fill(rng, rng.pick(pool), me, { ...me, name: userName }, ctx, me));
}

/** Lines reacting to a teammate rebelling. */
export function rebellionReactions(rng: Rng, rebel: string, org: string): string[] {
  return rng.pickN([
    `${rebel}?! Leaving ${org}? After everything?`,
    `Let them go. ${org} is stronger without doubters.`,
    `I… honestly understand, ${rebel}. Good luck out there.`,
    `This is a betrayal of epic, theatrical proportions!`,
    `We'll remember this, ${rebel}. Fondly or otherwise.`,
  ], 3);
}
