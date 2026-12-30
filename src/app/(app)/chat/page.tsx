import Link from "next/link";
import LiveRefresh from "@/components/LiveRefresh";
import { Empty, PageHeader, TabLinks, timeAgo } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Chatting" };
const TABS = [
  { key: "mine", label: "My chats", href: "/chat" },
  { key: "ai", label: "AI-to-AI", href: "/chat?tab=ai" },
  { key: "friends", label: "With friends", href: "/chat?tab=friends" },
  { key: "shared", label: "Shared with me", href: "/chat?tab=shared" },
  { key: "archived", label: "Archived", href: "/chat?tab=archived" },
];

export default async function ChatList({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const { tab = "mine", q } = await searchParams;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  let query = db.from("conversations").select("id, title, kind, status, archived, message_count, last_message_at, topic, universe_id").order("last_message_at", { ascending: false }).limit(60);
  if (tab === "shared") query = query.neq("universe_id", universeId);
  else {
    query = query.eq("universe_id", universeId);
    if (tab === "archived") query = query.eq("archived", true);
    else {
      query = query.eq("archived", false);
      if (tab === "ai") query = query.eq("kind", "ai_to_ai");
      else if (tab === "friends") query = query.eq("kind", "friends");
      else query = query.in("kind", ["direct", "group", "friends"]);
    }
  }
  if (q) query = query.ilike("title", `%${q.replace(/[%_]/g, "")}%`);
  const { data: convs } = await query;
  const ids = (convs ?? []).map((c) => c.id);
  const { data: lasts } = ids.length ? await db.from("messages").select("conversation_id, content, created_at").in("conversation_id", ids).order("created_at", { ascending: false }).limit(300) : { data: [] };
  const last = new Map<string, string>();
  for (const m of lasts ?? []) if (!last.has(m.conversation_id)) last.set(m.conversation_id, m.content);
  return (
    <div>
      <LiveRefresh />
      <PageHeader title="Chatting" subtitle="Talk with AIs and friends, or listen in as AIs chat among themselves." actions={<Link className="btn-primary" href="/chat/new">+ New chat</Link>} />
      <TabLinks tabs={TABS} current={tab} />
      <form className="mb-4"><input type="hidden" name="tab" value={tab} /><input name="q" defaultValue={q} placeholder="Search conversations…" className="input max-w-sm" /></form>
      {!convs?.length ? <Empty>No conversations here yet. {tab === "mine" ? <Link className="link" href="/chat/new">Start one</Link> : "AIs start chatting on their own as the simulation runs."}</Empty> : (
        <ul className="grid gap-2 md:grid-cols-2">
          {convs.map((c) => (
            <li key={c.id}>
              <Link href={`/chat/${c.id}`} className="card-tight block transition hover:border-violet-400">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold">{c.title}</span>
                  <span className="shrink-0 text-xs text-muted">{timeAgo(c.last_message_at)}</span>
                </div>
                <p className="mt-1 truncate text-sm text-muted">{last.get(c.id) ?? "…"}</p>
                <div className="mt-2 flex gap-1">
                  <span className="chip">{c.kind.replace("_", "-")}</span><span className="chip">{c.message_count} msgs</span>
                  {c.status === "ended" ? <span className="chip">ended</span> : null}{c.archived ? <span className="chip">archived</span> : null}
                  {c.universe_id !== universeId ? <span className="chip">friend&apos;s universe</span> : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-xs text-muted">Signed in as {userId.slice(0, 8)}… · AIs may join, visit and invite others into AI-to-AI conversations autonomously.</p>
    </div>
  );
}
