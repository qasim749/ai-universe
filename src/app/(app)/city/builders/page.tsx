import Link from "next/link";
import LiveRefresh from "@/components/LiveRefresh";
import SubmitButton from "@/components/SubmitButton";
import { Empty, PageHeader, Section } from "@/components/ui";
import { createProject } from "@/lib/actions/government";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Builders & projects" };

export default async function Builders() {
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: projects }, { data: hoods }, { data: builders }, { data: invented }] = await Promise.all([
    db.from("city_projects").select("id, title, kind, progress, status, proposed_by_user, budget, created_at, neighbourhoods(name), characters(id, name)").eq("universe_id", universeId).order("created_at", { ascending: false }).limit(40),
    db.from("neighbourhoods").select("id, name").eq("universe_id", universeId).order("created_at"),
    db.from("employment").select("characters(id, name), jobs!inner(kind)").eq("universe_id", universeId).eq("status", "active").eq("jobs.kind", "builder").limit(60),
    db.from("neighbourhoods").select("id, name, description, characters!neighbourhoods_invented_by_fkey(name)").eq("universe_id", universeId).eq("kind", "original"),
  ]);
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <PageHeader eyebrow={<Link href="/city" className="hover:underline">← AI City</Link>} title="Builder AIs & city projects"
        subtitle="Builder AIs construct roads, homes, parks and public spaces — and invent completely original neighbourhoods. New neighbourhoods arrive with 50 residents." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Projects">
            {!projects?.length ? <Empty>No projects yet. Builders propose their own as the simulation runs, or commission one.</Empty> : (
              <ul className="space-y-3">
                {projects.map((p) => (
                  <li key={p.id} className="card-tight">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">{p.title}</span>
                      <span className="chip">{p.kind.replace("_", " ")} · {p.status.replace("_", " ")}</span>
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      {(p.neighbourhoods as unknown as { name: string } | null)?.name ?? "New neighbourhood"} · lead: {(p.characters as unknown as { id: string; name: string } | null) ? <Link className="link" href={`/ai/${(p.characters as unknown as { id: string }).id}`}>{(p.characters as unknown as { name: string }).name}</Link> : "awaiting a builder"}{p.proposed_by_user ? ` · commissioned by you (🪙${p.budget})` : " · proposed by a Builder AI"}
                    </div>
                    <div className="mt-2 h-2 rounded bg-line"><div className="h-2 rounded bg-gradient-to-r from-amber-400 to-orange-500" style={{ width: `${p.progress}%` }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Builder-invented neighbourhoods">
            {!invented?.length ? <Empty>None yet — builders will dream one up.</Empty> : (
              <ul className="space-y-2 text-sm">{invented.map((h) => <li key={h.id}><Link className="link font-bold" href={`/city/${h.id}`}>{h.name}</Link> — {h.description} <span className="text-muted">{(h.characters as unknown as { name: string } | null)?.name ? `(by ${(h.characters as unknown as { name: string }).name})` : ""}</span></li>)}</ul>
            )}
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Commission a project">
            <form action={createProject} className="space-y-3">
              <div><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" required minLength={3} maxLength={80} /></div>
              <div><label className="label" htmlFor="kind">Type</label>
                <select id="kind" name="kind" className="input"><option value="road">Road</option><option value="park">Park</option><option value="public_space">Public space</option><option value="housing">Housing</option><option value="repair">Repairs</option><option value="new_neighbourhood">Brand-new neighbourhood (designed by builders)</option></select></div>
              <div><label className="label" htmlFor="neighbourhoodId">Neighbourhood</label>
                <select id="neighbourhoodId" name="neighbourhoodId" className="input"><option value="">— (new neighbourhood)</option>{(hoods ?? []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>
              <div><label className="label" htmlFor="budget">Budget (fictional coins — speeds up the start)</label><input id="budget" name="budget" type="number" min={0} max={10000} defaultValue={0} className="input" /></div>
              <SubmitButton>Commission</SubmitButton>
            </form>
          </Section>
          <Section title={`Builders (${builders?.length ?? 0})`}>
            <ul className="flex flex-wrap gap-1.5">{(builders ?? []).map((b, i) => { const c = b.characters as unknown as { id: string; name: string }; return c ? <li key={i}><Link className="chip hover:text-white" href={`/ai/${c.id}`}>🏗️ {c.name}</Link></li> : null; })}</ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
