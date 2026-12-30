import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, Section } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "../../GovTabs";

const ICON: Record<string, string> = { underground_hq: "🕳️", mountain_fortress: "🏔️", abandoned_mansion: "🏚️", secret_lab: "🧪", underwater_hideout: "🫧", original: "✨" };

export default async function Base({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { universeId } = await requireUniverse();
  const db = await createClient();
  const { data: b } = await db.from("secret_bases").select("*, organisations(id, name, emblem), neighbourhoods(id, name)").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!b) notFound();
  const org = b.organisations as unknown as { id: string; name: string; emblem: string };
  const hood = b.neighbourhoods as unknown as { id: string; name: string } | null;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<Link href={`/government/organisations/${org.id}`} className="hover:underline">← {org.emblem} {org.name}</Link>} title={`${ICON[b.kind] ?? "🏴"} ${b.name}`} subtitle={b.kind.replaceAll("_", " ")} />
      <GovTabs current="orgs" />
      <Section title="Dossier">
        <p className="text-sm">{b.description}</p>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div><dt className="text-muted">Location</dt><dd>{hood ? <Link className="link" href={`/city/${hood.id}`}>{hood.name}</Link> : "Outside the city"}</dd></div>
          <div><dt className="text-muted">Security</dt><dd>{b.security}/100</dd></div>
          <div><dt className="text-muted">Status</dt><dd>{b.discovered ? "Discovered by police" : "Still hidden"}</dd></div>
        </dl>
      </Section>
    </div>
  );
}
