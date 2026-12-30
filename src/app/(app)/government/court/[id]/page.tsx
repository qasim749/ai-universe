import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/components/Avatar";
import { Badge, PageHeader, Section, legalLabel } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { charMap } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "../../GovTabs";

export default async function CaseDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const { data: c } = await db.from("court_cases").select("*").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!c) notFound();
  const [{ data: witnesses }, { data: verdicts }, { data: sentences }, { data: evidence }] = await Promise.all([
    db.from("witnesses").select("character_id, side, testimony").eq("case_id", id),
    db.from("verdicts").select("*").eq("case_id", id),
    db.from("sentences").select("*, appeals(id, grounds, status, filed_tick, decided_tick), work_sentences(id, worker_id, beneficiary_id, duties, completed_ticks, duration_ticks, status)").eq("case_id", id),
    c.investigation_id ? db.from("evidence").select("description, strength, collected_by").eq("investigation_id", c.investigation_id) : Promise.resolve({ data: [] as { description: string; strength: number; collected_by: string | null }[] }),
  ]);
  const asList = <T,>(x: unknown): T[] => (Array.isArray(x) ? x : x ? [x] : []) as T[];
  const ws = (sentences ?? []).flatMap((s) => asList<{ worker_id: string; beneficiary_id: string }>(s.work_sentences));
  const names = await charMap(db, [c.accused_id, ...(witnesses ?? []).map((w) => w.character_id), ...(evidence ?? []).map((e) => e.collected_by), ...ws.flatMap((w) => [w.worker_id, w.beneficiary_id])]);
  const accused = names.get(c.accused_id);
  const n = (cid: string | null) => (cid ? <Link className="link" href={`/ai/${cid}`}>{names.get(cid)?.name ?? "…"}</Link> : "—");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<Link href="/government/court" className="hover:underline">← Court</Link>} title={c.charge} subtitle={`${c.judge_name} presiding · hearing at tick ${c.hearing_tick}${c.is_historical ? " · historical case from before the city's founding" : ""}`} actions={<Badge kind="on_trial">{c.status}</Badge>} />
      <GovTabs current="court" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="The accused">
          {accused ? (
            <div className="flex flex-col items-center gap-2 text-center">
              <Avatar appearance={accused.appearance} outfit={accused.outfit} badge={accused.prisoner_badge} idSeed={accused.id} lifeStage={accused.life_stage} archived={accused.status === "deceased"} size={120} />
              <Link className="link font-bold" href={`/ai/${accused.id}`}>{accused.name}</Link>
              <div className="flex flex-wrap justify-center gap-1"><Badge kind={accused.legal_status}>{legalLabel(accused.legal_status)}</Badge>{accused.is_villainous ? <Badge kind="villainous">villainous</Badge> : null}</div>
              {accused.status === "imprisoned" ? <p className="text-xs text-muted">Appears in court in prison uniform with badge {accused.prisoner_badge}; face, name and identity unchanged.</p> : null}
            </div>
          ) : null}
        </Section>
        <div className="space-y-6 lg:col-span-2">
          <Section title="Arguments">
            <p className="text-sm"><b>Prosecution:</b> {c.prosecution ?? "To be presented at the hearing."}</p>
            <p className="mt-2 text-sm"><b>Defence:</b> {c.defence ?? "To be presented at the hearing."}</p>
          </Section>
          <Section title="Evidence">
            <ul className="space-y-1 text-sm">{(evidence ?? []).map((e, i) => <li key={i}>🔎 {e.description} <span className="text-muted">(strength {e.strength}, collected by {n(e.collected_by)})</span></li>)}{!evidence?.length ? <li className="text-muted">No evidence on file.</li> : null}</ul>
          </Section>
          <Section title="Witnesses">
            <ul className="space-y-2 text-sm">{(witnesses ?? []).map((w) => <li key={w.character_id}><span className="chip">{w.side}</span> {n(w.character_id)}: <span className="italic text-muted">“{w.testimony}”</span></li>)}{!witnesses?.length ? <li className="text-muted">No witnesses called.</li> : null}</ul>
          </Section>
          <Section title="Verdict & sentence">
            {(verdicts ?? []).map((v) => <div key={v.id} className="mb-2"><Badge kind={v.overturned ? "acquitted" : v.outcome === "guilty" ? "convicted" : "acquitted"}>{v.overturned ? "Guilty verdict overturned on appeal" : v.outcome === "guilty" ? "Guilty" : "Not guilty"}</Badge><p className="mt-1 text-sm text-muted">{v.reasoning}</p></div>)}
            {!verdicts?.length ? <p className="text-sm text-muted">The court has not reached a verdict.</p> : null}
            {(sentences ?? []).map((s) => {
              const appeals = (s.appeals as unknown as { id: string; grounds: string; status: string; filed_tick: number }[]) ?? [];
              const w = asList<{ worker_id: string; beneficiary_id: string; duties: string[]; completed_ticks: number; duration_ticks: number }>(s.work_sentences)[0];
              return (
                <div key={s.id} className="card-tight mt-2 text-sm">
                  <div className="font-bold">Sentence: {s.kind.replace("_", " ")}{s.duration_ticks ? ` · ${s.duration_ticks} ticks` : ""} <span className="chip">{s.status.replace("_", " ")}</span></div>
                  {s.kind === "death" ? <p className="text-muted">A non-graphic game-state change: if carried out, the AI is archived and their chat history is preserved.</p> : null}
                  {w ? <p className="text-muted">{n(w.worker_id)} performs {w.duties.join(", ")} for {n(w.beneficiary_id)} ({w.completed_ticks}/{w.duration_ticks}). Police officers guard {n(w.beneficiary_id)}, the AI receiving the work. <Link className="link" href="/government/prison#work">Details →</Link></p> : null}
                  <p className="text-xs text-muted">{s.appealable ? "This sentence can be appealed." : "Work sentences cannot be appealed."}</p>
                  {appeals.map((a) => <p key={a.id} className="text-xs">📜 Appeal ({a.status}, filed tick {a.filed_tick}): {a.grounds}</p>)}
                </div>
              );
            })}
          </Section>
        </div>
      </div>
    </div>
  );
}
