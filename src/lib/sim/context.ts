import "server-only";
import type { Rng } from "@/lib/rng";
import type { Personality, Preferences } from "@/lib/types";
import { type Db, logActivity, must } from "./db";

export type SimChar = {
  id: string;
  name: string;
  category_id: string;
  is_villainous: boolean;
  faction: string;
  life_stage: "baby" | "child" | "adult";
  status: "active" | "imprisoned" | "escaped" | "deceased";
  neighbourhood_id: string | null;
  house_id: string | null;
  x: number | null;
  y: number | null;
  target_x: number | null;
  target_y: number | null;
  ai_enabled: boolean;
  loyalty: number;
  legal_status: string;
  coins: number;
  speaking_style: string;
  interests: string[];
  hobbies: string[];
  preferences: Preferences;
  description: string;
  personality: Personality;
  generation: number;
  appearance: Record<string, unknown>;
};

export type SimHood = {
  id: string;
  name: string;
  climate: string;
  population: number;
  max_population: number;
  status: string;
  damage: number;
  public_spaces: { name: string; x: number; y: number; w: number; h: number; lot?: number }[];
  controlled_by_org: string | null;
};

export type Settings = {
  autonomous_enabled: boolean;
  paused: boolean;
  conversation_frequency: number;
  max_conversation_length: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: number;
  quiet_hours_end: number;
  timezone: string;
  autonomous_ai_share: number;
};

export type TickCtx = {
  db: Db;
  universeId: string;
  tick: number;
  rng: Rng;
  settings: Settings;
  quiet: boolean;
  chars: SimChar[];
  byId: Map<string, SimChar>;
  hoods: SimHood[];
  hoodById: Map<string, SimHood>;
  jobOf: Map<string, string>; // character id → job kind
  news: string[];
  visitPairs: [string, string][];
  summary: string[];
  log: (kind: string, summary: string, ids?: string[], hood?: string | null, data?: Record<string, unknown>) => Promise<void>;
};

export const CHAR_COLUMNS =
  "id, name, category_id, is_villainous, faction, life_stage, status, neighbourhood_id, house_id, x, y, target_x, target_y, ai_enabled, loyalty, legal_status, coins, speaking_style, interests, hobbies, preferences, description, personality, generation, appearance";

const MAX_LOADED = 4000;

export async function loadContext(db: Db, universeId: string, tick: number, rng: Rng, settings: Settings, quiet: boolean): Promise<TickCtx> {
  const { count } = await db.from("characters").select("id", { count: "exact", head: true })
    .eq("universe_id", universeId).neq("status", "deceased");
  const total = count ?? 0;
  const offset = total > MAX_LOADED ? rng.int(0, total - MAX_LOADED) : 0;
  const chars = must(await db.from("characters").select(CHAR_COLUMNS).eq("universe_id", universeId)
    .neq("status", "deceased").order("id").range(offset, offset + MAX_LOADED - 1), "load chars") as SimChar[];
  const hoods = must(await db.from("neighbourhoods")
    .select("id, name, climate, population, max_population, status, damage, public_spaces, controlled_by_org")
    .eq("universe_id", universeId), "load hoods") as SimHood[];
  const jobs = must(await db.from("employment").select("character_id, jobs(kind)")
    .eq("universe_id", universeId).eq("status", "active").not("character_id", "is", null), "load jobs") as unknown as { character_id: string; jobs: { kind: string } | null }[];
  const recent = must(await db.from("activity_log").select("summary").eq("universe_id", universeId)
    .in("kind", ["birth", "event", "court", "takeover", "construction", "organisation", "rebellion", "neighbourhood", "prison"])
    .order("id", { ascending: false }).limit(6), "news") as { summary: string }[];

  const ctx: TickCtx = {
    db, universeId, tick, rng, settings, quiet,
    chars,
    byId: new Map(chars.map((c) => [c.id, c])),
    hoods,
    hoodById: new Map(hoods.map((h) => [h.id, h])),
    jobOf: new Map(jobs.filter((j) => j.jobs).map((j) => [j.character_id, j.jobs!.kind])),
    news: recent.map((r) => r.summary),
    visitPairs: [],
    summary: [],
    log: async (kind, summary, ids = [], hood = null, data = {}) => {
      ctx.summary.push(summary);
      await logActivity(db, universeId, tick, kind, summary, ids, hood, data);
    },
  };
  return ctx;
}

export const activeAdults = (ctx: TickCtx) => ctx.chars.filter((c) => c.status === "active" && c.life_stage === "adult");
export const officers = (ctx: TickCtx) => ctx.chars.filter((c) => c.status === "active" && ctx.jobOf.get(c.id) === "police_officer");

/** Mark pending legal statuses without overwriting an existing conviction. */
export async function setPendingLegalStatus(ctx: Pick<TickCtx, "db">, id: string, status: "reported" | "under_investigation" | "on_trial") {
  await ctx.db.from("characters").update({ legal_status: status }).eq("id", id)
    .in("legal_status", ["clear", "acquitted", "reported", "under_investigation", "on_trial"]);
}

export async function restoreLegalStatus(ctx: Pick<TickCtx, "db">, id: string) {
  const { count } = await ctx.db.from("verdicts").select("id", { count: "exact", head: true })
    .eq("accused_id", id).eq("outcome", "guilty").eq("overturned", false);
  if ((count ?? 0) > 0) return; // still convicted from before
  await ctx.db.from("characters").update({ legal_status: "clear" }).eq("id", id)
    .in("legal_status", ["reported", "under_investigation", "on_trial"]);
}
