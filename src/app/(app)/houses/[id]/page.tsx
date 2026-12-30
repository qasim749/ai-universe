import Link from "next/link";
import { notFound } from "next/navigation";
import HouseEditor, { type CatalogItem, type Placed } from "@/components/HouseEditor";
import LiveRefresh from "@/components/LiveRefresh";
import { PageHeader, Section } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Room } from "@/lib/types";

export default async function House({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const { data: house } = await db.from("houses").select("*, neighbourhoods(id, name)").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!house) notFound();
  const [{ data: backyard }, { data: items }, { data: catalog }, { data: residents }, { data: visitors }, { data: pets }] = await Promise.all([
    db.from("backyards").select("theme, width, height").eq("house_id", id).maybeSingle(),
    db.from("placed_items").select("id, item_id, area, room_index, x, y, rotation").eq("house_id", id),
    db.from("decoration_catalog").select("id, name, icon, kind, price, width, height"),
    db.from("characters").select("id, name, life_stage, status").eq("house_id", id),
    db.from("characters").select("id, name, activity, location_kind").eq("visiting_house_id", id).in("location_kind", ["visiting", "backyard", "work"]),
    db.from("animals").select("id, name, emoji, species").eq("home_house_id", id),
  ]);
  const hood = house.neighbourhoods as unknown as { id: string; name: string } | null;
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <PageHeader eyebrow={hood ? <Link href={`/city/${hood.id}`} className="hover:underline">← {hood.name}</Link> : "House"} title={house.name}
        subtitle={`${house.size} · ${house.style}${house.owner_user_id === userId ? " · your property" : ""}`}
        actions={<Link className="btn-primary" href={`/houses/${id}/edit`}>🛠️ Open house editor</Link>} />
      <HouseEditor houseId={id} rooms={house.rooms as Room[]} backyard={backyard ?? { theme: "Garden", width: 12, height: 8 }} items={(items ?? []) as Placed[]} catalog={(catalog ?? []) as CatalogItem[]} available={{}} readOnly />
      <div className="grid gap-6 md:grid-cols-3">
        <Section title="Who lives here">
          <ul className="space-y-1 text-sm">{(residents ?? []).map((r) => <li key={r.id}><Link className="link" href={`/ai/${r.id}`}>{r.name}</Link> <span className="text-muted">({r.life_stage}{r.status !== "active" ? `, ${r.status}` : ""})</span></li>)}{house.owner_user_id ? <li>👑 The landlord</li> : null}{!residents?.length && !house.owner_user_id ? <li className="text-muted">Vacant</li> : null}</ul>
        </Section>
        <Section title="Visiting now">
          <ul className="space-y-1 text-sm">{(visitors ?? []).map((v) => <li key={v.id}><Link className="link" href={`/ai/${v.id}`}>{v.name}</Link> <span className="text-muted">— {v.activity}</span></li>)}{!visitors?.length ? <li className="text-muted">No visitors right now.</li> : null}</ul>
        </Section>
        <Section title="Pets">
          <ul className="space-y-1 text-sm">{(pets ?? []).map((p) => <li key={p.id}><Link className="link" href={`/animals/${p.id}`}>{p.emoji} {p.name ?? p.species}</Link></li>)}{!pets?.length ? <li className="text-muted">No pets live here.</li> : null}</ul>
        </Section>
      </div>
    </div>
  );
}
