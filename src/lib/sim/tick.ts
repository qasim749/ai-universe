import "server-only";
import { admin } from "@/lib/supabase/admin";
import { liveRng } from "@/lib/rng";
import { loadContext, type Settings, type TickCtx } from "./context";
import { must } from "./db";
import { recruitment, rebellion, takeovers } from "./factions";
import { appealsAndSentences, court, investigations, prison, reports, workSentences } from "./justice";
import { animals, births, builders, events, growth, jobs, moves, purchases } from "./life";
import { conversations, joinUserChats, movement, visits } from "./social";

export const MIN_TICK_SECONDS = 12;

export function inQuietHours(s: Pick<Settings, "quiet_hours_enabled" | "quiet_hours_start" | "quiet_hours_end" | "timezone">, now = new Date()): boolean {
  if (!s.quiet_hours_enabled) return false;
  let hour: number;
  try {
    hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: s.timezone }).format(now));
  } catch {
    hour = now.getUTCHours();
  }
  const { quiet_hours_start: a, quiet_hours_end: b } = s;
  return a === b ? false : a < b ? hour >= a && hour < b : hour >= a || hour < b;
}

const STEPS: [string, (ctx: TickCtx) => Promise<void>][] = [
  ["movement", movement], ["visits", visits], ["conversations", conversations], ["user chats", joinUserChats],
  ["growth", growth], ["births", births], ["moves", moves], ["animals", animals], ["jobs", jobs],
  ["builders", builders], ["events", events], ["purchases", purchases],
  ["recruitment", recruitment], ["rebellion", rebellion], ["takeovers", takeovers],
  ["reports", reports], ["investigations", investigations], ["court", court], ["sentences", appealsAndSentences],
  ["prison", prison], ["work sentences", workSentences],
];

export type TickResult = { ran: boolean; reason?: string; tick?: number; events?: string[]; errors?: string[] };

/** Run one simulation tick for a universe. Safe to call concurrently. */
export async function runTick(universeId: string, opts: { force?: boolean } = {}): Promise<TickResult> {
  const db = admin();
  const settings = must(await db.from("ai_settings").select("*").eq("universe_id", universeId).single(), "settings") as Settings;
  if (settings.paused && !opts.force) return { ran: false, reason: "paused" };
  const tick = must(await db.rpc("claim_tick", { p_universe: universeId, p_min_seconds: opts.force ? 2 : MIN_TICK_SECONDS }), "claim tick") as number | null;
  if (tick == null) return { ran: false, reason: "too soon" };

  const ctx = await loadContext(db, universeId, tick, liveRng(), settings, inQuietHours(settings));
  const errors: string[] = [];
  for (const [name, step] of STEPS) {
    try {
      await step(ctx);
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
      console.error(`[sim] step ${name} failed`, e);
    }
  }
  return { ran: true, tick, events: ctx.summary, errors };
}
