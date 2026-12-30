import { PageHeader } from "@/components/ui";
import SubmitButton from "@/components/SubmitButton";
import { createEvent } from "@/lib/actions/world";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Create event" };

export default async function NewEvent() {
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: hoods }, { data: chars }, { data: me }] = await Promise.all([
    db.from("neighbourhoods").select("id, name").eq("universe_id", universeId).order("created_at"),
    db.from("characters").select("id, name").eq("universe_id", universeId).eq("status", "active").eq("life_stage", "adult").eq("is_founder", true).order("name"),
    db.from("profiles").select("coins").eq("id", userId).single(),
  ]);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Create an event" subtitle={`You fund the fictional prize pool from your wallet (you have 🪙 ${me?.coins ?? 0}). AIs who fit the event join automatically when it starts.`} />
      <form action={createEvent} className="card grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" required minLength={3} maxLength={80} placeholder="Grand Trivia Night" /></div>
        <div><label className="label" htmlFor="kind">Type</label>
          <select id="kind" name="kind" className="input"><option value="trivia">Trivia competition</option><option value="building">Building competition</option><option value="party">Party</option><option value="drama">Acting & drama</option><option value="creative">Creative challenge</option><option value="social">Social event</option></select></div>
        <div><label className="label" htmlFor="neighbourhoodId">Where</label>
          <select id="neighbourhoodId" name="neighbourhoodId" className="input"><option value="">Citywide</option>{(hoods ?? []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="description">Description</label><textarea id="description" name="description" className="input" rows={3} required minLength={3} maxLength={500} /></div>
        <div><label className="label" htmlFor="prize">Prize pool (coins)</label><input id="prize" name="prize" type="number" min={0} max={5000} defaultValue={100} className="input" /></div>
        <div><label className="label" htmlFor="maxParticipants">Max participants</label><input id="maxParticipants" name="maxParticipants" type="number" min={2} max={100} defaultValue={12} className="input" /></div>
        <div><label className="label" htmlFor="startIn">Starts in (ticks)</label><input id="startIn" name="startIn" type="number" min={1} max={200} defaultValue={2} className="input" /></div>
        <div><label className="label" htmlFor="duration">Duration (ticks)</label><input id="duration" name="duration" type="number" min={2} max={200} defaultValue={8} className="input" /></div>
        <fieldset className="sm:col-span-2"><legend className="label">Invite founding AIs (optional)</legend>
          <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-4">{(chars ?? []).map((c) => <label key={c.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="characterIds" value={c.id} /> {c.name}</label>)}</div>
        </fieldset>
        <div className="sm:col-span-2"><SubmitButton pendingText="Creating…">Create event</SubmitButton></div>
      </form>
    </div>
  );
}
