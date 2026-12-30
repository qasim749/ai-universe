import Link from "next/link";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { charMap } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "../GovTabs";

export const metadata = { title: "Organisations" };

export default async function Orgs() {
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: orgs }, { data: members }, { data: bases }] = await Promise.all([
    db.from("organisations").select("*").eq("universe_id", universeId).order("influence", { ascending: false }),
    db.from("org_memberships").select("org_id, status").eq("universe_id", universeId),
    db.from("secret_bases").select("id, org_id, name, kind, discovered").eq("universe_id", universeId),
  ]);
  const names = await charMap(db, (orgs ?? []).map((o) => o.leader_id), "id, name");
  return (
    <div className="space-y-6">
      <PageHeader title="Villainous organisations" subtitle="Cartoonish schemers recruit AIs, who may accept or refuse. Members can rebel and turn good. Everything here is fiction inside the simulation." />
      <GovTabs current="orgs" />
      {!orgs?.length ? <Empty>No organisations exist.</Empty> : (
        <div className="grid gap-4 md:grid-cols-2">
          {orgs.map((o) => {
            const m = (members ?? []).filter((x) => x.org_id === o.id);
            const count = (s: string) => m.filter((x) => x.status === s).length;
            return (
              <Link key={o.id} href={`/government/organisations/${o.id}`} className="card block hover:border-red-400">
                <div className="flex items-start justify-between gap-2"><h2 className="h2">{o.emblem} {o.name}</h2><Badge kind={o.status === "active" ? "villainous" : "clear"}>{o.status}</Badge></div>
                <p className="text-sm italic text-muted">“{o.motto}”</p>
                <div className="mt-2 text-sm">Leader: {o.leader_id ? names.get(o.leader_id)?.name ?? "…" : "none"} · Influence {o.influence}</div>
                <div className="text-xs text-muted">{count("active")} members · {count("invited")} pending invites · {count("rejected")} refused · {count("rebelled")} rebelled</div>
                <div className="text-xs text-muted">Bases: {(bases ?? []).filter((b) => b.org_id === o.id).map((b) => `${b.name}${b.discovered ? " (discovered)" : ""}`).join(", ") || "none"}</div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
