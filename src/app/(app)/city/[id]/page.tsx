import Link from "next/link";
import { notFound } from "next/navigation";
import CharacterCard from "@/components/CharacterCard";
import CityMap, { type MapChar, type MapHouse } from "@/components/CityMap";
import LiveRefresh from "@/components/LiveRefresh";
import { PageHeader, Section, Stat } from "@/components/ui";
import { chatWith } from "@/lib/actions/chat";
import { requireUniverse } from "@/lib/auth";
import { CARD_COLS, type CardChar } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import type { Appearance, NeighbourhoodRow, Outfit } from "@/lib/types";
import { mapHeight } from "@/lib/world/neighbourhoods";

const MAP_LIMIT = 400;

/** ISO time `ms` milliseconds ago (per-request; server components render once). */
const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

export default async function Neighbourhood({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const { data } = await db.from("neighbourhoods").select("*").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!data) notFound();
  const hood = data as NeighbourhoodRow;
  const since = isoAgo(90_000);
  const [{ data: houses }, { data: chars }, { data: animals }, { data: residents }, { data: takeover }, { data: inventor }, { data: bases }, { data: habitats }] = await Promise.all([
    db.from("houses").select("id, name, lot_x, lot_y, size, exterior, owner_user_id, owner_character_id").eq("neighbourhood_id", id).order("lot_y").order("lot_x").limit(MAP_LIMIT),
    db.from("characters").select("id, name, x, y, target_x, target_y, activity, status, life_stage, appearance, outfit, is_villainous").eq("neighbourhood_id", id).in("status", ["active", "escaped"]).limit(MAP_LIMIT),
    db.from("animals").select("id, emoji, name, x, y").eq("neighbourhood_id", id).eq("adoptable", false).limit(80),
    db.from("characters").select(CARD_COLS).eq("neighbourhood_id", id).order("is_founder", { ascending: false }).order("name").limit(24),
    db.from("takeovers").select("id, status, damage, organisations(name)").eq("neighbourhood_id", id).not("status", "in", "(restored,repelled)").maybeSingle(),
    hood.invented_by ? db.from("characters").select("id, name").eq("id", hood.invented_by).single() : Promise.resolve({ data: null }),
    db.from("secret_bases").select("id, name, discovered").eq("neighbourhood_id", id),
    db.from("habitats").select("id, name, kind").eq("neighbourhood_id", id),
  ]);
  const ids = (chars ?? []).map((c) => c.id);
  const { data: recent } = ids.length ? await db.from("messages").select("character_id, content").in("character_id", ids.slice(0, 300)).gte("created_at", since).order("created_at", { ascending: false }).limit(20) : { data: [] };
  const bubbles: Record<string, string> = {};
  for (const m of recent ?? []) if (m.character_id && !bubbles[m.character_id]) bubbles[m.character_id] = m.content;
  const mapChars: MapChar[] = (chars ?? []).map((c) => {
    const a = c.appearance as Appearance, o = c.outfit as Outfit;
    return { id: c.id, name: c.name, x: c.x, y: c.y, target_x: c.target_x, target_y: c.target_y, activity: c.activity, status: c.status, life_stage: c.life_stage, skin: a.skin, hair: a.hairStyle === "bald" ? a.skin : a.hairColor, shirt: o.primary, prison: o.label === "prison", villain: c.is_villainous };
  });
  const lots = (houses?.length ?? 0) + hood.public_spaces.filter((s) => typeof (s as { lot?: number }).lot === "number").length;
  const outside = (chars ?? []).filter((c) => c.status === "active").length;
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <PageHeader eyebrow={<Link href="/city" className="hover:underline">← AI City</Link>} title={hood.name} subtitle={hood.description}
        actions={<><Link className="btn-ghost" href={`/directory?hood=${hood.id}`}>All residents</Link><Link className="btn-primary" href="/events/new">Host an event here</Link></>} />
      {takeover ? (
        <div className="rounded-xl border border-orange-500/40 bg-orange-500/10 p-3 text-sm">
          ⚠️ {(takeover.organisations as unknown as { name: string })?.name} has taken over this neighbourhood (fictional event) — status: {takeover.status.replace("_", " ")}, damage {takeover.damage}%. <Link className="link" href="/government/takeovers">Respond as landlord →</Link>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Residents" value={`${hood.population.toLocaleString()} / ${hood.max_population.toLocaleString()}`} />
        <Stat label="Homes" value={houses?.length ?? 0} hint={(houses?.length ?? 0) >= MAP_LIMIT ? `showing first ${MAP_LIMIT}` : undefined} />
        <Stat label="On the map" value={outside} />
        <Stat label="Status" value={hood.status} hint={hood.damage ? `${hood.damage}% fictional damage` : undefined} />
      </div>
      <CityMap palette={hood.palette} spaces={hood.public_spaces} roads={hood.roads} houses={(houses ?? []) as MapHouse[]} chars={mapChars} animals={animals ?? []}
        bubbles={bubbles} height={mapHeight(lots)} chatWith={chatWith} damaged={hood.damage} />
      <p className="text-xs text-muted">Click an AI to see what they are doing or invite them into a conversation. Click a house to visit it. AIs move every simulation tick.</p>
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="About">
          <ul className="space-y-2 text-sm">
            <li><span className="text-muted">Architecture:</span> {hood.architecture}</li>
            <li><span className="text-muted">Climate:</span> {hood.climate}</li>
            <li><span className="text-muted">Wildlife:</span> {hood.wildlife.join(", ")}</li>
            <li><span className="text-muted">Public spaces:</span> {hood.public_spaces.map((s) => `${s.icon} ${s.name}`).join(" · ")}</li>
            <li><span className="text-muted">Habitats:</span> {(habitats ?? []).map((h) => <Link key={h.id} className="link mr-2" href={`/animals?habitat=${h.id}`}>{h.name}</Link>)}</li>
            {inventor ? <li><span className="text-muted">Designed by Builder AI:</span> <Link className="link" href={`/ai/${inventor.id}`}>{inventor.name}</Link></li> : null}
            {(bases ?? []).filter((b) => b.discovered).map((b) => <li key={b.id}>🕵️ Discovered secret base: <Link className="link" href={`/government/bases/${b.id}`}>{b.name}</Link></li>)}
          </ul>
        </Section>
        <div className="lg:col-span-2">
          <Section title="Residents" action={<Link className="link text-sm" href={`/directory?hood=${hood.id}`}>See all →</Link>}>
            <div className="grid gap-2 sm:grid-cols-2">{((residents ?? []) as CardChar[]).map((c) => <CharacterCard key={c.id} c={c} />)}</div>
          </Section>
        </div>
      </div>
    </div>
  );
}
