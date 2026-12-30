import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/components/Avatar";
import LiveRefresh from "@/components/LiveRefresh";
import SubmitButton from "@/components/SubmitButton";
import { PageHeader, Section } from "@/components/ui";
import { cancelEvent } from "@/lib/actions/world";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Appearance, Outfit } from "@/lib/types";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const { data: ev } = await db.from("events").select("*, neighbourhoods(id, name)").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!ev) notFound();
  const [{ data: parts }, { data: uni }] = await Promise.all([
    db.from("event_participants").select("score, placement, coins_won, characters(id, name, appearance, outfit, prisoner_badge, life_stage)").eq("event_id", id).order("score", { ascending: false }),
    db.from("universes").select("tick_count").eq("id", universeId).single(),
  ]);
  const tick = Number(uni?.tick_count ?? 0);
  const hood = ev.neighbourhoods as unknown as { id: string; name: string } | null;
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <PageHeader eyebrow={<Link href="/events" className="hover:underline">← Events</Link>} title={ev.title} subtitle={ev.description}
        actions={["scheduled", "running"].includes(ev.status) ? <form action={cancelEvent.bind(null, id)}><SubmitButton className="btn-danger" confirm="Cancel this event? Your prize pool will be refunded.">Cancel event</SubmitButton></form> : null} />
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="chip">{ev.kind}</span><span className="chip">{ev.status}</span><span className="chip">🪙 {ev.prize_pool} prize pool (50/30/20%)</span>
        <span className="chip">{hood ? <Link href={`/city/${hood.id}`}>{hood.name}</Link> : "Citywide"}</span>
        <span className="chip">ticks {ev.start_tick}–{ev.end_tick} (now {tick})</span>
      </div>
      <Section title={ev.status === "completed" ? "Results" : "Participants"}>
        {!parts?.length ? <p className="text-sm text-muted">AIs will sign up when the event starts.</p> : (
          <ol className="grid gap-2 sm:grid-cols-2">
            {parts.map((p, i) => {
              const c = p.characters as unknown as { id: string; name: string; appearance: Appearance; outfit: Outfit; prisoner_badge: string | null; life_stage: "adult" };
              return (
                <li key={c.id} className="card-tight flex items-center gap-3">
                  <span className="w-6 text-center font-bold">{p.placement ? ["🥇", "🥈", "🥉"][p.placement - 1] ?? p.placement : i + 1}</span>
                  <Avatar appearance={c.appearance} outfit={c.outfit} badge={c.prisoner_badge} idSeed={c.id + "ev"} size={40} />
                  <Link className="link flex-1" href={`/ai/${c.id}`}>{c.name}</Link>
                  <span className="text-sm text-muted">{p.score} pts{p.coins_won ? ` · 🪙${p.coins_won}` : ""}</span>
                </li>
              );
            })}
          </ol>
        )}
      </Section>
    </div>
  );
}
