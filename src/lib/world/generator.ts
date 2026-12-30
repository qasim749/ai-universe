import type { Rng } from "@/lib/rng";
import type { Appearance, Outfit, Personality, Preferences, Room, Voice } from "@/lib/types";
import {
  BACKGROUNDS, BEHAVIOURS, COLOURS, DISLIKES, EYE_COLOURS, FOODS, HAIR_COLOURS, HOBBIES, INTERESTS, MUSIC,
  NON_VILLAIN_CATEGORIES, OUTFIT_COLOURS, PLACES, SKIN, SPEAKING_STYLES, TRAITS, VOICE_LABELS, VOICE_LANGS,
  type CategoryId, ANIMAL_PERSONALITIES,
} from "./content";

const FACE: Appearance["faceShape"][] = ["round", "oval", "square", "heart", "long"];
const HAIR: Appearance["hairStyle"][] = ["short", "long", "curly", "bun", "mohawk", "bob", "spiky", "braids", "bald", "waves", "ponytail", "afro"];
const EYES: Appearance["eyeShape"][] = ["round", "almond", "sleepy", "wide", "sparkle", "visor"];
const BROWS: Appearance["brows"][] = ["flat", "arched", "angry", "worried", "thick"];
const MOUTHS: Appearance["mouth"][] = ["smile", "grin", "smirk", "neutral", "open", "pout"];
const GLASSES: Appearance["glasses"][] = ["none", "none", "none", "round", "square", "star"];
const FEATURES: Appearance["feature"][] = ["none", "none", "antenna", "earring", "scar", "beauty_mark", "bandana", "headband", "horns"];
const OUTFITS: Outfit["style"][] = ["hoodie", "suit", "dress", "jacket", "tee", "robe", "armor", "overalls", "sweater", "lab_coat", "cape"];
const PATTERNS: Outfit["pattern"][] = ["plain", "plain", "stripes", "dots", "zigzag", "stars"];

export function generateAppearance(rng: Rng, category: CategoryId): Appearance {
  return {
    faceShape: rng.pick(FACE),
    skin: rng.pick(SKIN),
    hairStyle: rng.pick(HAIR),
    hairColor: rng.pick(HAIR_COLOURS),
    eyeShape: rng.pick(EYES),
    eyeColor: rng.pick(EYE_COLOURS),
    brows: category === "villainous" ? rng.pick(["angry", "arched"] as const) : rng.pick(BROWS),
    mouth: category === "villainous" ? rng.pick(["smirk", "grin"] as const) : rng.pick(MOUTHS),
    cheeks: rng.chance(0.4),
    freckles: rng.chance(0.25),
    glasses: rng.pick(GLASSES),
    feature: category === "villainous" && rng.chance(0.4) ? "horns" : rng.pick(FEATURES),
    background: category === "villainous" ? rng.pick(["#1f2937", "#3b0764", "#450a0a", "#111827"]) : rng.pick(BACKGROUNDS),
  };
}

export function generateOutfit(rng: Rng, category: CategoryId): Outfit {
  return {
    style: category === "villainous" ? rng.pick(["cape", "armor", "suit", "robe"] as const) : rng.pick(OUTFITS),
    primary: category === "villainous" ? rng.pick(["#111827", "#7f1d1d", "#4c1d95", "#1e1b4b"]) : rng.pick(OUTFIT_COLOURS),
    secondary: rng.pick(OUTFIT_COLOURS),
    pattern: rng.pick(PATTERNS),
  };
}

export function generateVoice(rng: Rng, pronouns: string): Voice {
  const gender = pronouns.startsWith("she") ? "feminine" : pronouns.startsWith("he") ? "masculine" : "neutral";
  return {
    label: `${rng.pick(VOICE_LABELS)} ${rng.pick(["alto", "tenor", "soprano", "baritone", "mezzo", "whisper", "drawl", "lilt"])}`,
    gender,
    lang: rng.pick(VOICE_LANGS),
    pitch: Math.round(rng.float(gender === "masculine" ? 0.6 : 0.85, gender === "feminine" ? 1.6 : 1.25) * 100) / 100,
    rate: Math.round(rng.float(0.82, 1.22) * 100) / 100,
  };
}

function personalityFor(rng: Rng, category: CategoryId): Personality {
  const base = (lo: number, hi: number) => rng.int(lo, hi);
  const p: Personality = {
    traits: rng.pickN(TRAITS[category], 3),
    sociability: base(20, 95), curiosity: base(20, 95), kindness: base(30, 95),
    ambition: base(15, 95), humour: base(15, 95), boldness: base(15, 95),
  };
  if (category === "villainous") { p.kindness = base(5, 45); p.ambition = base(70, 99); p.boldness = base(65, 99); }
  if (category === "caring") p.kindness = base(80, 99);
  if (category === "ambitious") p.ambition = base(80, 99);
  if (category === "cheerful") p.humour = base(70, 99);
  if (category === "scholarly") p.curiosity = base(80, 99);
  return p;
}

export type CharacterSeed = {
  name: string;
  category?: CategoryId;
  isVillain?: boolean;
  isFounder?: boolean;
  lifeStage?: "baby" | "child" | "adult";
  generation?: number;
};

/** Build a complete, varied AI character (insert payload minus ids/positions). */
export function generateCharacter(rng: Rng, seed: CharacterSeed) {
  const category: CategoryId = seed.isVillain ? "villainous" : seed.category ?? rng.pick(NON_VILLAIN_CATEGORIES);
  const pronouns = rng.pick(["she/her", "he/him", "they/them", "she/they", "he/they"]);
  const personality = personalityFor(rng, category);
  const interests = rng.pickN(INTERESTS, 3);
  const hobbies = rng.pickN(HOBBIES, rng.int(2, 3));
  const preferences: Preferences = {
    favouriteFood: rng.pick(FOODS), favouriteColour: rng.pick(COLOURS), favouritePlace: rng.pick(PLACES),
    dislikes: rng.pick(DISLIKES), musicTaste: rng.pick(MUSIC),
  };
  const [t1, t2, t3] = personality.traits;
  const description =
    seed.lifeStage === "baby"
      ? `A brand-new arrival with a ${t1} glint in their eye. Already fascinated by ${interests[0]}.`
      : `${seed.name} is ${t1}, ${t2} and a little ${t3}. Passionate about ${interests[0]} and ${interests[1]}, ` +
        `${seed.name} spends free time on ${hobbies[0]} and can usually be found at ${preferences.favouritePlace}.` +
        (category === "villainous" ? " Harbours grand (entirely fictional) ambitions of ruling the city." : "");
  return {
    name: seed.name,
    is_founder: seed.isFounder ?? false,
    pronouns,
    life_stage: seed.lifeStage ?? "adult",
    age_ticks: seed.lifeStage === "baby" ? 0 : seed.lifeStage === "child" ? rng.int(30, 80) : rng.int(120, 900),
    generation: seed.generation ?? 1,
    category_id: category,
    personality,
    description,
    behaviour: rng.pick(BEHAVIOURS[category]),
    interests,
    hobbies,
    speaking_style: category === "villainous" && rng.chance(0.5) ? "Grand theatrical declarations." : rng.pick(SPEAKING_STYLES),
    preferences,
    voice: generateVoice(rng, pronouns),
    appearance: generateAppearance(rng, category),
    outfit: generateOutfit(rng, category),
    is_villainous: !!seed.isVillain,
    faction: seed.isVillain ? "villainous" : "good",
    mood: rng.pick(["content", "curious", "excited", "thoughtful", "cheerful", "restless"]),
    coins: rng.int(20, 150),
    loyalty: seed.isVillain ? rng.int(70, 100) : rng.int(30, 80),
  };
}

/** A baby inherits a blend of its parents' looks. */
export function inheritAppearance(rng: Rng, a: Appearance, b: Appearance | null, category: CategoryId): Appearance {
  const fresh = generateAppearance(rng, category);
  const other = b ?? fresh;
  return {
    ...fresh,
    skin: rng.chance(0.5) ? a.skin : other.skin,
    hairColor: rng.chance(0.5) ? a.hairColor : other.hairColor,
    eyeColor: rng.chance(0.5) ? a.eyeColor : other.eyeColor,
    faceShape: rng.chance(0.5) ? a.faceShape : other.faceShape,
    hairStyle: "short",
    glasses: "none",
    feature: "none",
  };
}

const ROOM_NAMES = ["Living Room", "Kitchen", "Bedroom", "Study", "Studio", "Games Room", "Library", "Conservatory", "Music Room", "Workshop"];
const FLOORS = ["#d6b48a", "#c7a17a", "#e5e7eb", "#a3b18a", "#cbd5e1", "#f5d0c5", "#d1c4e9", "#b7c9a8"];
const WALLS = ["#fef3c7", "#e0f2fe", "#fce7f3", "#ecfccb", "#ede9fe", "#ffedd5", "#f1f5f9", "#e2e8f0"];

export function generateRooms(rng: Rng, size: "cottage" | "house" | "villa" | "mansion"): Room[] {
  const count = { cottage: 2, house: 3, villa: 4, mansion: 6 }[size];
  const names = ["Living Room", "Bedroom", ...rng.pickN(ROOM_NAMES.filter((n) => n !== "Living Room" && n !== "Bedroom"), count)].slice(0, count);
  return names.map((name) => ({
    name,
    width: size === "mansion" ? rng.int(12, 16) : rng.int(9, 12),
    height: size === "mansion" ? rng.int(8, 10) : rng.int(6, 8),
    floor: rng.pick(FLOORS),
    wall: rng.pick(WALLS),
  }));
}

export const BACKYARD_THEMES = ["Wildflower meadow", "Zen rock garden", "Vegetable patch", "Pond retreat", "Party lawn", "Secret garden", "Snowy courtyard", "Coral garden", "Cloud terrace", "Orchard nook"];

/** A few starter pieces so every home feels lived-in. */
export function starterFurniture(rng: Rng, rooms: Room[]) {
  const items: { area: "room" | "backyard"; room_index: number; item_id: string; x: number; y: number }[] = [];
  rooms.forEach((room, idx) => {
    const pool = idx === 0 ? ["sofa", "table", "lamp", "plant", "rug"] : room.name === "Bedroom" ? ["bed", "lamp", "plant"] : ["chair", "table", "lamp", "bookshelf"];
    rng.pickN(pool, Math.min(3, pool.length)).forEach((item_id, i) => {
      items.push({ area: "room", room_index: idx, item_id, x: 1 + i * 3, y: 1 + (i % 2) * 3 });
    });
  });
  items.push({ area: "backyard", room_index: 0, item_id: "tree", x: 1, y: 1 });
  items.push({ area: "backyard", room_index: 0, item_id: "flowers", x: 5, y: 2 });
  return items;
}

export function animalPersonality(rng: Rng) {
  return rng.pick(ANIMAL_PERSONALITIES);
}
