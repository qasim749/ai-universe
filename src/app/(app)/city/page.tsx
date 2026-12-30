import Link from "next/link";
import LiveRefresh from "@/components/LiveRefresh";
import { PageHeader, Stat } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Palette, PublicSpace } from "@/lib/types";

export const metadata = { title: "AI City" };

export default async function City() {
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: hoods }, { data: walking }, { data: projects }, { data: orgs }] = await Promise.all([
    db.from("neighbourhoods").select("id, name, kind, description, climate, population, max_population, status, damage, palette, public_spaces, invented_by, controlled_by_org").eq("universe_id", universeId).order("created_at"),
    db.from("characters").select("neighbourhood_id, location_kind").eq("universe_id", universeId).in("location_kind", ["street", "park", "visiting", "backyard"]).eq("status", "active").limit(5000),
    db.from("city_projects").select("id, title, progress, status, kind").eq("universe_id", universeId).in("status", ["planned", "in_progress"]).order("created_at", { ascending: false }).limit(6),
    db.from("organisations").select("id, name").eq("universe_id", universeId),
  ]);
  const out = new Map<string, number>();
  for (const w of walking ?? []) out.set(w.neighbourhood_id, (out.get(w.neighbourhood_id) ?? 0) + 1);
  const orgName = new Map((orgs ?? []).map((o) => [o.id, o.name]));
  const total = (hoods ?? []).reduce((s, h) => s + h.population, 0);
  return (
    <div>
      <LiveRefresh />
      <PageHeader title="AI City" subtitle="Explore the neighbourhoods, see AIs out and about, and help run the city as its landlord."
        actions={<><Link className="btn-ghost" href="/city/builders">🏗️ Builders & projects</Link><Link className="btn-ghost" href="/animals">🐾 Animals</Link><Link className="btn-ghost" href="/population">👪 Population</Link><Link className="btn-primary" href="/events/new">Create event</Link></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Population" value={total.toLocaleString()} />
        <Stat label="Neighbourhoods" value={hoods?.length ?? 0} hint="new ones start with 50 AIs" />
        <Stat label="Out and about" value={(walking ?? []).length} hint="walking, visiting, in parks" />
        <Stat label="Active projects" value={projects?.length ?? 0} />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(hoods ?? []).map((h) => {
          const p = h.palette as Palette;
          return (
            <Link key={h.id} href={`/city/${h.id}`} className="card group overflow-hidden p-0 transition hover:border-violet-400">
              <div className="relative h-28" style={{ background: `linear-gradient(180deg, ${p.sky}, ${p.ground})` }}>
                <div className="absolute inset-x-0 bottom-2 flex justify-center gap-3 text-3xl">{(h.public_spaces as PublicSpace[]).slice(0, 4).map((s, i) => <span key={i} title={s.name}>{s.icon}</span>)}</div>
                {h.status !== "normal" ? <span className="absolute right-2 top-2 chip border-orange-400 text-orange-200">{h.status}{h.controlled_by_org ? ` · ${orgName.get(h.controlled_by_org)}` : ""}</span> : null}
                {h.kind === "original" ? <span className="absolute left-2 top-2 chip">Builder-invented</span> : null}
              </div>
              <div className="p-4">
                <div className="h2 group-hover:text-white">{h.name}</div>
                <p className="mt-1 line-clamp-2 text-sm text-muted">{h.description}</p>
                <p className="mt-2 text-xs text-muted">{h.climate}</p>
                <div className="mt-3 flex items-center justify-between text-xs text-muted"><span>{h.population.toLocaleString()} / {h.max_population.toLocaleString()} residents</span><span>{out.get(h.id) ?? 0} outside now</span></div>
                <div className="mt-1 h-1.5 rounded bg-line"><div className="h-1.5 rounded bg-gradient-to-r from-violet-500 to-cyan-400" style={{ width: `${Math.max(1, (h.population / h.max_population) * 100)}%` }} /></div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
