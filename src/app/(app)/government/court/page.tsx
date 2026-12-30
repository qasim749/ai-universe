import Link from "next/link";
import { Badge, Empty, PageHeader, Section, TabLinks } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { charMap } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "../GovTabs";

export const metadata = { title: "Court" };

export default async function Court({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = (await searchParams).tab ?? "cases";
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: cases }, { data: reports }, { data: invs }] = await Promise.all([
    db.from("court_cases").select("id, accused_id, charge, status, hearing_tick, is_historical, judge_name, verdicts(outcome, overturned)").eq("universe_id", universeId).order("created_at", { ascending: false }).limit(100),
    db.from("reports").select("id, accused_id, reporter_character_id, reporter_user, description, status, created_tick").eq("universe_id", universeId).order("created_at", { ascending: false }).limit(100),
    db.from("investigations").select("id, accused_id, lead_officer_id, status, evidence_strength, findings, opened_tick").eq("universe_id", universeId).order("opened_tick", { ascending: false }).limit(100),
  ]);
  const names = await charMap(db, [...(cases ?? []).map((c) => c.accused_id), ...(reports ?? []).flatMap((r) => [r.accused_id, r.reporter_character_id]), ...(invs ?? []).flatMap((i) => [i.accused_id, i.lead_officer_id])], "id, name");
  const n = (id: string | null) => (id ? <Link className="link" href={`/ai/${id}`}>{names.get(id)?.name ?? "…"}</Link> : <span className="text-muted">—</span>);
  return (
    <div className="space-y-6">
      <PageHeader title="Court of AI City" subtitle="Reports lead to police investigations; strong evidence goes to trial. Only a court verdict makes an AI legally guilty — being villainous is not a crime." />
      <GovTabs current="court" />
      <TabLinks current={tab} tabs={[{ key: "cases", label: `Cases (${cases?.length ?? 0})`, href: "/government/court" }, { key: "reports", label: `Reports (${reports?.length ?? 0})`, href: "/government/court?tab=reports" }, { key: "investigations", label: `Investigations (${invs?.length ?? 0})`, href: "/government/court?tab=investigations" }]} />
      {tab === "cases" ? (
        <Section title="Court cases">
          {!cases?.length ? <Empty>No cases.</Empty> : <ul className="divide-y divide-line">{cases.map((c) => {
            const v = (c.verdicts as unknown as { outcome: string; overturned: boolean }[])?.[0];
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div><Link href={`/government/court/${c.id}`} className="font-bold hover:underline">{c.charge}</Link><div className="text-xs text-muted">Accused: {n(c.accused_id)} · {c.judge_name} · hearing tick {c.hearing_tick}{c.is_historical ? " · historical" : ""}</div></div>
                <div className="flex gap-1"><Badge kind={c.status === "decided" || c.status === "closed" ? "clear" : "on_trial"}>{c.status}</Badge>{v ? <Badge kind={v.overturned ? "acquitted" : v.outcome === "guilty" ? "convicted" : "acquitted"}>{v.overturned ? "overturned on appeal" : v.outcome.replace("_", " ")}</Badge> : null}</div>
              </li>
            );
          })}</ul>}
        </Section>
      ) : tab === "reports" ? (
        <Section title="Reports filed">
          {!reports?.length ? <Empty>No reports.</Empty> : <ul className="divide-y divide-line">{reports.map((r) => (
            <li key={r.id} className="py-2"><div className="flex flex-wrap justify-between gap-2"><span>Against {n(r.accused_id)} by {r.reporter_user ? "👑 you" : n(r.reporter_character_id)}</span><Badge kind={r.status === "dismissed" ? "clear" : "reported"}>{r.status.replaceAll("_", " ")}</Badge></div><p className="text-sm text-muted">{r.description}</p></li>
          ))}</ul>}
        </Section>
      ) : (
        <Section title="Police investigations">
          {!invs?.length ? <Empty>No investigations.</Empty> : <ul className="divide-y divide-line">{invs.map((i) => (
            <li key={i.id} className="py-2">
              <div className="flex flex-wrap justify-between gap-2"><span>Investigating {n(i.accused_id)} · lead officer {n(i.lead_officer_id)}</span><Badge kind={i.status === "open" ? "under_investigation" : "clear"}>{i.status.replaceAll("_", " ")}</Badge></div>
              <div className="mt-1 h-2 w-full max-w-xs overflow-hidden rounded bg-line"><div className="h-full bg-cyan-400" style={{ width: `${i.evidence_strength}%` }} /></div>
              <div className="text-xs text-muted">Evidence strength {i.evidence_strength}% · opened tick {i.opened_tick}{i.findings ? ` · ${i.findings}` : ""}</div>
            </li>
          ))}</ul>}
        </Section>
      )}
    </div>
  );
}
