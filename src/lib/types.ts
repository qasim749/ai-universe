// Shared shapes for JSON columns and common rows.

export type Appearance = {
  faceShape: "round" | "oval" | "square" | "heart" | "long";
  skin: string;
  hairStyle: "short" | "long" | "curly" | "bun" | "mohawk" | "bob" | "spiky" | "braids" | "bald" | "waves" | "ponytail" | "afro";
  hairColor: string;
  eyeShape: "round" | "almond" | "sleepy" | "wide" | "sparkle" | "visor";
  eyeColor: string;
  brows: "flat" | "arched" | "angry" | "worried" | "thick";
  mouth: "smile" | "grin" | "smirk" | "neutral" | "open" | "pout";
  cheeks: boolean;
  freckles: boolean;
  glasses: "none" | "round" | "square" | "star";
  feature: "none" | "antenna" | "earring" | "scar" | "beauty_mark" | "bandana" | "horns" | "headband";
  background: string;
};

export type Outfit = {
  style: "hoodie" | "suit" | "dress" | "jacket" | "tee" | "robe" | "armor" | "overalls" | "sweater" | "lab_coat" | "jumpsuit" | "cape";
  primary: string;
  secondary: string;
  pattern: "plain" | "stripes" | "dots" | "zigzag" | "stars";
  label?: "prison";
};

export type Voice = {
  label: string;
  gender: "feminine" | "masculine" | "neutral";
  lang: string;
  pitch: number; // 0.5 – 2
  rate: number; // 0.6 – 1.5
  providerVoiceId?: string; // optional cloud TTS voice id
};

export type Personality = {
  traits: string[];
  sociability: number;
  curiosity: number;
  kindness: number;
  ambition: number;
  humour: number;
  boldness: number;
};

export type Preferences = {
  favouriteFood: string;
  favouriteColour: string;
  favouritePlace: string;
  dislikes: string;
  musicTaste: string;
};

export type CharacterRow = {
  id: string;
  universe_id: string;
  name: string;
  is_founder: boolean;
  pronouns: string;
  life_stage: "baby" | "child" | "adult";
  age_ticks: number;
  generation: number;
  category_id: string;
  personality: Personality;
  description: string;
  behaviour: string;
  interests: string[];
  hobbies: string[];
  speaking_style: string;
  preferences: Preferences;
  voice: Voice;
  appearance: Appearance;
  outfit: Outfit;
  saved_outfit: Outfit | null;
  prisoner_badge: string | null;
  is_villainous: boolean;
  faction: "good" | "villainous";
  legal_status: "clear" | "reported" | "under_investigation" | "on_trial" | "convicted" | "acquitted";
  status: "active" | "imprisoned" | "escaped" | "deceased";
  neighbourhood_id: string | null;
  house_id: string | null;
  x: number | null;
  y: number | null;
  target_x: number | null;
  target_y: number | null;
  activity: string;
  location_kind: string;
  visiting_house_id: string | null;
  mood: string;
  ai_enabled: boolean;
  coins: number;
  loyalty: number;
  born_tick: number;
  created_at: string;
};

export type NeighbourhoodRow = {
  id: string;
  universe_id: string;
  name: string;
  kind: string;
  description: string;
  architecture: string;
  climate: string;
  wildlife: string[];
  public_spaces: PublicSpace[];
  roads: Road[];
  palette: Palette;
  population: number;
  max_population: number;
  status: "normal" | "occupied" | "damaged" | "restoring";
  damage: number;
  controlled_by_org: string | null;
  invented_by: string | null;
  map_seed: number;
  created_at: string;
};

export type PublicSpace = { name: string; kind: string; icon: string; x: number; y: number; w: number; h: number };
export type Road = { x1: number; y1: number; x2: number; y2: number; name?: string };
export type Palette = { ground: string; road: string; accent: string; sky: string; lot: string; roof: string; text: string };

export type Room = { name: string; width: number; height: number; floor: string; wall: string };

export const LIFE_STAGE_TICKS = { childAt: 30, adultAt: 90 } as const;
