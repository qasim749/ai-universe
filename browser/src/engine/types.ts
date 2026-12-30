import type { generateCharacter } from "@/lib/world/generator";
import type { JobKind } from "@/lib/world/content";
import type { HoodTemplate } from "@/lib/world/neighbourhoods";
import type { Outfit, PublicSpace, Road, Room } from "@/lib/types";
import type { EventKind, HouseSize, PolicyId, ProjectKind } from "./catalog";

export type RelKind = "friend" | "best_friend" | "rival" | "partner" | "parent" | "child" | "sibling" | "former_teammate" | "teammate" | "neighbour";
export type LegalStatus = "clear" | "reported" | "under_investigation" | "on_trial" | "convicted" | "acquitted";

export type Char = Omit<ReturnType<typeof generateCharacter>, "faction"> & {
  id: string;
  faction: "good" | "villainous";
  legal_status: LegalStatus;
  status: "active" | "imprisoned" | "escaped" | "deceased";
  saved_outfit: Outfit | null;
  prisoner_badge: string | null;
  hood: string; // home neighbourhood
  at: string; // neighbourhood they are in right now
  house: string;
  visiting: string | null; // house being visited
  yard: boolean; // visiting the backyard rather than indoors
  x: number; y: number; tx: number; ty: number;
  activity: string;
  enabled: boolean;
  job: JobKind | null;
  decor: string[];
  rels: Record<string, { kind: RelKind; strength: number }>;
  parents: string[];
  born: number;
  history: { tick: number; text: string }[];
};
export type House = {
  id: string; name: string; hood: string; lot: number; size: HouseSize; style: string;
  owner: string | null; // character id
  mine: boolean; // owned by the landlord
  wall: string; roof: string; door: string;
  rooms: Room[]; yard: { theme: string; width: number; height: number };
  items: PlacedItem[];
};
export type PlacedItem = { id: string; item_id: string; area: "room" | "backyard"; room_index: number; x: number; y: number; rotation: number };
export type Hood = Omit<HoodTemplate, "spaces"> & {
  id: string; spaces: PublicSpace[]; roads: Road[]; lanes: Road[]; lots: number; status: "normal" | "occupied" | "restoring"; damage: number;
  controlledBy: string | null; inventedBy: string | null; born: number;
};
export type Animal = {
  id: string; name: string; species: string; emoji: string; personality: string; hood: string; habitat: "wild" | "park" | "home";
  owner: string | null; // character id, or "me"
  stage: "baby" | "adult"; age: number; x: number; y: number; parent: string | null; doing: string;
};
export type Msg = { id: string; from: string; text: string; tick: number; at: number }; // from: character id, "me" or "narrator"
export type Conv = {
  id: string; kind: "direct" | "group" | "ai_to_ai" | "story"; title: string; members: string[]; mine: boolean; archived: boolean;
  hood: string | null; place: string; msgs: Msg[]; unread: number; updated: number; live: boolean;
};
export type CityEvent = {
  id: string; title: string; kind: EventKind; description: string; hood: string; prize: number; start: number; end: number;
  status: "scheduled" | "running" | "finished"; by: string; // "me" or character id
  entries: { who: string; score: number; text: string }[]; winners: { who: string; amount: number }[];
  trivia?: number[];
};
export type Tx = { id: string; who: string; amount: number; kind: string; reason: string; tick: number };
export type Org = { id: string; name: string; motto: string; emblem: string; leader: string; influence: number; founded: number; disbanded: boolean; history: { tick: number; text: string }[]; members: Member[] };
export type Member = { who: string; role: "leader" | "lieutenant" | "member"; status: "invited" | "active" | "rejected" | "rebelled"; offer: string; tick: number };
export type Base = { id: string; org: string; name: string; kind: string; label: string; description: string; hood: string; security: number };
export type Takeover = { id: string; org: string; hood: string; status: "occupied" | "police_response" | "negotiating" | "restoring" | "restored"; damage: number; police: string[]; start: number; log: { tick: number; text: string }[] };
export type Case = {
  id: string; accused: string; reporter: string; charge: string; opened: number; lead: string | null;
  stage: "filed" | "investigating" | "scheduled" | "hearing" | "deliberation" | "decided" | "dismissed";
  evidence: { text: string; strength: number }[]; strength: number;
  witnesses: { who: string; side: "prosecution" | "defence"; text: string }[]; defence: string;
  hearing: number | null; verdict: "guilty" | "not_guilty" | null; reasoning: string; overturned: boolean; decided: number | null;
};
export type Sentence = {
  id: string; caseId: string; who: string; kind: "prison" | "work" | "fine" | "community_service" | "death";
  start: number; duration: number; status: "active" | "completed" | "overturned";
  appeal: null | { status: "pending" | "granted" | "denied"; filed: number; grounds: string };
  // prison
  badge?: string; cell?: string; release?: number | null; conduct?: number; complaints?: { text: string; tick: number; resolved: boolean }[]; log?: { tick: number; text: string }[];
  // work: the worker is `who`; police guard the BENEFICIARY, never the worker
  beneficiary?: string; duties?: string[]; done?: number; guard?: string | null; amount?: number;
};
export type Project = { id: string; kind: ProjectKind; title: string; hood: string | null; builders: string[]; progress: number; work: number; by: string; status: "building" | "done"; start: number };
export type LogEntry = { id: number; tick: number; at: number; kind: string; text: string; who: string[]; hood: string | null };
export type Settings = {
  paused: boolean; autonomous: boolean; frequency: number; maxLength: number; quiet: boolean; quietStart: number; quietEnd: number; catchUp: boolean;
};
export type World = {
  version: 1; seed: string; tick: number; created: number; lastTickAt: number; nextId: number;
  me: { name: string; coins: number; job: JobKind | null; items: Record<string, number> };
  treasury: number; policies: PolicyId[]; settings: Settings;
  chars: Record<string, Char>; houses: Record<string, House>; hoods: Record<string, Hood>; animals: Record<string, Animal>;
  convs: Conv[]; events: CityEvent[]; tx: Tx[]; orgs: Org[]; bases: Base[]; takeovers: Takeover[]; cases: Case[]; sentences: Sentence[];
  projects: Project[]; births: { child: string; parents: string[]; tick: number; hood: string }[]; log: LogEntry[];
};
