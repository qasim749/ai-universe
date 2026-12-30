import Link from "next/link";
import { Empty, PageHeader, Section, TabLinks } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Animals & pets" };

export default async function Animals({ searchParams }: { searchParams: Promise<{ tab?: string; habitat?: string }> }) {
  const sp = await searchParams;
  const tab = sp.tab ?? "adoptable";
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  let q = db.from("animals").select("id, species, emoji, name, is_pet, adoptable, life_stage, activity, owner_user_id, owner_character_id, habitat_id").eq("universe_id", universeId);
  if (tab === "adoptable") q = q.eq("adoptable", true);
  else if (tab === "pets") q = q.eq("is_pet", true).eq("adoptable", false);
  else if (tab === "mine") q = q.eq("owner_user_id", userId);
  else q = q.eq("is_pet", false).eq("adoptable", false);
  if (sp.habitat) q = q.eq("habitat_id", sp.habitat);
  const [{ data: animals }, { data: habitats }] = await Promise.all([
    q.order("species").limit(300),
    db.from("habitats").select("id, name, kind, capacity, neighbourhood_id").eq("universe_id", universeId).order("name"),
  ]);
  const tabs = [["adoptable", "🏠 Up for adoption"], ["pets", "🐶 Pets"], ["mine", "👑 Your pets"], ["wild", "🌿 Wild animals"]].map(([key, label]) => ({ key, label, href: `/animals?tab=${key}` }));
  return (
    <div className="space-y-6">
      <PageHeader title="Animals & pets" subtitle="Animals have their own personalities, live in habitats, raise babies and can be adopted by AIs or by you." />
      <TabLinks tabs={tabs} current={tab} />
      <div className="grid gap-6 lg:grid-cols-4">
        <div className="lg:col-span-3">
          {!animals?.length ? <Empty>No animals here.</Empty> : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
              {animals.map((a) => (
                <li key={a.id}><Link href={`/animals/${a.id}`} className="card-tight block text-center hover:border-violet-400">
                  <div className="text-4xl">{a.emoji}</div>
                  <div className="font-bold">{a.name ?? a.species}</div>
                  <div className="text-xs text-muted">{a.species}{a.life_stage === "baby" ? " · baby" : ""}</div>
                  <div className="truncate text-xs text-muted">{a.activity}</div>
                </Link></li>
              ))}
            </ul>
          )}
        </div>
        <Section title="Habitats">
          <ul className="space-y-1 text-sm">
            <li><Link className="link" href={`/animals?tab=${tab}`}>All habitats</Link></li>
            {(habitats ?? []).map((h) => <li key={h.id}><Link className={sp.habitat === h.id ? "font-bold" : "link"} href={`/animals?tab=${tab}&habitat=${h.id}`}>{h.kind === "shelter" ? "🏠" : h.kind === "park" ? "🌳" : "🌿"} {h.name}</Link> <span className="text-xs text-muted">cap {h.capacity}</span></li>)}
          </ul>
        </Section>
      </div>
    </div>
  );
}
