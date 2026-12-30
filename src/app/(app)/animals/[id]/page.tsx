import Link from "next/link";
import { notFound } from "next/navigation";
import SubmitButton from "@/components/SubmitButton";
import { PageHeader, Section } from "@/components/ui";
import { adoptPet, renameAnimal } from "@/lib/actions/world";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function Animal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const { data: a } = await db.from("animals").select("*").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!a) notFound();
  const [{ data: owner }, { data: habitat }, { data: hood }, { data: babies }, { data: parent }, { data: adopters }] = await Promise.all([
    a.owner_character_id ? db.from("characters").select("id, name").eq("id", a.owner_character_id).maybeSingle() : Promise.resolve({ data: null }),
    a.habitat_id ? db.from("habitats").select("name, kind").eq("id", a.habitat_id).maybeSingle() : Promise.resolve({ data: null }),
    a.neighbourhood_id ? db.from("neighbourhoods").select("id, name").eq("id", a.neighbourhood_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("animals").select("id, name, species, emoji").eq("parent_id", id),
    a.parent_id ? db.from("animals").select("id, name, species, emoji").eq("id", a.parent_id).maybeSingle() : Promise.resolve({ data: null }),
    a.adoptable ? db.from("characters").select("id, name").eq("universe_id", universeId).eq("status", "active").eq("life_stage", "adult").not("house_id", "is", null).order("name").limit(500) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  const mine = a.owner_user_id === userId;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<Link href="/animals" className="hover:underline">← Animals</Link>} title={`${a.emoji} ${a.name ?? a.species}`} subtitle={`${a.species} · ${a.life_stage} · ${a.personality}`} />
      <div className="grid gap-6 md:grid-cols-2">
        <Section title="About">
          <div className="mb-3 text-center text-8xl" style={{ animation: "bob 3s ease-in-out infinite" }}>{a.emoji}</div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-muted">Doing</dt><dd>{a.activity}</dd></div>
            <div><dt className="text-muted">Home</dt><dd>{a.home_house_id ? <Link className="link" href={`/houses/${a.home_house_id}`}>A house</Link> : habitat ? `${habitat.name} (${habitat.kind})` : "Roaming"}</dd></div>
            <div><dt className="text-muted">Owner</dt><dd>{mine ? "👑 You" : owner ? <Link className="link" href={`/ai/${owner.id}`}>{owner.name}</Link> : a.adoptable ? "Looking for a family" : "Nobody (wild)"}</dd></div>
            <div><dt className="text-muted">Neighbourhood</dt><dd>{hood ? <Link className="link" href={`/city/${hood.id}`}>{hood.name}</Link> : "—"}</dd></div>
            {parent ? <div><dt className="text-muted">Parent</dt><dd><Link className="link" href={`/animals/${parent.id}`}>{parent.emoji} {parent.name ?? parent.species}</Link></dd></div> : null}
          </dl>
          {babies?.length ? <p className="mt-3 text-sm">Babies: {babies.map((b, i) => <span key={b.id}>{i ? ", " : ""}<Link className="link" href={`/animals/${b.id}`}>{b.emoji} {b.name ?? b.species}</Link></span>)}</p> : null}
        </Section>
        {a.adoptable ? (
          <Section title="Adopt">
            <form action={adoptPet.bind(null, id)} className="space-y-3">
              <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" className="input" maxLength={30} defaultValue={a.name ?? ""} /></div>
              <div><label className="label" htmlFor="owner">New owner</label>
                <select id="owner" name="ownerCharacterId" className="input"><option value="">👑 Me (the landlord)</option>{(adopters ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <SubmitButton>Adopt</SubmitButton>
            </form>
          </Section>
        ) : mine || a.is_pet ? (
          <Section title="Rename">
            <form action={renameAnimal.bind(null, id)} className="flex gap-2"><input name="name" className="input" maxLength={30} defaultValue={a.name ?? ""} required /><SubmitButton className="btn-ghost">Save</SubmitButton></form>
          </Section>
        ) : null}
      </div>
    </div>
  );
}
