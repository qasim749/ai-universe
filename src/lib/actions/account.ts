"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUniverse, requireUser } from "@/lib/auth";
import { runTick } from "@/lib/sim/tick";
import { createClient } from "@/lib/supabase/server";
import { int, str } from "./guard";

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export type AuthState = { error?: string; message?: string };

const Creds = z.object({ email: z.string().email().max(200), password: z.string().min(8, "Password must be at least 8 characters.").max(200) });

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function signIn(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = Creds.safeParse({ email: str(fd, "email", 200), password: String(fd.get("password") ?? "") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.message };
  redirect(safeNext(str(fd, "next")));
}

export async function signUp(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = Creds.safeParse({ email: str(fd, "email", 200), password: String(fd.get("password") ?? "") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const displayName = str(fd, "displayName", 40) || parsed.data.email.split("@")[0];
  const supabase = await createClient();
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const { data, error } = await supabase.auth.signUp({ ...parsed.data, options: { data: { display_name: displayName }, emailRedirectTo: `${origin}/auth/callback` } });
  if (error) return { error: error.message };
  if (!data.session) return { message: "Check your email to confirm your account, then sign in." };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

// ---------------------------------------------------------------------------
// Settings — written with the user's own client, so RLS guarantees users can
// only change their own universe's AI settings.
// ---------------------------------------------------------------------------
export async function updateSettings(fd: FormData) {
  const { universeId } = await requireUniverse();
  const tz = str(fd, "timezone", 60) || "UTC";
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { throw new Error("Unknown time zone"); }
  const supabase = await createClient();
  const { error } = await supabase.from("ai_settings").update({
    autonomous_enabled: fd.get("autonomous_enabled") === "on",
    paused: fd.get("paused") === "on",
    conversation_frequency: int(fd, "conversation_frequency", 0, 10, 5),
    max_conversation_length: int(fd, "max_conversation_length", 2, 200, 12),
    quiet_hours_enabled: fd.get("quiet_hours_enabled") === "on",
    quiet_hours_start: int(fd, "quiet_hours_start", 0, 23, 22),
    quiet_hours_end: int(fd, "quiet_hours_end", 0, 23, 7),
    timezone: tz,
    daily_ai_call_limit: int(fd, "daily_ai_call_limit", 0, 10000, 100),
    autonomous_ai_share: int(fd, "autonomous_ai_share", 0, 100, 20),
    tts_enabled: fd.get("tts_enabled") === "on",
    updated_at: new Date().toISOString(),
  }).eq("universe_id", universeId);
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}

export async function setPaused(paused: boolean) {
  const { universeId } = await requireUniverse();
  const supabase = await createClient();
  await supabase.from("ai_settings").update({ paused, updated_at: new Date().toISOString() }).eq("universe_id", universeId);
  revalidatePath("/", "layout");
}

export async function updateDisplayName(fd: FormData) {
  const user = await requireUser();
  const name = str(fd, "displayName", 40);
  if (!name) return;
  const supabase = await createClient();
  await supabase.from("profiles").update({ display_name: name }).eq("id", user.id);
  revalidatePath("/settings");
}

export async function sendFriendRequest(fd: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: found } = await supabase.rpc("find_user_by_name", { p_name: str(fd, "name", 40) });
  const target = (found as { id: string }[] | null)?.[0];
  if (!target) throw new Error("No user with that display name.");
  const { error } = await supabase.from("friendships").insert({ requester_id: user.id, addressee_id: target.id });
  if (error && !error.message.includes("duplicate")) throw new Error(error.message);
  revalidatePath("/settings");
}

export async function acceptFriend(id: string) {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("friendships").update({ status: "accepted" }).eq("id", id);
  revalidatePath("/settings");
}

export async function removeFriend(id: string) {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("friendships").delete().eq("id", id);
  revalidatePath("/settings");
}

/** Advance the simulation immediately (even while paused). */
export async function stepSimulation() {
  const { universeId } = await requireUniverse();
  await runTick(universeId, { force: true });
  revalidatePath("/", "layout");
}
