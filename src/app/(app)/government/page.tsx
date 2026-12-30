import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import { Badge, Empty, PageHeader, Section, Stat } from "@/components/ui";
import { createProject, decide, proposeDecision } from "@/lib/actions/government";
import { requireUniverse } from "@/lib/auth";
import { charMap } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "./GovTabs";

export const metadata = { title: "Government" };

export default async function Government() {
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: council }, { data: decisions }, { data: mansion }, { data: me }, { data: myJob }, { data: hoods }, { data: projects }, { count: prisoners }, { count: openCases }, { count: activeTakeovers }] = await Promise.all([
    db.from("employment").select("character_id, jobs!inner(title, kind, is_government)").eq("universe_id", universeId).eq("status", "active").eq("jobs.is_government", true).not("character_id", "is", null),
    db.from("government_decisions").select("*").eq("universe_id", universeId).order("created_at", { ascending: false }).limit(20),
    db.from("houses").select("id, name, size").eq("universe_id", universeId).eq("owner_user_id", userId).order("created_at").limit(3),
    db.from("profiles").select("display_name, coins").eq("id", userId).single(),
    db.from("employment").select("jobs(title)").eq("user_id", userId).eq("status", "active").maybeSingle(),
    db.from("neighbourhoods").select("id, name, status").eq("universe_id", universeId).order("created_at"),
    db.from("city_projects").select("id, title, kind, progress, status").eq("universe_id", universeId).in("status", ["planned", "in_progress"]).order("created_at", { ascending: false }).limit(8),
    db.from("prison_records").select("id", { count: "exact", head: true }).eq("universe_id", universeId).eq("status", "incarcerated"),
    db.from("court_cases").select("id", { count: "exact", head: true }).eq("universe_id", universeId).in("status", ["scheduled", "hearing", "deliberation"]),
    db.from("takeovers").select("id", { count: "exact", head: true }).eq("universe_id", universeId).not("status", "in", "(restored,repelled)"),
  ]);
  const names = await charMap(db, (council ?? []).map((c) => c.character_id));
  const job = (myJob?.jobs as unknown as { title: string } | null)?.title;
  return (
    <div className="space-y-6">
      <PageHeader title="Government" subtitle={`You are the landlord of AI City${job ? ` and also work as ${job}` : ""}. You hold the final say on council decisions, fund projects, manage jobs and oversee the justice system.`} />
      <GovTabs current="overview" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Treasury (your coins)" value={`🪙 ${me?.coins ?? 0}`} hint="Fictional, never exchangeable" />
        <Stat label="Open court cases" value={openCases ?? 0} />
        <Stat label="In prison" value={prisoners ?? 0} />
        <Stat label="Active takeovers" value={activeTakeovers ?? 0} hint={activeTakeovers ? <Link className="link" href="/government/takeovers">Respond →</Link> : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Council decisions">
            {!decisions?.length ? <Empty>No decisions yet — propose one below.</Empty> : (
              <ul className="space-y-3">
                {decisions.map((d) => (
                  <li key={d.id} className="card-tight">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold">{d.title} <span className="chip">{d.kind}</span></div>
                      <Badge kind={d.status === "approved" ? "clear" : d.status === "rejected" ? "convicted" : "reported"}>{d.status}</Badge>
                    </div>
                    <p className="text-sm text-muted">{d.description}</p>
                    <div className="mt-1 text-xs text-muted">Council vote: {d.votes_for} for · {d.votes_against} against</div>
                    {d.status === "proposed" ? (
                      <div className="mt-2 flex gap-2">
                        <form action={decide.bind(null, d.id, true)}><SubmitButton className="btn-primary">✅ Sign</SubmitButton></form>
                        <form action={decide.bind(null, d.id, false)}><SubmitButton className="btn-danger">✖ Veto</SubmitButton></form>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Propose a decision">
            <form action={proposeDecision} className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" required minLength={3} maxLength={100} placeholder="Free ice cream on Sundays" /></div>
              <div className="sm:col-span-2"><label className="label" htmlFor="description">Description</label><textarea id="description" name="description" className="input" required minLength={3} maxLength={600} rows={3} /></div>
              <div><label className="label" htmlFor="kind">Kind</label><select id="kind" name="kind" className="input">{["policy", "budget", "law", "response", "appointment"].map((k) => <option key={k}>{k}</option>)}</select></div>
              <div className="flex items-end"><SubmitButton>Send to council</SubmitButton></div>
            </form>
          </Section>
          <Section title="City projects" action={<Link className="link text-sm" href="/city/builders">All projects →</Link>}>
            <ul className="mb-4 space-y-1 text-sm">{(projects ?? []).map((p) => <li key={p.id}>🏗️ {p.title} <span className="text-muted">({p.kind}, {p.progress}%)</span></li>)}{!projects?.length ? <li className="text-muted">No active projects.</li> : null}</ul>
            <form action={createProject} className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className="label" htmlFor="ptitle">Project title</label><input id="ptitle" name="title" className="input" required minLength={3} maxLength={80} /></div>
              <div><label className="label" htmlFor="pkind">Kind</label><select id="pkind" name="kind" className="input">{["park", "road", "public_space", "housing", "repair", "new_neighbourhood"].map((k) => <option key={k} value={k}>{k.replace("_", " ")}</option>)}</select></div>
              <div><label className="label" htmlFor="phood">Neighbourhood</label><select id="phood" name="neighbourhoodId" className="input"><option value="">— (new neighbourhood only)</option>{(hoods ?? []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>
              <div><label className="label" htmlFor="budget">Budget (coins)</label><input id="budget" name="budget" type="number" min={0} max={10000} defaultValue={0} className="input" /></div>
              <div className="flex items-end"><SubmitButton>Commission</SubmitButton></div>
            </form>
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Your mansion">
            {mansion?.length ? <ul className="space-y-1 text-sm">{mansion.map((h) => <li key={h.id}><Link className="link" href={`/houses/${h.id}`}>👑 {h.name}</Link> <span className="text-muted">({h.size})</span></li>)}</ul>
              : <p className="text-sm text-muted">You haven&apos;t built a home yet. <Link className="link" href="/houses">Build a mansion →</Link></p>}
          </Section>
          <Section title="Mayor & council">
            <ul className="space-y-1 text-sm">
              {(council ?? []).map((c) => { const ch = names.get(c.character_id!); const j = c.jobs as unknown as { title: string }; return ch ? <li key={c.character_id}><Link className="link" href={`/ai/${ch.id}`}>{ch.name}</Link> <span className="text-muted">— {j.title}</span></li> : null; })}
              {!council?.length ? <li className="text-muted">No officials appointed.</li> : null}
            </ul>
          </Section>
          <Section title="Neighbourhood status">
            <ul className="space-y-1 text-sm">{(hoods ?? []).map((h) => <li key={h.id} className="flex justify-between"><Link className="link" href={`/city/${h.id}`}>{h.name}</Link><span className="text-muted">{h.status}</span></li>)}</ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
