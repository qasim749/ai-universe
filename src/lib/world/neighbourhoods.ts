import type { Rng } from "@/lib/rng";
import type { Palette, PublicSpace, Road } from "@/lib/types";

export type HoodTemplate = {
  kind: string;
  name: string;
  description: string;
  architecture: string;
  climate: string;
  wildlife: string[];
  houseStyles: string[];
  spaces: { name: string; kind: string; icon: string }[];
  palette: Palette;
  animalKey: string;
};

export const STARTING_NEIGHBOURHOODS: HoodTemplate[] = [
  {
    kind: "antarctica",
    name: "Frostbloom Reach",
    description: "An Antarctic settlement of glowing ice domes where auroras ripple over frozen boulevards.",
    architecture: "Insulated ice domes, snow-brick terraces and heated glass walkways.",
    climate: "Polar: crisp, windy and bright with endless summer daylight and long aurora nights.",
    wildlife: ["penguins", "snow seals", "arctic foxes", "snowy owls"],
    houseStyles: ["Ice Dome", "Snow-brick Cottage", "Aurora Lodge", "Glacier Loft"],
    spaces: [
      { name: "Aurora Plaza", kind: "plaza", icon: "🌌" },
      { name: "Penguin Shore Park", kind: "park", icon: "🐧" },
      { name: "Hot Cocoa Hall", kind: "cafe", icon: "☕" },
      { name: "Ice Rink Commons", kind: "sports", icon: "⛸️" },
    ],
    palette: { ground: "#e0f2fe", road: "#94a3b8", accent: "#38bdf8", sky: "#0c4a6e", lot: "#f8fafc", roof: "#7dd3fc", text: "#0c4a6e" },
    animalKey: "antarctica",
  },
  {
    kind: "un_inspired",
    name: "Concordia Commons",
    description: "A neighbourhood inspired by international cooperation, where every street honours a different culture and disputes are settled over long tables.",
    architecture: "Flag-lined avenues, round council halls, embassy-style townhouses from many traditions.",
    climate: "Temperate with mild seasons and gentle rain.",
    wildlife: ["doves", "red pandas", "capybaras", "parrots"],
    houseStyles: ["Embassy Townhouse", "Courtyard House", "Global Terrace", "Harmony Villa"],
    spaces: [
      { name: "Assembly Rotunda", kind: "government", icon: "🏛️" },
      { name: "World Food Market", kind: "market", icon: "🍲" },
      { name: "Peace Garden", kind: "park", icon: "🕊️" },
      { name: "Translation Library", kind: "library", icon: "📚" },
    ],
    palette: { ground: "#dcfce7", road: "#64748b", accent: "#2563eb", sky: "#1e3a8a", lot: "#f0fdf4", roof: "#60a5fa", text: "#1e3a8a" },
    animalKey: "un_inspired",
  },
  {
    kind: "underwater",
    name: "Coralhaven Deep",
    description: "An underwater city of bubble-domes and coral spires, linked by glowing kelp tram lines.",
    architecture: "Pressure-glass bubbles, coral-grown towers and pearl-shell rooftops.",
    climate: "Cool, still currents; bioluminescent evenings; occasional warm thermal vents.",
    wildlife: ["sea turtles", "octopuses", "seahorses", "dolphins"],
    houseStyles: ["Bubble Dome", "Coral Spire", "Pearl Pod", "Kelp Cottage"],
    spaces: [
      { name: "Glowing Reef Park", kind: "park", icon: "🪸" },
      { name: "Current Tram Station", kind: "transit", icon: "🚋" },
      { name: "Pearl Bazaar", kind: "market", icon: "🦪" },
      { name: "Abyss Aquarium Theatre", kind: "theatre", icon: "🎭" },
    ],
    palette: { ground: "#0e7490", road: "#155e75", accent: "#67e8f9", sky: "#083344", lot: "#164e63", roof: "#f0abfc", text: "#ecfeff" },
    animalKey: "underwater",
  },
  {
    kind: "sunshine",
    name: "Marigold Meadows",
    description: "A sunshine suburb of picket fences, lemonade stands and cul-de-sacs that smell like cut grass.",
    architecture: "Pastel bungalows, wraparound porches and tree-lined crescents.",
    climate: "Warm and sunny, with golden evenings and the occasional summer storm.",
    wildlife: ["ducks", "rabbits", "songbirds", "friendly squirrels"],
    houseStyles: ["Pastel Bungalow", "Porch House", "Sunroom Cottage", "Two-storey Suburban"],
    spaces: [
      { name: "Lemonade Square", kind: "plaza", icon: "🍋" },
      { name: "Duck Pond Park", kind: "park", icon: "🦆" },
      { name: "Marigold School", kind: "school", icon: "🏫" },
      { name: "Sunny Side Diner", kind: "cafe", icon: "🥞" },
    ],
    palette: { ground: "#fef9c3", road: "#a8a29e", accent: "#f59e0b", sky: "#f97316", lot: "#fefce8", roof: "#fb923c", text: "#78350f" },
    animalKey: "sunshine",
  },
  {
    kind: "sky",
    name: "Nimbus Isles",
    description: "Floating sky islands tethered by rope bridges, with windmill houses drifting among the clouds.",
    architecture: "Windmill homes, cloud-stone platforms and hot-air-balloon docks.",
    climate: "Breezy and cool; sunrise above the clouds; gentle drizzle from below.",
    wildlife: ["cloud swallows", "sky mantas", "butterflies", "puffins"],
    houseStyles: ["Windmill Home", "Balloon Loft", "Cloud-stone Cottage", "Bridge House"],
    spaces: [
      { name: "Balloon Docks", kind: "transit", icon: "🎈" },
      { name: "Rainbow Bridge Park", kind: "park", icon: "🌈" },
      { name: "Weathervane Observatory", kind: "observatory", icon: "🔭" },
      { name: "Cloud Café", kind: "cafe", icon: "☁️" },
    ],
    palette: { ground: "#e0e7ff", road: "#a5b4fc", accent: "#818cf8", sky: "#312e81", lot: "#eef2ff", roof: "#c4b5fd", text: "#312e81" },
    animalKey: "sky",
  },
];

// ---- Builder AI invention -------------------------------------------------
const TERRAIN = ["crystal canyon", "mushroom forest", "volcanic terraces", "glass desert", "giant tree canopy", "underground caverns", "clockwork valley", "moonlit marsh", "origami hills", "lantern archipelago", "bamboo river delta", "aurora tundra", "salt-flat mirror plain", "geyser garden", "honeycomb cliffs", "thunderstorm plateau"];
const MATERIAL = ["woven moss", "stained glass", "copper gears", "folded paper", "living coral", "basalt", "candied stone", "recycled starship hulls", "giant seashells", "carved ice", "bioluminescent fungus", "braided reeds", "solar tiles", "clay and lanterns"];
const QUIRK = ["houses rotate slowly to follow the sun", "streets rearrange themselves every full moon (as a festival tradition)", "every home has a rooftop greenhouse", "bridges hum musical notes when crossed", "the plaza clock runs on seasons rather than hours", "residents commute by giant friendly snails", "paper lanterns float above every doorway", "the market sells only things people made themselves", "it rains confetti on holidays", "doorways are round and gardens grow upward"];
const CLIMATES = ["warm and misty", "cool with crackling dry air", "humid with afternoon rainbows", "steady breezes and golden dusk", "geothermally warm all year", "crisp nights and bright mornings", "foggy mornings, starry nights"];
const NAME_A = ["Ember", "Glass", "Moss", "Lantern", "Cog", "Velvet", "Thistle", "Opal", "Hollow", "Saffron", "Echo", "Tide", "Fable", "Quartz", "Willow", "Zephyr"];
const NAME_B = ["hollow", "spire", "vale", "warren", "terrace", "harbour", "nest", "fold", "gardens", "quarter", "rise", "burrow", "crossing", "loom"];
const ICONS = ["🏮", "🍄", "⚙️", "🌋", "🌲", "💎", "🐌", "🎐", "🌾", "🪨", "🌀", "🫧", "🌻", "🛶"];
const WILD = ["glow moths", "stone tortoises", "lantern fish", "mossy deer", "cloud cats", "copper beetles", "song frogs", "velvet bats", "honey bears", "mirror cranes"];
const SPACE_KINDS = [
  ["Plaza", "plaza"], ["Park", "park"], ["Market", "market"], ["Workshop", "workshop"], ["Amphitheatre", "theatre"], ["Library", "library"], ["Bathhouse", "spa"], ["Observatory", "observatory"],
] as const;

/** A builder AI invents a brand-new neighbourhood type by recombining ideas. */
export function inventNeighbourhood(rng: Rng, takenNames: Set<string>): HoodTemplate {
  const terrain = rng.pick(TERRAIN);
  const material = rng.pick(MATERIAL);
  const quirk = rng.pick(QUIRK);
  let name = `${rng.pick(NAME_A)}${rng.pick(NAME_B)}`;
  for (let i = 0; takenNames.has(name.toLowerCase()) && i < 50; i++) name = `${rng.pick(NAME_A)}${rng.pick(NAME_B)}`;
  if (takenNames.has(name.toLowerCase())) name = `${name} ${takenNames.size + 1}`;
  takenNames.add(name.toLowerCase());
  const hue = rng.int(0, 359);
  const spaces = rng.pickN(SPACE_KINDS, 4).map(([label, kind]) => ({ name: `${name} ${label}`, kind, icon: rng.pick(ICONS) }));
  const wild = rng.pickN(WILD, 3);
  return {
    kind: "original",
    name,
    description: `An original neighbourhood set in a ${terrain}, built from ${material}, where ${quirk}.`,
    architecture: `${material.charAt(0).toUpperCase() + material.slice(1)} homes shaped to suit the ${terrain}.`,
    climate: rng.pick(CLIMATES).replace(/^./, (c) => c.toUpperCase()) + ".",
    wildlife: wild,
    houseStyles: [`${material} cottage`, `${terrain} loft`, `${NAME_A[hue % NAME_A.length]} house`, "builder's original"].map((s) => s.replace(/^./, (c) => c.toUpperCase())),
    spaces,
    palette: {
      ground: `hsl(${hue} 45% 88%)`, road: `hsl(${hue} 15% 55%)`, accent: `hsl(${(hue + 40) % 360} 70% 50%)`,
      sky: `hsl(${hue} 50% 22%)`, lot: `hsl(${hue} 40% 95%)`, roof: `hsl(${(hue + 180) % 360} 55% 62%)`, text: `hsl(${hue} 50% 18%)`,
    },
    animalKey: "default",
  };
}

// ---- Layout -------------------------------------------------------------------
export const MAP_WIDTH = 100;
const COLS = 10;
const TOP_BAND = 26;
const ROW_H = 12;

/** Deterministic lot coordinates for house/space slot i. */
export function lotPosition(i: number): { x: number; y: number } {
  const row = Math.floor(i / COLS);
  const col = i % COLS;
  return { x: 3 + col * 9.6, y: TOP_BAND + 3 + row * ROW_H };
}
export function mapHeight(lots: number): number {
  return TOP_BAND + Math.ceil(Math.max(lots, 1) / COLS) * ROW_H + 6;
}

export function starterSpaces(t: HoodTemplate): PublicSpace[] {
  return t.spaces.map((s, i) => ({ ...s, x: 2 + i * 24.5, y: 4, w: 22, h: 16 }));
}

export function roadsFor(lots: number): Road[] {
  const rows = Math.ceil(Math.max(lots, 1) / COLS);
  const roads: Road[] = [{ x1: 0, y1: TOP_BAND - 2, x2: MAP_WIDTH, y2: TOP_BAND - 2, name: "High Street" }];
  for (let r = 1; r <= rows; r++) roads.push({ x1: 0, y1: TOP_BAND + r * ROW_H - 1.5, x2: MAP_WIDTH, y2: TOP_BAND + r * ROW_H - 1.5 });
  roads.push({ x1: 50, y1: TOP_BAND - 2, x2: 50, y2: TOP_BAND + rows * ROW_H - 1.5, name: "Central Way" });
  return roads;
}

/** Random walkable point (on roads or plazas) inside a neighbourhood map. */
export function randomStreetPoint(rng: Rng, lots: number): { x: number; y: number } {
  const rows = Math.ceil(Math.max(lots, 1) / COLS);
  if (rng.chance(0.3)) return { x: rng.float(4, 96), y: rng.float(6, 19) }; // public spaces
  const r = rng.int(0, rows);
  return { x: rng.float(2, 98), y: r === 0 ? TOP_BAND - 2 : TOP_BAND + r * ROW_H - 1.5 };
}
