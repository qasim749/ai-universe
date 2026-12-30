import Link from "next/link";
import { Empty, PageHeader, Section, Stat } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { charMap } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Population" };

export default async function Population() {
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: hoods }, { data: births }, { data: families }, { count: total }, { count: kids }, { count: archived }, { data: gens }] = await Promise.all([
    db.from("neighbourhoods").select("id, name, population, max_population, invented_by").eq("universe_id", universeId).order("created_at"),
    db.from("births").select("child_id, parent1_id, parent2_id, generation, tick, neighbourhood_id").eq("universe_id", universeId).order("tick", { ascending: false }).limit(30),
    db.from("families").select("id, name, founded_tick, family_members(character_id, role)").eq("universe_id", universeId).order("founded_tick", { ascending: false }).limit(30),
    db.from("characters").select("id", { count: "exact", head: true }).eq("universe_id", universeId).neq("status", "deceased"),
    db.from("characters").select("id", { count: "exact", head: true }).eq("universe_id", universeId).neq("life_stage", "adult").neq("status", "deceased"),
    db.from("characters").select("id", { count: "exact", head: true }).eq("universe_id", universeId).eq("status", "deceased"),
    db.from("characters").select("generation").eq("universe_id", universeId).order("generation", { ascending: false }).limit(1),
  ]);
  const names = await charMap(db, [...(births ?? []).flatMap((b) => [b.child_id, b.parent1_id, b.parent2_id]), ...(families ?? []).flatMap((f) => (f.family_members as unknown as { character_id: string }[]).map((m) => m.character_id))], "id, name");
  const n = (id: string | null) => (id ? <Link className="link" href={`/ai/${id}`}>{names.get(id)?.name ?? "…"}</Link> : null);
  const hood = new Map((hoods ?? []).map((h) => [h.id, h.name]));
  return (
    <div className="space-y-6">
      <PageHeader title="Population & families" subtitle="AIs form partnerships, have babies who grow into children and adults, and families span generations. Each neighbourhood holds at most 10,000 residents; when one is full, newcomers are redirected or a new neighbourhood is founded." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Living AIs" value={total ?? 0} />
        <Stat label="Babies & children" value={kids ?? 0} />
        <Stat label="Newest generation" value={gens?.[0]?.generation ?? 1} />
        <Stat label="Archived" value={archived ?? 0} hint="Chat history preserved" />
      </div>
      <Section title="Neighbourhood capacity">
        <ul className="space-y-2">
          {(hoods ?? []).map((h) => (
            <li key={h.id}>
              <div className="flex justify-between text-sm"><Link className="link" href={`/city/${h.id}`}>{h.name}{h.invented_by ? " ✨" : ""}</Link><span className="text-muted">{h.population.toLocaleString()} / {h.max_population.toLocaleString()}</span></div>
              <div className="h-2 w-full overflow-hidden rounded bg-line"><div className="h-full bg-violet-400" style={{ width: `${Math.max(0.5, (h.population / h.max_population) * 100)}%` }} /></div>
            </li>
          ))}
        </ul>
      </Section>
      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Recent births">
          {!births?.length ? <Empty>No births yet.</Empty> : <ul className="space-y-1 text-sm">{births.map((b) => <li key={b.child_id}>🍼 {n(b.child_id)} — child of {n(b.parent1_id)}{b.parent2_id ? <> &amp; {n(b.parent2_id)}</> : null} · gen {b.generation} · {hood.get(b.neighbourhood_id ?? "") ?? ""} · tick {b.tick}</li>)}</ul>}
        </Section>
        <Section title="Families">
          {!families?.length ? <Empty>No families yet.</Empty> : <ul className="space-y-2 text-sm">{families.map((f) => {
            const m = f.family_members as unknown as { character_id: string; role: string }[];
            return <li key={f.id}><b>{f.name}</b> <span className="text-xs text-muted">(since tick {f.founded_tick})</span><div className="text-xs">Parents: {m.filter((x) => x.role === "parent").map((x, i) => <span key={x.character_id}>{i ? ", " : ""}{n(x.character_id)}</span>)} · Children: {m.filter((x) => x.role === "child").map((x, i) => <span key={x.character_id}>{i ? ", " : ""}{n(x.character_id)}</span>)}</div></li>;
          })}</ul>}
        </Section>
      </div>
    </div>
  );
}
