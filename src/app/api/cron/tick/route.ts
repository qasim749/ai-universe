import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { admin } from "@/lib/supabase/admin";
import { runTick } from "@/lib/sim/tick";

export const maxDuration = 300;

function authorised(req: NextRequest) {
  const secret = env.cronSecret();
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(got), b = Buffer.from(secret);
  if (!secret || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Background driver: keeps universes alive even when nobody has the site open. */
export async function GET(req: NextRequest) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limit = Math.max(1, Math.min(50, Math.floor(Number(req.nextUrl.searchParams.get("limit") ?? 20)) || 20));
  const { data } = await admin().from("universes").select("id").eq("bootstrapped", true).order("last_tick_at", { ascending: true }).limit(limit);
  const results = [];
  for (const u of data ?? []) {
    try { results.push({ id: u.id, ...(await runTick(u.id as string)) }); }
    catch (e) { results.push({ id: u.id, ran: false, reason: e instanceof Error ? e.message : "error" }); }
  }
  return NextResponse.json({ ran: results.filter((r) => r.ran).length, results: results.map((r) => ({ id: r.id, ran: r.ran, reason: r.reason })) });
}
