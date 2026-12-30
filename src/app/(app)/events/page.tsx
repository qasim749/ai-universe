import Link from "next/link";
import LiveRefresh from "@/components/LiveRefresh";
import { Empty, PageHeader, Section, TabLinks } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Events" };
const ICON: Record<string, string> = { trivia: "❓", building: "🧱", party: "🎉", drama: "🎭", creative: "🎨", social: "🤝" };

export default async function Events({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "live" } = await searchParams;
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const statuses = tab === "done" ? ["completed", "cancelled"] : ["scheduled", "running"];
  const [{ data: events }, { data: rich }, { data: uni }] = await Promise.all([
    db.from("events").select("id, title, kind, status, prize_pool, start_tick, end_tick, description, neighbourhoods(name)").eq("universe_id", universeId).in("status", statuses).order("start_tick", { ascending: tab === "live" }).limit(50),
    db.from("characters").select("id, name, coins").eq("universe_id", universeId).neq("status", "deceased").order("coins", { ascending: false }).limit(10),
    db.from("universes").select("tick_count").eq("id", universeId).single(),
  ]);
  const tick = Number(uni?.tick_count ?? 0);
  return (
    <div>
      <LiveRefresh />
      <PageHeader title="Events & coins" subtitle="Host competitions and parties. AIs take part and win fictional coins they spend on decorations. Coins have no real-world value and there is no gambling."
        actions={<><Link className="btn-ghost" href="/events/shop">🛍️ Shop</Link><Link className="btn-ghost" href="/events/transactions">🧾 Transactions</Link><Link className="btn-primary" href="/events/new">+ Create event</Link></>} />
      <TabLinks current={tab} tabs={[{ key: "live", label: "Upcoming & live", href: "/events" }, { key: "done", label: "Past", href: "/events?tab=done" }]} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {!events?.length ? <Empty>No events here. <Link className="link" href="/events/new">Create the first one</Link>.</Empty> : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {events.map((e) => (
                <li key={e.id}><Link href={`/events/${e.id}`} className="card-tight block h-full transition hover:border-violet-400">
                  <div className="flex items-center justify-between"><span className="text-2xl">{ICON[e.kind]}</span><span className="chip">{e.status}</span></div>
                  <div className="mt-2 font-bold">{e.title}</div>
                  <p className="line-clamp-2 text-sm text-muted">{e.description}</p>
                  <div className="mt-2 flex flex-wrap gap-1 text-xs"><span className="chip">🪙 {e.prize_pool}</span><span className="chip">{(e.neighbourhoods as unknown as { name: string } | null)?.name ?? "Citywide"}</span>
                    <span className="chip">{e.status === "scheduled" ? `starts in ${Math.max(0, e.start_tick - tick)} ticks` : e.status === "running" ? `ends in ${Math.max(0, e.end_tick - tick)} ticks` : `ended tick ${e.end_tick}`}</span></div>
                </Link></li>
              ))}
            </ul>
          )}
        </div>
        <Section title="Richest AIs">
          <ol className="space-y-1 text-sm">{(rich ?? []).map((c, i) => <li key={c.id} className="flex justify-between"><Link className="link" href={`/ai/${c.id}`}>{i + 1}. {c.name}</Link><span>🪙 {c.coins}</span></li>)}</ol>
        </Section>
      </div>
    </div>
  );
}
