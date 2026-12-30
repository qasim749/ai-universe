import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import { PageHeader, Section } from "@/components/ui";
import { buyItem } from "@/lib/actions/world";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Shop" };
const KINDS: Record<string, string> = { furniture: "Furniture", house_decor: "House decorations", backyard_decor: "Backyard decorations", avatar_decor: "Avatar decorations" };

export default async function Shop() {
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: items }, { data: owned }, { data: me }] = await Promise.all([
    db.from("decoration_catalog").select("*").order("price"),
    db.from("owned_items").select("item_id").eq("universe_id", universeId).eq("owner_user_id", userId),
    db.from("profiles").select("coins").eq("id", userId).single(),
  ]);
  const count = new Map<string, number>();
  for (const o of owned ?? []) count.set(o.item_id, (count.get(o.item_id) ?? 0) + 1);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<Link href="/events" className="hover:underline">← Events</Link>} title="Decoration shop" subtitle={`Spend fictional coins on customisations. You have 🪙 ${me?.coins ?? 0}. Free items can be placed without buying. Coins cannot be bought with or exchanged for real money.`} />
      {Object.entries(KINDS).map(([kind, label]) => (
        <Section key={kind} title={label}>
          <ul className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {(items ?? []).filter((i) => i.kind === kind).map((i) => (
              <li key={i.id} className="card-tight flex flex-col items-center gap-1 text-center">
                <span className="text-3xl">{i.icon}</span>
                <span className="text-sm font-bold">{i.name}</span>
                <span className="text-xs text-muted">{i.price === 0 ? "Free" : `🪙 ${i.price}`}{count.get(i.id) ? ` · owned ×${count.get(i.id)}` : ""}</span>
                {i.price > 0 ? <form action={buyItem.bind(null, i.id)}><SubmitButton className="btn-ghost px-3 py-1 text-xs" pendingText="…">Buy</SubmitButton></form> : null}
              </li>
            ))}
          </ul>
        </Section>
      ))}
      <p className="text-sm text-muted">Avatar decorations you buy can be gifted to an AI from their profile page. House and backyard items can be placed in any home with the house editor.</p>
    </div>
  );
}
