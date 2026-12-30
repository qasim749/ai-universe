import Link from "next/link";
import { notFound } from "next/navigation";
import HouseEditor, { type CatalogItem, type Placed } from "@/components/HouseEditor";
import SubmitButton from "@/components/SubmitButton";
import { PageHeader, Section } from "@/components/ui";
import { moveItem, placeItem, recolourRoom, removeItem, setBackyardTheme } from "@/lib/actions/world";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Room } from "@/lib/types";
import { BACKYARD_THEMES } from "@/lib/world/generator";

export const metadata = { title: "House editor" };

export default async function EditHouse({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const { data: house } = await db.from("houses").select("id, name, rooms").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!house) notFound();
  const [{ data: backyard }, { data: items }, { data: catalog }, { data: owned }, { data: placedByMe }] = await Promise.all([
    db.from("backyards").select("theme, width, height").eq("house_id", id).maybeSingle(),
    db.from("placed_items").select("id, item_id, area, room_index, x, y, rotation").eq("house_id", id),
    db.from("decoration_catalog").select("id, name, icon, kind, price, width, height").neq("kind", "avatar_decor").order("price"),
    db.from("owned_items").select("item_id").eq("universe_id", universeId).eq("owner_user_id", userId),
    db.from("placed_items").select("item_id").eq("universe_id", universeId).eq("tint", "landlord"),
  ]);
  const available: Record<string, number> = {};
  for (const o of owned ?? []) available[o.item_id] = (available[o.item_id] ?? 0) + 1;
  for (const p of placedByMe ?? []) available[p.item_id] = (available[p.item_id] ?? 0) - 1;
  const rooms = house.rooms as Room[];
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<Link href={`/houses/${id}`} className="hover:underline">← {house.name}</Link>} title="House editor"
        subtitle="Decorate rooms and the backyard. Free basics are unlimited; premium pieces come from the shop." actions={<Link className="btn-ghost" href="/events/shop">🛍️ Shop</Link>} />
      <HouseEditor houseId={id} rooms={rooms} backyard={backyard ?? { theme: "Garden", width: 12, height: 8 }} items={(items ?? []) as Placed[]} catalog={(catalog ?? []) as CatalogItem[]}
        available={available} actions={{ place: placeItem, move: moveItem, remove: removeItem }} />
      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Rooms">
          <ul className="space-y-3">
            {rooms.map((r, i) => (
              <li key={i}>
                <form action={recolourRoom.bind(null, id, i)} className="flex flex-wrap items-end gap-2">
                  <div><label className="label" htmlFor={`n${i}`}>Name</label><input id={`n${i}`} name="name" defaultValue={r.name} className="input w-40" maxLength={30} /></div>
                  <div><label className="label" htmlFor={`w${i}`}>Walls</label><input id={`w${i}`} type="color" name="wall" defaultValue={r.wall} className="h-9 w-14 rounded" /></div>
                  <div><label className="label" htmlFor={`f${i}`}>Floor</label><input id={`f${i}`} type="color" name="floor" defaultValue={r.floor} className="h-9 w-14 rounded" /></div>
                  <SubmitButton className="btn-ghost">Save</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Backyard">
          <form action={setBackyardTheme.bind(null, id)} className="flex gap-2">
            <select name="theme" defaultValue={backyard?.theme} className="input">{[...new Set([backyard?.theme ?? "", ...BACKYARD_THEMES, "Grand garden"])].filter(Boolean).map((t) => <option key={t}>{t}</option>)}</select>
            <SubmitButton className="btn-ghost">Set theme</SubmitButton>
          </form>
        </Section>
      </div>
    </div>
  );
}
