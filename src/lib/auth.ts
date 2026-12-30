import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/supabase/admin";
import { bootstrapUniverse } from "@/lib/world/bootstrap";

export async function getUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
}

/** Verified user or redirect to login. */
export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * The signed-in user's universe id. Creates and populates the universe on
 * first use. Every server action and admin query is scoped by this id.
 */
export async function requireUniverse(): Promise<{ userId: string; universeId: string }> {
  const user = await requireUser();
  const db = admin();
  const { data: existing } = await db.from("universes").select("id, bootstrapped").eq("owner_id", user.id).maybeSingle();
  if (existing?.bootstrapped) return { userId: user.id, universeId: existing.id as string };
  const universeId = await bootstrapUniverse(user.id, (existing?.id as string | undefined) ?? null);
  return { userId: user.id, universeId };
}
