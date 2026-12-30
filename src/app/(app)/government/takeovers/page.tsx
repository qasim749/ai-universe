import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import { Badge, Empty, PageHeader, Section } from "@/components/ui";
import { respondToTakeover } from "@/lib/actions/government";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "../GovTabs";

export const metadata = { title: "Takeovers" };

export default async function Takeovers() {
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: list }, { data: hoods }, { data: orgs }] = await Promise.all([
    db.from("takeovers").select("*").eq("universe_id", universeId).order("started_tick", { ascending: false }).limit(40),
    db.from("neighbourhoods").select("id, name").eq("universe_id", universeId),
    db.from("organisations").select("id, name, emblem").eq("universe_id", universeId),
  ]);
  const hood = new Map((hoods ?? []).map((h) => [h.id, h.name]));
  const org = new Map((orgs ?? []).map((o) => [o.id, o]));
  const active = (list ?? []).filter((t) => !["restored", "repelled"].includes(t.status));
  const past = (list ?? []).filter((t) => ["restored", "repelled"].includes(t.status));
  const Card = ({ t, actions }: { t: NonNullable<typeof list>[number]; actions: boolean }) => (
    <li className="card-tight">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold">{org.get(t.org_id)?.emblem} {org.get(t.org_id)?.name ?? "An organisation"} → <Link className="link" href={`/city/${t.neighbourhood_id}`}>{hood.get(t.neighbourhood_id)}</Link></div>
        <Badge kind={actions ? "on_trial" : "clear"}>{t.status.replace("_", " ")}</Badge>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded bg-line"><div className="h-full bg-rose-400" style={{ width: `${t.damage}%` }} /></div>
      <div className="text-xs text-muted">Abstract damage {t.damage}% · {t.police_deployed} officers deployed · started tick {t.started_tick}{t.resolved_tick ? ` · resolved tick ${t.resolved_tick}` : ""}</div>
      {(t.log as string[]).length ? <details className="mt-1 text-xs text-muted" open={actions}><summary className="cursor-pointer">Log</summary><ul>{(t.log as string[]).map((l, i) => <li key={i}>{l}</li>)}</ul></details> : null}
      {actions ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <form action={respondToTakeover.bind(null, t.id, "police")}><SubmitButton className="btn-ghost">👮 Send police</SubmitButton></form>
          <form action={respondToTakeover.bind(null, t.id, "negotiate")}><SubmitButton className="btn-ghost">🤝 Negotiate withdrawal</SubmitButton></form>
          <form action={respondToTakeover.bind(null, t.id, "repair")}><SubmitButton className="btn-ghost" confirm="Spend 150 coins on repairs?">🔧 Fund repairs (🪙150)</SubmitButton></form>
        </div>
      ) : null}
    </li>
  );
  return (
    <div className="space-y-6">
      <PageHeader title="Neighbourhood takeovers" subtitle="A fictional, reversible game mechanic: organisations occupy a neighbourhood, police respond, negotiations happen and builders repair the abstract damage." />
      <GovTabs current="takeovers" />
      <Section title={`Active (${active.length})`}>{active.length ? <ul className="space-y-3">{active.map((t) => <Card key={t.id} t={t} actions />)}</ul> : <Empty>All neighbourhoods are peaceful.</Empty>}</Section>
      {past.length ? <Section title="Resolved"><ul className="space-y-3">{past.map((t) => <Card key={t.id} t={t} actions={false} />)}</ul></Section> : null}
    </div>
  );
}
