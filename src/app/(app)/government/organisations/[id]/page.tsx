import Link from "next/link";
import { notFound } from "next/navigation";
import CharacterCard from "@/components/CharacterCard";
import { Badge, PageHeader, Section } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { charMap } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "../../GovTabs";

const STATUS_LABEL: Record<string, string> = { active: "Members", invited: "Invited (deciding)", rejected: "Refused to join", rebelled: "Rebelled & turned good", left: "Left", expelled: "Expelled" };

export default async function Org({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const { data: org } = await db.from("organisations").select("*").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!org) notFound();
  const [{ data: members }, { data: bases }, { data: takeovers }, { data: hoods }] = await Promise.all([
    db.from("org_memberships").select("id, character_id, role, status, offer, invited_by, decided_tick, created_at").eq("org_id", id).order("created_at"),
    db.from("secret_bases").select("*").eq("org_id", id),
    db.from("takeovers").select("id, neighbourhood_id, status, damage, started_tick").eq("org_id", id).order("started_tick", { ascending: false }),
    db.from("neighbourhoods").select("id, name").eq("universe_id", universeId),
  ]);
  const chars = await charMap(db, (members ?? []).flatMap((m) => [m.character_id, m.invited_by]));
  const hood = new Map((hoods ?? []).map((h) => [h.id, h.name]));
  const groups = Object.keys(STATUS_LABEL).map((s) => ({ s, list: (members ?? []).filter((m) => m.status === s) })).filter((g) => g.list.length);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<Link href="/government/organisations" className="hover:underline">← Organisations</Link>} title={`${org.emblem} ${org.name}`} subtitle={`“${org.motto}” · influence ${org.influence} · founded tick ${org.founded_tick}`} actions={<Badge kind="villainous">{org.status}</Badge>} />
      <GovTabs current="orgs" />
      {groups.map((g) => (
        <Section key={g.s} title={`${STATUS_LABEL[g.s]} (${g.list.length})`}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {g.list.map((m) => { const c = chars.get(m.character_id); return c ? (
              <div key={m.id}>
                <CharacterCard c={c} />
                <div className="mt-1 text-xs text-muted">{m.role}{m.offer ? ` · offer: ${m.offer}` : ""}{m.invited_by ? ` · invited by ${chars.get(m.invited_by)?.name ?? "…"}` : ""}{m.decided_tick != null ? ` · decided tick ${m.decided_tick}` : ""}</div>
              </div>
            ) : null; })}
          </div>
        </Section>
      ))}
      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Secret bases">
          <ul className="space-y-1 text-sm">{(bases ?? []).map((b) => <li key={b.id}><Link className="link" href={`/government/bases/${b.id}`}>🏴 {b.name}</Link> <span className="text-muted">({b.kind.replaceAll("_", " ")}{b.discovered ? ", discovered" : ", hidden"})</span></li>)}{!bases?.length ? <li className="text-muted">None.</li> : null}</ul>
        </Section>
        <Section title="Takeover history">
          <ul className="space-y-1 text-sm">{(takeovers ?? []).map((t) => <li key={t.id}>{hood.get(t.neighbourhood_id)} — {t.status} (damage {t.damage}%, tick {t.started_tick})</li>)}{!takeovers?.length ? <li className="text-muted">None.</li> : null}</ul>
        </Section>
      </div>
    </div>
  );
}
