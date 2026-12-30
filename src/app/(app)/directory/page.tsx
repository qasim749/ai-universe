import Link from "next/link";
import CharacterCard from "@/components/CharacterCard";
import { Empty, PageHeader } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { CARD_COLS, type CardChar } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import { CATEGORIES } from "@/lib/world/content";

export const metadata = { title: "AI Directory" };
const PAGE = 48;

type SP = { q?: string; category?: string; hood?: string; status?: string; flag?: string; founders?: string; page?: string };

export default async function Directory({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  let q = db.from("characters").select(CARD_COLS, { count: "exact" }).eq("universe_id", universeId);
  if (sp.q) q = q.ilike("name", `%${sp.q.replace(/[%_]/g, "")}%`);
  if (sp.category && (CATEGORIES as readonly string[]).includes(sp.category)) q = q.eq("category_id", sp.category);
  if (sp.hood) q = q.eq("neighbourhood_id", sp.hood);
  if (sp.status && ["active", "imprisoned", "escaped", "deceased"].includes(sp.status)) q = q.eq("status", sp.status);
  if (sp.flag === "villainous") q = q.eq("is_villainous", true);
  if (sp.flag === "guilty") q = q.eq("legal_status", "convicted");
  if (sp.flag === "children") q = q.neq("life_stage", "adult");
  if (sp.founders) q = q.eq("is_founder", true);
  const [{ data, count }, { data: hoods }] = await Promise.all([
    q.order("is_founder", { ascending: false }).order("name").range((page - 1) * PAGE, page * PAGE - 1),
    db.from("neighbourhoods").select("id, name").eq("universe_id", universeId).order("created_at"),
  ]);
  const hoodName = new Map((hoods ?? []).map((h) => [h.id, h.name]));
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => `/directory?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)), page: String(p) })}`;
  return (
    <div>
      <PageHeader title="AI Directory" subtitle={`${(count ?? 0).toLocaleString()} AIs match. Villainous and legally guilty are separate — only a court conviction makes an AI guilty.`} />
      <form className="card mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <input name="q" defaultValue={sp.q} placeholder="Search by name" className="input lg:col-span-2" />
        <select name="category" defaultValue={sp.category ?? ""} className="input"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        <select name="hood" defaultValue={sp.hood ?? ""} className="input"><option value="">All neighbourhoods</option>{(hoods ?? []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
        <select name="status" defaultValue={sp.status ?? ""} className="input"><option value="">Any status</option><option value="active">Active</option><option value="imprisoned">In prison</option><option value="escaped">Escaped</option><option value="deceased">Archived</option></select>
        <select name="flag" defaultValue={sp.flag ?? ""} className="input"><option value="">Everyone</option><option value="villainous">Villainous</option><option value="guilty">Legally guilty</option><option value="children">Babies &amp; children</option></select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="founders" value="1" defaultChecked={!!sp.founders} /> Founding 50 only</label>
        <div className="flex gap-2 lg:col-span-5"><button className="btn-primary">Apply</button><Link className="btn-ghost" href="/directory">Reset</Link></div>
      </form>
      {!data?.length ? <Empty>No AIs match those filters.</Empty> : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(data as CardChar[]).map((c) => <CharacterCard key={c.id} c={c} hood={hoodName.get(c.neighbourhood_id ?? "")} />)}</div>
      )}
      {pages > 1 ? (
        <nav className="mt-6 flex items-center justify-center gap-2 text-sm" aria-label="Pagination">
          {page > 1 ? <Link className="btn-ghost" href={link(page - 1)}>← Prev</Link> : null}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn-ghost" href={link(page + 1)}>Next →</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
