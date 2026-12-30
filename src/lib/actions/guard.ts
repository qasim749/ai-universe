import "server-only";
import { admin } from "@/lib/supabase/admin";

/** Throw unless every id belongs to the given universe (prevents cross-universe writes). */
export async function assertInUniverse(table: string, ids: string[], universeId: string) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return;
  const { data, error } = await admin().from(table).select("id").eq("universe_id", universeId).in("id", unique);
  if (error) throw new Error(error.message);
  if ((data ?? []).length !== unique.length) throw new Error("Not found in your universe.");
}

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function str(fd: FormData, key: string, max = 500): string {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}
export function int(fd: FormData, key: string, min: number, max: number, fallback: number): number {
  const n = Number(fd.get(key));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}
