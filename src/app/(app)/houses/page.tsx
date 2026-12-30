import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import { Empty, PageHeader, Section } from "@/components/ui";
import { buildMyHouse } from "@/lib/actions/world";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Houses" };

export default async function Houses({ searchParams }: { searchParams: Promise<{ q?: string; hood?: string; page?: string }> }) {
  const sp = await searchParams;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  let q = db.from("houses").select("id, name, size, style, neighbourhood_id, owner_character_id, owner_user_id, characters!houses_owner_character_id_fkey(name, status)", { count: "exact" }).eq("universe_id", universeId);
  if (sp.q) q = q.ilike("name", `%${sp.q.replace(/[%_]/g, "")}%`);
  if (sp.hood) q = q.eq("neighbourhood_id", sp.hood);
  const [{ data: houses, count }, { data: hoods }, { data: mine }, { data: me }] = await Promise.all([
    q.order("name").range((page - 1) * 60, page * 60 - 1),
    db.from("neighbourhoods").select("id, name").eq("universe_id", universeId).order("created_at"),
    db.from("houses").select("id, name, size").eq("universe_id", universeId).eq("owner_user_id", userId),
    db.from("profiles").select("coins").eq("id", userId).single(),
  ]);
  const hoodName = new Map((hoods ?? []).map((h) => [h.id, h.name]));
  return (
    <div className="space-y-6">
      <PageHeader title="Houses & backyards" subtitle="Every AI has a permanent home with a backyard. Visit them, decorate rooms, place furniture — or build your own mansion." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <form className="flex flex-wrap gap-2">
            <input name="q" defaultValue={sp.q} className="input max-w-xs" placeholder="Search houses…" />
            <select name="hood" defaultValue={sp.hood ?? ""} className="input max-w-xs"><option value="">All neighbourhoods</option>{(hoods ?? []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
            <button className="btn-ghost">Filter</button>
          </form>
          {!houses?.length ? <Empty>No houses match.</Empty> : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {houses.map((h) => {
                const owner = h.characters as unknown as { name: string; status: string } | null;
                return (
                  <li key={h.id}><Link href={`/houses/${h.id}`} className="card-tight block hover:border-violet-400">
                    <div className="font-bold">{h.owner_user_id ? "👑 " : "🏡 "}{h.name}</div>
                    <div className="text-xs text-muted">{h.size} · {h.style} · {hoodName.get(h.neighbourhood_id ?? "")}</div>
                    <div className="text-xs text-muted">{h.owner_user_id ? "Your property" : owner ? `Home of ${owner.name}${owner.status === "deceased" ? " (archived)" : ""}` : "Vacant"}</div>
                  </Link></li>
                );
              })}
            </ul>
          )}
          <div className="flex justify-center gap-2 text-sm">
            {page > 1 ? <Link className="btn-ghost" href={`/houses?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.hood ? { hood: sp.hood } : {}), page: String(page - 1) })}`}>← Prev</Link> : null}
            {(count ?? 0) > page * 60 ? <Link className="btn-ghost" href={`/houses?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.hood ? { hood: sp.hood } : {}), page: String(page + 1) })}`}>Next →</Link> : null}
          </div>
        </div>
        <div className="space-y-6">
          <Section title="Your properties">
            {mine?.length ? <ul className="space-y-1 text-sm">{mine.map((h) => <li key={h.id}><Link className="link" href={`/houses/${h.id}`}>👑 {h.name}</Link> <span className="text-muted">({h.size})</span> · <Link className="link" href={`/houses/${h.id}/edit`}>edit</Link></li>)}</ul> : <p className="text-sm text-muted">You don&apos;t own a home yet.</p>}
          </Section>
          <Section title="Build your own home">
            <form action={buildMyHouse} className="space-y-3">
              <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" className="input" maxLength={60} placeholder="The Landlord's Mansion" /></div>
              <div><label className="label" htmlFor="size">Size</label>
                <select id="size" name="size" className="input" defaultValue="mansion"><option value="cottage">Cottage — 🪙200</option><option value="house">House — 🪙400</option><option value="villa">Villa — 🪙700</option><option value="mansion">Mansion (6 rooms) — 🪙1200</option></select></div>
              <div><label className="label" htmlFor="neighbourhoodId">Neighbourhood</label>
                <select id="neighbourhoodId" name="neighbourhoodId" className="input">{(hoods ?? []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>
              <p className="text-xs text-muted">You have 🪙 {me?.coins ?? 0}. Earn more by taking a job or funding fewer prize pools.</p>
              <SubmitButton pendingText="Building…">Build</SubmitButton>
            </form>
          </Section>
        </div>
      </div>
    </div>
  );
}
