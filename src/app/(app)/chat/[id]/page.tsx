import Link from "next/link";
import { notFound } from "next/navigation";
import ChatRoom, { type ChatChar, type ChatMsg } from "@/components/ChatRoom";
import LiveRefresh from "@/components/LiveRefresh";
import SubmitButton from "@/components/SubmitButton";
import { PageHeader } from "@/components/ui";
import { inviteToChat, sendMessage, setArchived } from "@/lib/actions/chat";
import { requireUniverse } from "@/lib/auth";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const { data: conv } = await db.from("conversations").select("*").eq("id", id).maybeSingle();
  if (!conv) notFound();
  const owner = conv.universe_id === universeId;
  const [{ data: msgs }, { data: members }, { data: settings }] = await Promise.all([
    db.from("messages").select("id, content, created_at, source, character_id, user_id").eq("conversation_id", id).order("created_at").limit(500),
    db.from("conversation_members").select("character_id, user_id, left_at").eq("conversation_id", id),
    db.from("ai_settings").select("tts_enabled").eq("universe_id", conv.universe_id).maybeSingle(),
  ]);
  const charIds = [...new Set([...(members ?? []).map((m) => m.character_id), ...(msgs ?? []).map((m) => m.character_id)].filter(Boolean) as string[])];
  const { data: chars } = charIds.length ? await db.from("characters").select("id, name, appearance, outfit, prisoner_badge, voice, status, life_stage").in("id", charIds) : { data: [] };
  const userIds = [...new Set([userId, ...(members ?? []).map((m) => m.user_id), ...(msgs ?? []).map((m) => m.user_id)].filter(Boolean) as string[])];
  const { data: names } = userIds.length ? await db.rpc("friend_names", { p_ids: userIds }) : { data: [] };
  const userNames = Object.fromEntries(((names ?? []) as { id: string; display_name: string }[]).map((n) => [n.id, n.display_name]));
  const { data: candidates } = owner ? await db.from("characters").select("id, name").eq("universe_id", universeId).eq("status", "active").neq("life_stage", "baby").order("name").limit(300) : { data: [] };
  const memberSet = new Set(charIds);
  return (
    <div>
      <LiveRefresh everyMs={8000} />
      <PageHeader eyebrow={<Link href="/chat" className="hover:underline">← Chatting</Link>} title={conv.title}
        subtitle={`${conv.kind.replace("_", "-")} conversation · ${conv.message_count} messages${conv.status === "ended" ? " · reached its maximum length" : ""}`}
        actions={owner ? <form action={setArchived.bind(null, id, !conv.archived)}><SubmitButton className="btn-ghost">{conv.archived ? "Unarchive" : "Archive"}</SubmitButton></form> : null} />
      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
        <ChatRoom messages={(msgs ?? []) as ChatMsg[]} chars={Object.fromEntries(((chars ?? []) as ChatChar[]).map((c) => [c.id, c]))} userNames={userNames} me={userId}
          send={sendMessage.bind(null, id)} ttsEnabled={settings?.tts_enabled ?? true} serverTts={Boolean(env.ttsKey())} canSend={owner || (members ?? []).some((m) => m.user_id === userId && !m.left_at)} />
        <aside className="space-y-4">
          <div className="card-tight">
            <h2 className="mb-2 font-bold">In this chat</h2>
            <ul className="space-y-1 text-sm">
              {(chars ?? []).filter((c) => (members ?? []).some((m) => m.character_id === c.id && !m.left_at)).map((c) => <li key={c.id}><Link className="link" href={`/ai/${c.id}`}>{c.name}</Link>{c.status === "imprisoned" ? " 🔒" : ""}</li>)}
              {Object.entries(userNames).map(([uid, n]) => <li key={uid}>👤 {n}{uid === userId ? " (you)" : ""}</li>)}
            </ul>
          </div>
          {owner ? (
            <form action={inviteToChat.bind(null, id)} className="card-tight space-y-2">
              <label className="label" htmlFor="characterId">Invite an AI</label>
              <select id="characterId" name="characterId" className="input">
                {(candidates ?? []).filter((c) => !memberSet.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <SubmitButton className="btn-ghost w-full">Invite</SubmitButton>
            </form>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
