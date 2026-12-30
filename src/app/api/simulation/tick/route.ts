import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { runTick } from "@/lib/sim/tick";

// Called by the signed-in user's open tab. The server decides whether a tick is due.
export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: u } = await admin().from("universes").select("id, bootstrapped").eq("owner_id", user.id).maybeSingle();
  if (!u?.bootstrapped) return NextResponse.json({ ran: false, reason: "no universe yet" });
  try {
    const result = await runTick(u.id as string);
    return NextResponse.json(result);
  } catch (e) {
    console.error("[tick]", e);
    return NextResponse.json({ ran: false, reason: "error" }, { status: 500 });
  }
}
