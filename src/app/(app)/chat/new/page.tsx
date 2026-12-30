import { PageHeader } from "@/components/ui";
import SubmitButton from "@/components/SubmitButton";
import { startChat } from "@/lib/actions/chat";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "New chat" };

export default async function NewChat({ searchParams }: { searchParams: Promise<{ with?: string; q?: string }> }) {
  const { with: preselect, q } = await searchParams;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  let cq = db.from("characters").select("id, name, category_id, status, is_founder").eq("universe_id", universeId).neq("status", "deceased").neq("life_stage", "baby").order("is_founder", { ascending: false }).order("name").limit(120);
  if (q) cq = cq.ilike("name", `%${q.replace(/[%_]/g, "")}%`);
  const [{ data: chars }, { data: friends }] = await Promise.all([
    cq,
    db.from("friendships").select("id, requester_id, addressee_id").eq("status", "accepted"),
  ]);
  const friendIds = (friends ?? []).map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id));
  const { data: names } = friendIds.length ? await db.rpc("friend_names", { p_ids: friendIds }) : { data: [] };
  return (
    <div className="max-w-3xl">
      <PageHeader title="Start a chat" subtitle="Pick one AI for a direct chat, several for a group chat, and invite friends if you like." />
      <form method="get" className="mb-3 flex gap-2"><input name="q" defaultValue={q} className="input" placeholder="Filter AIs by name…" /><button className="btn-ghost">Filter</button></form>
      <form action={startChat} className="card space-y-4">
        <div><label className="label" htmlFor="title">Title (optional)</label><input id="title" name="title" className="input" maxLength={80} placeholder="e.g. Rooftop gossip" /></div>
        <div>
          <span className="label">Type</span>
          <div className="flex gap-3 text-sm">
            <label className="flex items-center gap-1"><input type="radio" name="kind" value="direct" /> Individual</label>
            <label className="flex items-center gap-1"><input type="radio" name="kind" value="group" defaultChecked /> Group</label>
          </div>
        </div>
        <fieldset>
          <legend className="label">AIs (up to 12)</legend>
          <div className="grid max-h-80 grid-cols-2 gap-1 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-3">
            {(chars ?? []).map((c) => (
              <label key={c.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-white/5">
                <input type="checkbox" name="characterIds" value={c.id} defaultChecked={c.id === preselect} />
                <span className="truncate">{c.is_founder ? "✦ " : ""}{c.name}</span>
                {c.status === "imprisoned" ? <span title="In prison">🔒</span> : null}
              </label>
            ))}
          </div>
        </fieldset>
        {names?.length ? (
          <fieldset>
            <legend className="label">Invite friends</legend>
            <div className="flex flex-wrap gap-3 text-sm">{(names as { id: string; display_name: string }[]).map((f) => <label key={f.id} className="flex items-center gap-1"><input type="checkbox" name="friendIds" value={f.id} /> {f.display_name}</label>)}</div>
          </fieldset>
        ) : <p className="text-xs text-muted">Add friends in Settings to invite them into chats.</p>}
        <SubmitButton pendingText="Starting…">Start chat</SubmitButton>
      </form>
    </div>
  );
}
