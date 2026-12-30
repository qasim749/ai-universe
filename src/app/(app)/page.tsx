import Link from "next/link";
import ActivityFeed, { type Activity } from "@/components/ActivityFeed";
import CharacterCard from "@/components/CharacterCard";
import LiveRefresh from "@/components/LiveRefresh";
import SubmitButton from "@/components/SubmitButton";
import { PageHeader, Section, Stat } from "@/components/ui";
import { setPaused, stepSimulation } from "@/lib/actions/account";
import { requireUniverse } from "@/lib/auth";
import { CARD_COLS, type CardChar } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";

/** Fisher–Yates sample, fresh on every request. */
function pickRandom<T>(list: T[], n: number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}

export default async function Home() {
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const [hoods, feed, founders, events, takeovers, cases, convs, settings, births] = await Promise.all([
    db.from("neighbourhoods").select("id, name, population, max_population, status").eq("universe_id", universeId).order("created_at"),
    db.from("activity_log").select("id, kind, summary, created_at, tick").eq("universe_id", universeId).order("id", { ascending: false }).limit(25),
    db.from("characters").select(CARD_COLS).eq("universe_id", universeId).eq("is_founder", true).neq("status", "deceased").limit(60),
    db.from("events").select("id, title, kind, status, prize_pool").eq("universe_id", universeId).in("status", ["scheduled", "running"]).limit(5),
    db.from("takeovers").select("id, status, neighbourhoods(name), organisations(name)").eq("universe_id", universeId).not("status", "in", "(restored,repelled)"),
    db.from("court_cases").select("id, charge, status, characters(name)").eq("universe_id", universeId).in("status", ["scheduled", "hearing", "deliberation"]).limit(5),
    db.from("conversations").select("id", { count: "exact", head: true }).eq("universe_id", universeId).eq("status", "open"),
    db.from("ai_settings").select("paused").eq("universe_id", universeId).single(),
    db.from("births").select("id", { count: "exact", head: true }).eq("universe_id", universeId),
  ]);
  const population = (hoods.data ?? []).reduce((s, h) => s + h.population, 0);
  const hoodName = new Map((hoods.data ?? []).map((h) => [h.id, h.name]));
  const featured = pickRandom((founders.data ?? []) as CardChar[], 6);
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <PageHeader eyebrow="Your living AI civilisation" title="Welcome to AI Universe"
        subtitle="Watch your AIs talk, build, fall in love, start families, scheme, rebel and stand trial — all on their own."
        actions={<>
          <form action={stepSimulation}><SubmitButton className="btn-ghost" pendingText="Simulating…">⏭ Advance one tick</SubmitButton></form>
          <form action={setPaused.bind(null, !settings.data?.paused)}><SubmitButton className="btn-ghost">{settings.data?.paused ? "▶ Resume" : "⏸ Pause"}</SubmitButton></form>
          <Link href="/chat/new" className="btn-primary">💬 Start a chat</Link>
        </>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Residents" value={population.toLocaleString()} hint="active AIs" />
        <Stat label="Neighbourhoods" value={hoods.data?.length ?? 0} hint="max 10,000 each" />
        <Stat label="Open conversations" value={convs.count ?? 0} />
        <Stat label="Births" value={births.count ?? 0} hint="generational records" />
        <Stat label="Live events" value={events.data?.length ?? 0} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Live city feed" action={<span className="chip">updates every tick</span>}>
            <ActivityFeed items={(feed.data ?? []) as Activity[]} />
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Founding AIs" action={<Link className="link text-sm" href="/directory?founders=1">All 50 →</Link>}>
            <div className="space-y-2">{featured.map((c) => <CharacterCard key={c.id} c={c} hood={hoodName.get(c.neighbourhood_id ?? "")} />)}</div>
          </Section>
          <Section title="Happening now">
            <ul className="space-y-2 text-sm">
              {(takeovers.data ?? []).map((t) => (
                <li key={t.id}><Link className="link" href="/government/takeovers">⚠️ {(t.organisations as unknown as { name: string })?.name} — {(t.neighbourhoods as unknown as { name: string })?.name} ({t.status.replace("_", " ")})</Link></li>
              ))}
              {(events.data ?? []).map((e) => <li key={e.id}><Link className="link" href={`/events/${e.id}`}>🎉 {e.title}</Link> <span className="text-muted">· {e.status} · 🪙{e.prize_pool}</span></li>)}
              {(cases.data ?? []).map((c) => <li key={c.id}><Link className="link" href={`/government/court/${c.id}`}>⚖️ {(c.characters as unknown as { name: string })?.name}</Link> <span className="text-muted">· {c.status}</span></li>)}
              {!takeovers.data?.length && !events.data?.length && !cases.data?.length ? <li className="text-muted">Nothing urgent. <Link className="link" href="/events/new">Create an event?</Link></li> : null}
            </ul>
          </Section>
          <Section title="Neighbourhoods">
            <ul className="space-y-2">
              {(hoods.data ?? []).map((h) => (
                <li key={h.id}>
                  <Link href={`/city/${h.id}`} className="flex items-center justify-between text-sm hover:text-white">
                    <span>{h.name} {h.status !== "normal" ? <span className="text-orange-300">({h.status})</span> : null}</span>
                    <span className="text-muted">{h.population}/{h.max_population.toLocaleString()}</span>
                  </Link>
                  <div className="mt-1 h-1.5 rounded bg-line"><div className="h-1.5 rounded bg-gradient-to-r from-violet-500 to-cyan-400" style={{ width: `${Math.max(1, (h.population / h.max_population) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
