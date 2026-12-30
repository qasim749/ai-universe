"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { aiReply, reserveAiCall } from "@/lib/ai/claude";
import { requireUniverse, requireUser } from "@/lib/auth";
import { liveRng } from "@/lib/rng";
import { templateReply, type Speaker } from "@/lib/sim/dialogue";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { assertInUniverse, str, uuid } from "./guard";

const StartChat = z.object({
  title: z.string().max(80),
  kind: z.enum(["direct", "group", "friends"]),
  characterIds: z.array(z.string().regex(uuid)).min(1).max(12),
  friendIds: z.array(z.string().regex(uuid)).max(8),
});

export async function startChat(fd: FormData) {
  const { userId, universeId } = await requireUniverse();
  const input = StartChat.parse({
    title: str(fd, "title", 80),
    kind: str(fd, "kind") || "group",
    characterIds: fd.getAll("characterIds").map(String),
    friendIds: fd.getAll("friendIds").map(String),
  });
  const db = admin();
  await assertInUniverse("characters", input.characterIds, universeId);
  const { data: chars } = await db.from("characters").select("id, name, status").in("id", input.characterIds);
  const alive = (chars ?? []).filter((c) => c.status !== "deceased");
  if (!alive.length) throw new Error("Pick at least one active AI.");

  // Friends must be accepted friendships of this user.
  const friendIds: string[] = [];
  if (input.friendIds.length) {
    const { data: fr } = await db.from("friendships").select("requester_id, addressee_id").eq("status", "accepted")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
    const mine = new Set((fr ?? []).map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id)));
    friendIds.push(...input.friendIds.filter((f) => mine.has(f)));
  }
  const kind = friendIds.length ? "friends" : alive.length === 1 ? "direct" : input.kind === "direct" ? "group" : input.kind;
  const title = input.title || (kind === "direct" ? `Chat with ${alive[0].name}` : alive.map((c) => c.name).join(", "));
  const { data: conv, error } = await db.from("conversations").insert({ universe_id: universeId, title, kind, created_by_user: userId }).select("id").single();
  if (error || !conv) throw new Error(error?.message ?? "Could not start chat");
  await db.from("conversation_members").insert([
    { universe_id: universeId, conversation_id: conv.id, user_id: userId, invited_by: "landlord" },
    ...alive.map((c) => ({ universe_id: universeId, conversation_id: conv.id, character_id: c.id, invited_by: "landlord" })),
    ...friendIds.map((f) => ({ universe_id: universeId, conversation_id: conv.id, user_id: f, invited_by: "landlord" })),
  ]);
  await db.from("messages").insert({ universe_id: universeId, conversation_id: conv.id, content: `Chat started with ${alive.map((c) => c.name).join(", ")}${friendIds.length ? ` and ${friendIds.length} friend(s)` : ""}.`, source: "system" });
  redirect(`/chat/${conv.id}`);
}

const SPEAKER_COLS = "id, name, category_id, speaking_style, interests, hobbies, preferences, is_villainous, life_stage, description, personality, ai_enabled, status, neighbourhood_id";

export async function sendMessage(conversationId: string, fd: FormData) {
  const user = await requireUser();
  const text = str(fd, "text", 2000);
  if (!text || !uuid.test(conversationId)) return;
  const supabase = await createClient();
  // RLS: only the owner or an invited friend can read (and therefore post to) this conversation.
  const { data: conv } = await supabase.from("conversations").select("id, universe_id, kind, status, archived").eq("id", conversationId).maybeSingle();
  if (!conv) throw new Error("Conversation not found.");
  const { error } = await supabase.from("messages").insert({ conversation_id: conv.id, universe_id: conv.universe_id, user_id: user.id, content: text, source: "user" });
  if (error) throw new Error(error.message);

  const db = admin();
  if (conv.status === "ended" || conv.archived) await db.from("conversations").update({ status: "open", archived: false }).eq("id", conv.id);
  const { data: profile } = await db.from("profiles").select("display_name").eq("id", user.id).single();
  const { data: members } = await db.from("conversation_members").select("character_id").eq("conversation_id", conv.id).not("character_id", "is", null).is("left_at", null);
  const ids = (members ?? []).map((m) => m.character_id as string);
  if (!ids.length) return revalidatePath(`/chat/${conv.id}`);
  const { data: chars } = await db.from("characters").select(SPEAKER_COLS).in("id", ids);
  const speakers = (chars ?? []).filter((c) => c.ai_enabled && c.status !== "deceased");
  if (!speakers.length) return revalidatePath(`/chat/${conv.id}`);

  // Whoever is named replies; otherwise one (or two in groups) respond.
  const rng = liveRng();
  const named = speakers.filter((s) => text.toLowerCase().includes(s.name.toLowerCase()));
  const responders = named.length ? named.slice(0, 2) : rng.pickN(speakers, conv.kind === "direct" ? 1 : Math.min(2, speakers.length));
  const { data: recent } = await db.from("messages").select("content, character_id, user_id").eq("conversation_id", conv.id).order("created_at", { ascending: false }).limit(16);
  const nameOf = new Map(speakers.map((s) => [s.id, s.name]));
  const history = (recent ?? []).reverse().map((m) => ({ author: m.character_id ? nameOf.get(m.character_id) ?? "AI" : m.user_id ? profile?.display_name ?? "User" : "System", text: m.content }));
  const { data: hood } = await db.from("neighbourhoods").select("name").eq("id", responders[0].neighbourhood_id ?? "").maybeSingle();
  for (const s of responders) {
    const ctx = { neighbourhood: hood?.name ?? undefined };
    let reply: string | null = null;
    let source: "ai" | "template" = "template";
    if (await reserveAiCall(conv.universe_id)) {
      reply = await aiReply(s as unknown as Speaker, history, ctx);
      if (reply) source = "ai";
    }
    reply ??= templateReply(rng, s as unknown as Speaker, profile?.display_name ?? "friend", text, ctx);
    await db.from("messages").insert({ conversation_id: conv.id, universe_id: conv.universe_id, character_id: s.id, content: reply, source });
    history.push({ author: s.name, text: reply });
  }
  revalidatePath(`/chat/${conv.id}`);
}

export async function setArchived(conversationId: string, archived: boolean) {
  const { universeId } = await requireUniverse();
  await admin().from("conversations").update({ archived }).eq("id", conversationId).eq("universe_id", universeId);
  revalidatePath("/chat");
  revalidatePath(`/chat/${conversationId}`);
}

export async function inviteToChat(conversationId: string, fd: FormData) {
  const { userId, universeId } = await requireUniverse();
  const db = admin();
  await assertInUniverse("conversations", [conversationId], universeId);
  const characterId = str(fd, "characterId");
  const friendId = str(fd, "friendId");
  if (characterId) {
    await assertInUniverse("characters", [characterId], universeId);
    const { data: c } = await db.from("characters").select("name, status").eq("id", characterId).single();
    if (!c || c.status === "deceased") throw new Error("That AI is no longer active.");
    const { error } = await db.from("conversation_members").insert({ universe_id: universeId, conversation_id: conversationId, character_id: characterId, invited_by: "landlord" });
    if (!error) await db.from("messages").insert({ universe_id: universeId, conversation_id: conversationId, content: `${c.name} was invited to the chat.`, source: "system" });
  }
  if (friendId && uuid.test(friendId)) {
    const { data: fr } = await db.from("friendships").select("id").eq("status", "accepted")
      .or(`and(requester_id.eq.${userId},addressee_id.eq.${friendId}),and(requester_id.eq.${friendId},addressee_id.eq.${userId})`).maybeSingle();
    if (!fr) throw new Error("You can only invite accepted friends.");
    await db.from("conversation_members").insert({ universe_id: universeId, conversation_id: conversationId, user_id: friendId, invited_by: "landlord" });
    await db.from("conversations").update({ kind: "friends" }).eq("id", conversationId);
    await db.from("messages").insert({ universe_id: universeId, conversation_id: conversationId, content: "A friend was invited to the chat.", source: "system" });
  }
  revalidatePath(`/chat/${conversationId}`);
}

/** Quick "invite to conversation" from a profile or the city map. */
export async function chatWith(characterId: string) {
  const fd = new FormData();
  fd.set("kind", "direct");
  fd.append("characterIds", characterId);
  return startChat(fd);
}
