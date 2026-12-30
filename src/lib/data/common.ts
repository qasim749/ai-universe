import "server-only";
import type { Appearance, Outfit } from "@/lib/types";

export const CARD_COLS = "id, name, appearance, outfit, prisoner_badge, life_stage, status, category_id, is_villainous, legal_status, activity, neighbourhood_id, is_founder, mood";

export type CardChar = {
  id: string; name: string; appearance: Appearance; outfit: Outfit; prisoner_badge: string | null; life_stage: "baby" | "child" | "adult";
  status: string; category_id: string; is_villainous: boolean; legal_status: string; activity: string; neighbourhood_id: string | null; is_founder: boolean; mood: string;
};

export const ACTIVITY_ICON: Record<string, string> = {
  birth: "🍼", growth: "🌱", move: "🚚", visit: "🏡", relationship: "💞", event: "🎉", economy: "🪙", job: "💼", construction: "🏗️",
  neighbourhood: "🗺️", organisation: "🜲", rebellion: "🕊️", takeover: "⚠️", report: "📣", investigation: "🔎", court: "⚖️", prison: "🔒",
  animal: "🐾", government: "🏛️", universe: "✦",
};

/** Look up characters by id (avoids ambiguous embeds on tables with several character FKs). */
export async function charMap(db: { from: (t: string) => any }, ids: (string | null | undefined)[], cols = CARD_COLS): Promise<Map<string, CardChar>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const out = new Map<string, CardChar>();
  for (let i = 0; i < unique.length; i += 200) {
    const { data } = await db.from("characters").select(cols).in("id", unique.slice(i, i + 200));
    for (const c of (data ?? []) as CardChar[]) out.set(c.id, c);
  }
  return out;
}
