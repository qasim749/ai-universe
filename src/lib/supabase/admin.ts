import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

// Rows are typed at each call site (see lib/types.ts), so the client itself is untyped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyClient = SupabaseClient<any, "public", any>;

let cached: AnyClient | null = null;

/**
 * Service-role client. Bypasses RLS — only ever use it after the caller's
 * identity and universe have been verified (see lib/auth.ts), and always
 * scope queries by universe_id.
 */
export function admin(): AnyClient {
  if (!cached) {
    cached = createClient(env.supabaseUrl(), env.supabaseServiceKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    }) as AnyClient;
  }
  return cached;
}
