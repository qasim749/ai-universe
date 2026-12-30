import "server-only";
import { admin } from "@/lib/supabase/admin";

export type Db = ReturnType<typeof admin>;

type PgResult<T> = { data: T | null; error: { message: string; code?: string; details?: string } | null };

/** Unwrap a Supabase result or throw with context. */
export function must<T>(res: PgResult<T>, context: string): T {
  if (res.error) {
    const err = new Error(`${context}: ${res.error.message}`) as Error & { code?: string; details?: string };
    err.code = res.error.code;
    err.details = res.error.details;
    throw err;
  }
  return res.data as T;
}

export function isRuleError(e: unknown, code: string): boolean {
  return e instanceof Error && e.message.includes(code);
}

export async function logActivity(
  db: Db,
  universeId: string,
  tick: number,
  kind: string,
  summary: string,
  characterIds: string[] = [],
  neighbourhoodId: string | null = null,
  data: Record<string, unknown> = {},
) {
  await db.from("activity_log").insert({
    universe_id: universeId, tick, kind, summary, character_ids: characterIds, neighbourhood_id: neighbourhoodId, data,
  });
}

/** Insert in chunks to keep request bodies small. */
export async function insertMany(db: Db, table: string, rows: Record<string, unknown>[], context: string, chunk = 200) {
  for (let i = 0; i < rows.length; i += chunk) {
    must(await db.from(table).insert(rows.slice(i, i + chunk)), `${context} (${table})`);
  }
}
