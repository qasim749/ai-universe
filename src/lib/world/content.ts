// Content pools used by the procedural generators. All original.
import type { Rng } from "@/lib/rng";

export const STARTING_VILLAINS = ["Zoey", "Metlate", "Vex", "Malvora", "Jinx", "Onyx"] as const;
export const STARTING_GUILTY = ["Jab", "Bob", "Malete", "Crumble", "Dax", "Fenn"] as const;

export const CATEGORIES = [
  "cheerful", "scholarly", "adventurous", "artistic", "caring", "mischievous",
  "stoic", "eccentric", "ambitious", "romantic", "sporty", "villainous",
] as const;
export type CategoryId = (typeof CATEGORIES)[number];
export const NON_VILLAIN_CATEGORIES = CATEGORIES.filter((c) => c !== "villainous");

const SYL_START = ["Ar", "Bel", "Cor", "Da", "El", "Fen", "Gal", "Ha", "Is", "Jo", "Ka", "Lu", "Mi", "No", "Or", "Pe", "Qui", "Ra", "Sa", "Ta", "Ul", "Va", "Wy", "Xa", "Yo", "Ze", "Bri", "Clo", "Dru", "Eli", "Fa", "Glim", "Hol", "Ivo", "Jun", "Kes", "Lio", "Mar", "Nel", "Oph", "Pip", "Rho", "Sil", "Tam", "Umi", "Ves", "Wren", "Yal", "Zin", "Quo"];
const SYL_MID = ["", "", "", "a", "e", "i", "o", "u", "an", "el", "ri", "lo", "va", "ny", "se", "mi", "ta", "ro", "li", "do"];
const SYL_END = ["n", "ra", "lo", "sh", "ve", "ly", "x", "na", "th", "mo", "ri", "ck", "sa", "bel", "tin", "wyn", "dor", "ka", "ette", "is", "o", "ie", "um", "ar", "en", "iel", "ova", "ix", "e", "y"];

export function inventName(rng: Rng, taken: Set<string>): string {
  for (let attempt = 0; attempt < 500; attempt++) {
    const name = rng.pick(SYL_START) + rng.pick(SYL_MID) + rng.pick(SYL_END);
    const clean = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
    if (clean.length >= 3 && clean.length <= 10 && !taken.has(clean.toLowerCase())) {
      taken.add(clean.toLowerCase());
      return clean;
    }
  }
  // Extremely large populations: fall back to a numbered surname.
  let i = taken.size;
  let name = `${rng.pick(SYL_START)}${rng.pick(SYL_END)} ${++i}`;
  while (taken.has(name.toLowerCase())) name = `${rng.pick(SYL_START)}${rng.pick(SYL_END)} ${++i}`;
  taken.add(name.toLowerCase());
  return name;
}

export const TRAITS: Record<CategoryId, string[]> = {
  cheerful: ["sunny", "optimistic", "giggly", "generous", "welcoming", "bubbly"],
  scholarly: ["analytical", "bookish", "precise", "patient", "inquisitive", "methodical"],
  adventurous: ["daring", "restless", "brave", "spontaneous", "outdoorsy", "resourceful"],
  artistic: ["imaginative", "dreamy", "expressive", "sensitive", "colourful", "inventive"],
  caring: ["gentle", "empathetic", "protective", "nurturing", "loyal", "thoughtful"],
  mischievous: ["playful", "sly", "cheeky", "impulsive", "witty", "unpredictable"],
  stoic: ["calm", "steady", "reserved", "disciplined", "wise", "unflappable"],
  eccentric: ["quirky", "whimsical", "unconventional", "theatrical", "absent-minded", "surprising"],
  ambitious: ["driven", "strategic", "confident", "competitive", "organised", "persuasive"],
  romantic: ["sentimental", "poetic", "passionate", "devoted", "wistful", "charming"],
  sporty: ["energetic", "competitive", "team-minded", "tireless", "upbeat", "focused"],
  villainous: ["scheming", "theatrical", "power-hungry", "cunning", "dramatic", "secretive"],
};

export const BEHAVIOURS: Record<CategoryId, string[]> = {
  cheerful: ["Greets everyone by name and organises spontaneous picnics.", "Leaves encouraging notes on neighbours' doors."],
  scholarly: ["Corrects small facts politely and keeps a notebook of city trivia.", "Spends evenings cataloguing the neighbourhood library."],
  adventurous: ["Disappears for days to map unexplored corners of the city.", "Volunteers first for every expedition and dare."],
  artistic: ["Paints murals on any blank wall the council allows.", "Turns ordinary conversations into song lyrics."],
  caring: ["Checks on elderly neighbours and lost pets every morning.", "Always arrives with soup when someone is unwell."],
  mischievous: ["Swaps garden gnomes between houses overnight.", "Plays harmless pranks and then confesses with a grin."],
  stoic: ["Listens far more than speaks; gives short, wise advice.", "Keeps the same routine every single day."],
  eccentric: ["Hosts tea parties for houseplants and talks to the weather.", "Collects sounds in jars and invents new holidays."],
  ambitious: ["Pitches a new city project at every meeting.", "Keeps a five-year plan pinned above the desk."],
  romantic: ["Writes poems for neighbours and leaves flowers anonymously.", "Narrates life as if it were a love story."],
  sporty: ["Starts races to the corner shop and counts everyone's steps.", "Organises early-morning group exercises in the park."],
  villainous: ["Plots grand fictional schemes from a dramatic armchair.", "Monologues about destiny and recruits anyone who listens."],
};

export const INTERESTS = [
  "astronomy", "baking", "ancient maps", "robotics", "marine life", "poetry", "board games", "gardening",
  "street food", "architecture", "jazz", "weather patterns", "fashion", "theatre", "puzzles", "birdwatching",
  "history", "photography", "inventing gadgets", "mythology", "dance", "local politics", "volcanoes", "tea",
  "knitting", "skateboarding", "sculpture", "cryptic riddles", "space travel", "folk music", "chess", "comics",
] as const;

export const HOBBIES = [
  "pottery", "stargazing", "trail running", "collecting stamps", "rock climbing", "beatboxing", "origami",
  "kite flying", "journaling", "cooking experiments", "model trains", "ice sculpting", "sketching strangers",
  "playing the cello", "geocaching", "yo-yo tricks", "beekeeping", "card magic", "foraging", "karaoke",
  "building birdhouses", "speed puzzles", "watercolour painting", "fishing", "swing dancing", "calligraphy",
] as const;

export const SPEAKING_STYLES = [
  "Speaks in short, punchy sentences.",
  "Uses lots of nautical metaphors.",
  "Formal and old-fashioned, with elaborate politeness.",
  "Ends many sentences with a question.",
  "Rhymes accidentally when excited.",
  "Talks fast and stacks ideas with 'and also'.",
  "Whispers dramatically, as if sharing secrets.",
  "Uses cooking metaphors for everything.",
  "Very literal and precise, quotes numbers.",
  "Warm and chatty, with plenty of 'darling' and 'friend'.",
  "Deadpan, dry humour.",
  "Narrates own actions in third person.",
  "Sprinkles in invented words.",
  "Speaks like a sports commentator.",
  "Gentle and slow, with thoughtful pauses…",
  "Grand theatrical declarations.",
] as const;

export const FOODS = ["mango sticky rice", "mushroom pie", "spicy noodles", "lemon cake", "dumplings", "tomato soup", "plum tart", "grilled corn", "berry pancakes", "pickled anything", "cheese toasties", "seaweed crisps"];
export const COLOURS = ["teal", "marigold", "violet", "crimson", "mint", "midnight blue", "coral", "sage", "silver", "peach", "emerald", "lilac"];
export const PLACES = ["the old pier", "the rooftop garden", "the library's top floor", "the night market", "the quiet bench by the fountain", "the bakery at dawn", "the observatory", "the coral arches", "the ice caves", "the cloud bridge"];
export const DISLIKES = ["loud alarms", "soggy bread", "rushing", "spiders", "bad puns", "cold tea", "being ignored", "messy desks", "rainy Mondays", "small talk"];
export const MUSIC = ["lo-fi beats", "folk ballads", "synth pop", "brass bands", "classical strings", "sea shanties", "jazz trios", "ambient rain", "opera", "drum circles"];

export const VOICE_LABELS = ["Bright", "Velvet", "Crisp", "Gravelly", "Silken", "Breezy", "Booming", "Soft", "Lilting", "Dry", "Warm", "Sparkly", "Husky", "Clear", "Rumbling", "Airy"];
export const VOICE_LANGS = ["en-GB", "en-US", "en-AU", "en-IE", "en-IN", "en-NZ", "en-ZA", "en-CA"];

export const SKIN = ["#f8d5b8", "#f1c27d", "#e0ac69", "#c68642", "#a0674b", "#8d5524", "#6b4226", "#4a2c1a", "#ffe0bd", "#d9a066", "#b5d8c8", "#c9c3f2"];
export const HAIR_COLOURS = ["#1f1a17", "#4b2e1e", "#8a5a2b", "#d9a441", "#f4e1a1", "#b33a3a", "#e8e8e8", "#6b46c1", "#0ea5e9", "#16a34a", "#ec4899", "#f97316", "#334155"];
export const EYE_COLOURS = ["#3b2f2f", "#1d4ed8", "#15803d", "#7c3aed", "#b45309", "#0f766e", "#525252", "#be123c"];
export const BACKGROUNDS = ["#fde68a", "#bfdbfe", "#bbf7d0", "#fbcfe8", "#ddd6fe", "#fed7aa", "#a5f3fc", "#e9d5ff", "#fecaca", "#d9f99d", "#c7d2fe", "#99f6e4"];
export const OUTFIT_COLOURS = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#db2777", "#ca8a04", "#475569", "#0d9488", "#4f46e5", "#be123c", "#65a30d", "#111827"];

export const ANIMAL_TYPES: Record<string, { species: string; emoji: string }[]> = {
  antarctica: [{ species: "Emperor penguin", emoji: "🐧" }, { species: "Snow seal", emoji: "🦭" }, { species: "Arctic fox", emoji: "🦊" }, { species: "Snowy owl", emoji: "🦉" }],
  un_inspired: [{ species: "Peace dove", emoji: "🕊️" }, { species: "Red panda", emoji: "🐼" }, { species: "Capybara", emoji: "🦫" }, { species: "Parrot", emoji: "🦜" }],
  underwater: [{ species: "Sea turtle", emoji: "🐢" }, { species: "Octopus", emoji: "🐙" }, { species: "Seahorse", emoji: "🐟" }, { species: "Dolphin", emoji: "🐬" }],
  sunshine: [{ species: "Golden retriever", emoji: "🐕" }, { species: "Tabby cat", emoji: "🐈" }, { species: "Rabbit", emoji: "🐇" }, { species: "Duck", emoji: "🦆" }],
  sky: [{ species: "Cloud swallow", emoji: "🐦" }, { species: "Sky manta", emoji: "🪽" }, { species: "Butterfly", emoji: "🦋" }, { species: "Puffin", emoji: "🐧" }],
  default: [{ species: "Hedgehog", emoji: "🦔" }, { species: "Deer", emoji: "🦌" }, { species: "Frog", emoji: "🐸" }, { species: "Owl", emoji: "🦉" }],
};
export const PET_TYPES = [
  { species: "Cat", emoji: "🐈" }, { species: "Dog", emoji: "🐕" }, { species: "Hamster", emoji: "🐹" },
  { species: "Parrot", emoji: "🦜" }, { species: "Turtle", emoji: "🐢" }, { species: "Rabbit", emoji: "🐇" },
  { species: "Goldfish", emoji: "🐠" }, { species: "Lizard", emoji: "🦎" },
];
export const ANIMAL_PERSONALITIES = ["curious", "lazy", "playful", "grumpy", "affectionate", "shy", "bold", "dramatic", "sleepy", "mischievous"];
export const PET_NAMES = ["Biscuit", "Nimbus", "Pickle", "Comet", "Mochi", "Sprout", "Pepper", "Waffles", "Juniper", "Tango", "Pebble", "Ziggy", "Clover", "Noodle", "Fig", "Echo", "Taffy", "Rumble", "Sable", "Kiwi"];

export const JOB_DEFS = [
  { kind: "builder", title: "Builder", description: "Constructs roads, homes, parks and whole new neighbourhoods.", salary: 14, positions: 40, gov: false },
  { kind: "teacher", title: "Teacher", description: "Teaches children and runs community classes.", salary: 12, positions: 30, gov: false },
  { kind: "doctor", title: "Doctor", description: "Keeps the city healthy (fictionally) and runs clinics.", salary: 18, positions: 15, gov: false },
  { kind: "chef", title: "Chef", description: "Runs kitchens, cafés and feast days.", salary: 11, positions: 30, gov: false },
  { kind: "shopkeeper", title: "Shopkeeper", description: "Sells decorations and everyday goods for fictional coins.", salary: 10, positions: 30, gov: false },
  { kind: "police_officer", title: "Police Officer", description: "Investigates reports, guards work-sentence beneficiaries and responds to takeovers.", salary: 15, positions: 25, gov: true },
  { kind: "scientist", title: "Scientist", description: "Researches the city's climates, creatures and inventions.", salary: 17, positions: 15, gov: false },
  { kind: "gardener", title: "Gardener", description: "Tends parks, backyards and animal habitats.", salary: 9, positions: 30, gov: false },
  { kind: "mayor", title: "Mayor", description: "Leads the city council alongside the landlord.", salary: 25, positions: 1, gov: true },
  { kind: "city_planner", title: "City Planner", description: "Designs neighbourhood layouts and approves projects.", salary: 19, positions: 5, gov: true },
  { kind: "treasurer", title: "Treasurer", description: "Manages the city's fictional coin budget.", salary: 20, positions: 2, gov: true },
  { kind: "housing_manager", title: "Housing Manager", description: "Allocates homes and keeps populations within limits.", salary: 16, positions: 5, gov: true },
] as const;
export type JobKind = (typeof JOB_DEFS)[number]["kind"];

export const JOB_AFFINITY: Partial<Record<CategoryId, JobKind[]>> = {
  cheerful: ["chef", "shopkeeper", "teacher"],
  scholarly: ["scientist", "teacher", "treasurer", "city_planner"],
  adventurous: ["builder", "scientist", "police_officer"],
  artistic: ["builder", "chef", "gardener"],
  caring: ["doctor", "teacher", "gardener", "housing_manager"],
  mischievous: ["shopkeeper", "chef"],
  stoic: ["police_officer", "treasurer", "doctor"],
  eccentric: ["scientist", "gardener", "shopkeeper"],
  ambitious: ["city_planner", "builder", "mayor", "treasurer"],
  romantic: ["chef", "gardener", "teacher"],
  sporty: ["police_officer", "builder", "teacher"],
  villainous: ["scientist", "shopkeeper", "builder"],
};

export const SECRET_BASE_KINDS = [
  { kind: "underground_hq", label: "Underground Headquarters", blurb: "A maze of humming tunnels beneath the city's oldest road." },
  { kind: "mountain_fortress", label: "Mountain Fortress", blurb: "A crag-top citadel wrapped in permanent fog." },
  { kind: "abandoned_mansion", label: "Abandoned Mansion", blurb: "A creaky manor with suspiciously well-oiled secret doors." },
  { kind: "secret_lab", label: "Secret Laboratory", blurb: "A glowing lab hidden behind a bakery's walk-in fridge." },
  { kind: "underwater_hideout", label: "Underwater Hideout", blurb: "A glass dome nestled in a dark trench, lit by bioluminescent kelp." },
] as const;
