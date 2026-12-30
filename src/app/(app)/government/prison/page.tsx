import Link from "next/link";
import Avatar from "@/components/Avatar";
import SubmitButton from "@/components/SubmitButton";
import { Badge, Empty, PageHeader, Section } from "@/components/ui";
import { grantEarlyRelease, respondToComplaint } from "@/lib/actions/government";
import { requireUniverse } from "@/lib/auth";
import { charMap } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "../GovTabs";

export const metadata = { title: "Prison & work sentences" };

export default async function Prison() {
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: records }, { data: complaints }, { data: work }, { data: guards }, { data: uni }] = await Promise.all([
    db.from("prison_records").select("id, character_id, prisoner_number, cell, status, release_conditions, conduct, admitted_tick, release_tick, released_tick, history, sentences(kind)").eq("universe_id", universeId).order("admitted_tick", { ascending: false }).limit(80),
    db.from("prison_complaints").select("id, prison_record_id, content, status, response, created_at").eq("universe_id", universeId).order("created_at", { ascending: false }).limit(40),
    db.from("work_sentences").select("*").eq("universe_id", universeId).order("created_at", { ascending: false }).limit(40),
    db.from("police_assignments").select("id, officer_id, guarded_character_id, work_sentence_id, status").eq("universe_id", universeId).eq("duty", "guard_work_beneficiary"),
    db.from("universes").select("tick_count").eq("id", universeId).single(),
  ]);
  const names = await charMap(db, [...(records ?? []).map((r) => r.character_id), ...(work ?? []).flatMap((w) => [w.worker_id, w.beneficiary_id]), ...(guards ?? []).map((g) => g.officer_id)]);
  const n = (id: string | null) => (id ? <Link className="link" href={`/ai/${id}`}>{names.get(id)?.name ?? "…"}</Link> : "—");
  const open = (records ?? []).filter((r) => r.status === "incarcerated");
  const escaped = (records ?? []).filter((r) => r.status === "escaped");
  const past = (records ?? []).filter((r) => r.status === "released" || r.status === "closed").slice(0, 20);
  const recordOf = new Map((records ?? []).map((r) => [r.id, r]));
  const tick = Number(uni?.tick_count ?? 0);
  return (
    <div className="space-y-6">
      <PageHeader title="Prison & work sentences" subtitle="Prisoners wear a uniform and badge but keep their face, name and identity; their own outfit is returned on release. Escapes are abstract story events only." />
      <GovTabs current="prison" />
      <Section title={`In custody (${open.length})`}>
        {!open.length ? <Empty>The prison is empty.</Empty> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {open.map((r) => {
              const c = names.get(r.character_id);
              const kind = (r.sentences as unknown as { kind: string } | null)?.kind;
              return (
                <div key={r.id} className="card-tight">
                  <div className="flex gap-3">
                    {c ? <Avatar appearance={c.appearance} outfit={c.outfit} badge={c.prisoner_badge} idSeed={c.id} lifeStage={c.life_stage} size={72} /> : null}
                    <div className="min-w-0 text-sm">
                      <div className="font-bold">{n(r.character_id)}</div>
                      <div className="text-xs text-muted">#{r.prisoner_number} · cell {r.cell} · conduct {r.conduct}</div>
                      <div className="text-xs text-muted">{kind === "death" ? "Awaiting appeal window (death sentence)" : r.release_tick ? `Release at tick ${r.release_tick} (${Math.max(0, Number(r.release_tick) - tick)} to go)` : "No release date"}</div>
                      <div className="text-xs">{r.release_conditions}</div>
                    </div>
                  </div>
                  {kind !== "death" ? (
                    <form action={grantEarlyRelease.bind(null, r.id)} className="mt-2 flex gap-2">
                      <input name="conditions" className="input !py-1 text-xs" maxLength={200} placeholder="Conditions for early release…" />
                      <SubmitButton className="btn-ghost text-xs" confirm="Negotiate early release?">Release early</SubmitButton>
                    </form>
                  ) : null}
                  {(r.history as string[])?.length ? <details className="mt-2 text-xs text-muted"><summary className="cursor-pointer">History</summary><ul>{(r.history as string[]).map((h, i) => <li key={i}>{h}</li>)}</ul></details> : null}
                </div>
              );
            })}
          </div>
        )}
      </Section>
      {escaped.length ? (
        <Section title="Escaped (abstract story event)">
          <ul className="text-sm">{escaped.map((r) => <li key={r.id}>{n(r.character_id)} — #{r.prisoner_number}. Police are searching; recapture happens in later ticks.</li>)}</ul>
        </Section>
      ) : null}
      <Section title="Prisoner complaints">
        {!complaints?.length ? <Empty>No complaints filed.</Empty> : (
          <ul className="space-y-3">
            {complaints.map((cp) => (
              <li key={cp.id} className="card-tight text-sm">
                <div className="flex justify-between gap-2"><span>{n(recordOf.get(cp.prison_record_id)?.character_id ?? null)}: “{cp.content}”</span><Badge kind={cp.status === "open" ? "reported" : "clear"}>{cp.status}</Badge></div>
                {cp.response ? <p className="text-xs text-muted">Response: {cp.response}</p> : null}
                {cp.status === "open" ? (
                  <form action={respondToComplaint.bind(null, cp.id)} className="mt-2 flex flex-wrap gap-2">
                    <input name="response" className="input !py-1 flex-1 text-xs" maxLength={300} placeholder="Your response…" />
                    <select name="status" className="input !w-auto !py-1 text-xs"><option value="resolved">Resolve</option><option value="dismissed">Dismiss</option></select>
                    <SubmitButton className="btn-ghost text-xs">Send</SubmitButton>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <div id="work">
        <Section title="Work sentences">
          <p className="mb-3 rounded-lg border border-cyan-500/40 bg-cyan-500/10 p-2 text-sm">👮 Police officers guard the AI <b>receiving</b> the work, never the AI performing it. Workers keep their welfare protections, and no AI can own another AI. Work sentences cannot be appealed.</p>
          {!work?.length ? <Empty>No work sentences.</Empty> : (
            <ul className="space-y-3">
              {work.map((w) => {
                const g = (guards ?? []).filter((x) => x.work_sentence_id === w.id && x.status === "active");
                const welfare = w.welfare as Record<string, unknown>;
                return (
                  <li key={w.id} className="card-tight text-sm">
                    <div className="flex flex-wrap justify-between gap-2"><span><b>Worker:</b> {n(w.worker_id)} → <b>Receiving the work:</b> {n(w.beneficiary_id)}</span><Badge kind={w.status === "active" ? "on_trial" : "clear"}>{w.status}</Badge></div>
                    <div className="text-xs text-muted">Duties: {(w.duties as string[]).join(", ")} · {w.completed_ticks}/{w.duration_ticks} ticks · {w.completion_condition}</div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded bg-line"><div className="h-full bg-emerald-400" style={{ width: `${Math.min(100, (w.completed_ticks / w.duration_ticks) * 100)}%` }} /></div>
                    <div className="mt-1 text-xs">👮 Guarding {n(w.beneficiary_id)}: {g.length ? g.map((x, i) => <span key={x.id}>{i ? ", " : ""}{n(x.officer_id)}</span>) : <span className="text-muted">{w.status === "active" ? "officer being assigned" : "assignment ended"}</span>}</div>
                    <div className="text-xs text-muted">Welfare: {Object.entries(welfare).map(([k, v]) => `${k.replaceAll("_", " ")}: ${String(v)}`).join(" · ")}</div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
      {past.length ? <Section title="Released"><ul className="text-sm">{past.map((r) => <li key={r.id}>{n(r.character_id)} — #{r.prisoner_number}, released tick {r.released_tick ?? "?"} (own outfit restored)</li>)}</ul></Section> : null}
    </div>
  );
}
