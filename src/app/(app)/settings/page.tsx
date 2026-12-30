import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import { PageHeader, Section } from "@/components/ui";
import { acceptFriend, removeFriend, sendFriendRequest, setPaused, signOut, stepSimulation, updateDisplayName, updateSettings } from "@/lib/actions/account";
import { toggleAi } from "@/lib/actions/world";
import { requireUniverse } from "@/lib/auth";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Settings" };

const Toggle = ({ name, label, on, hint }: { name: string; label: string; on: boolean; hint?: string }) => (
  <label className="flex items-start gap-3 rounded-lg border border-line p-3">
    <input type="checkbox" name={name} defaultChecked={on} className="mt-1 h-4 w-4 accent-violet-500" />
    <span><span className="font-semibold">{label}</span>{hint ? <span className="block text-xs text-muted">{hint}</span> : null}</span>
  </label>
);

export default async function Settings() {
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: s }, { data: me }, { data: friendships }, { data: muted }, { data: uni }] = await Promise.all([
    db.from("ai_settings").select("*").eq("universe_id", universeId).single(),
    db.from("profiles").select("display_name").eq("id", userId).single(),
    db.from("friendships").select("id, requester_id, addressee_id, status").or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
    db.from("characters").select("id, name").eq("universe_id", universeId).eq("ai_enabled", false).neq("status", "deceased").order("name").limit(200),
    db.from("universes").select("tick_count, last_tick_at").eq("id", universeId).single(),
  ]);
  const otherIds = (friendships ?? []).map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id));
  const { data: fnames } = otherIds.length ? await db.rpc("friend_names", { p_ids: otherIds }) : { data: [] };
  const nameOf = new Map(((fnames ?? []) as { id: string; display_name: string }[]).map((f) => [f.id, f.display_name]));
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" subtitle="These controls apply to your own universe only." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="AI behaviour">
            <form action={updateSettings} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Toggle name="autonomous_enabled" label="Autonomous AI chatting" on={!!s?.autonomous_enabled} hint="AIs start, join and continue conversations on their own." />
                <Toggle name="paused" label="Pause the simulation" on={!!s?.paused} hint="Nothing happens until you resume." />
                <Toggle name="tts_enabled" label="Voice playback" on={!!s?.tts_enabled} hint={env.ttsKey() ? "Server voices (ElevenLabs) available." : "Uses your browser's built-in speech voices."} />
                <Toggle name="quiet_hours_enabled" label="Quiet hours" on={!!s?.quiet_hours_enabled} hint="No autonomous chatting during these hours." />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><label className="label" htmlFor="qs">Quiet from</label><select id="qs" name="quiet_hours_start" defaultValue={s?.quiet_hours_start} className="input">{hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select></div>
                <div><label className="label" htmlFor="qe">Quiet until</label><select id="qe" name="quiet_hours_end" defaultValue={s?.quiet_hours_end} className="input">{hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select></div>
                <div><label className="label" htmlFor="tz">Time zone</label><select id="tz" name="timezone" defaultValue={s?.timezone ?? "UTC"} className="input">{zones.map((z) => <option key={z}>{z}</option>)}</select></div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="label" htmlFor="cf">Conversation frequency (0–10)</label><input id="cf" name="conversation_frequency" type="range" min={0} max={10} defaultValue={s?.conversation_frequency ?? 5} className="w-full accent-violet-500" /></div>
                <div><label className="label" htmlFor="ml">Max conversation length (messages)</label><input id="ml" name="max_conversation_length" type="number" min={2} max={200} defaultValue={s?.max_conversation_length ?? 12} className="input" /></div>
                <div><label className="label" htmlFor="lim">Daily AI API call limit</label><input id="lim" name="daily_ai_call_limit" type="number" min={0} max={10000} defaultValue={s?.daily_ai_call_limit ?? 100} className="input" />
                  <p className="mt-1 text-xs text-muted">Used today: {s?.ai_calls_today ?? 0}. {env.anthropicConfigured() ? "Claude is configured on the server." : "No AI API key is configured, so dialogue uses built-in templates."}</p></div>
                <div><label className="label" htmlFor="share">Share of autonomous lines written by Claude (%)</label><input id="share" name="autonomous_ai_share" type="number" min={0} max={100} defaultValue={s?.autonomous_ai_share ?? 20} className="input" /></div>
              </div>
              <SubmitButton>Save settings</SubmitButton>
            </form>
          </Section>
          <Section title="AIs with chatting switched off">
            {muted?.length ? <ul className="flex flex-wrap gap-2">{muted.map((c) => <li key={c.id} className="chip gap-2"><Link href={`/ai/${c.id}`}>{c.name}</Link><form action={toggleAi.bind(null, c.id, true)}><button className="text-emerald-300 hover:underline">turn on</button></form></li>)}</ul>
              : <p className="text-sm text-muted">All AIs are active. Switch an individual AI off from its profile page.</p>}
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Simulation">
            <p className="text-sm text-muted">Tick {uni?.tick_count ?? 0}{s?.paused ? " · paused" : " · running while you have the site open (and via cron if configured)"}.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <form action={setPaused.bind(null, !s?.paused)}><SubmitButton className="btn-ghost">{s?.paused ? "▶ Resume" : "⏸ Pause"}</SubmitButton></form>
              <form action={stepSimulation}><SubmitButton className="btn-ghost" pendingText="Simulating…">⏭ Step once</SubmitButton></form>
            </div>
          </Section>
          <Section title="Profile">
            <form action={updateDisplayName} className="flex gap-2"><input name="displayName" defaultValue={me?.display_name} className="input" maxLength={40} required /><SubmitButton className="btn-ghost">Save</SubmitButton></form>
            <p className="mt-1 text-xs text-muted">Friends find you by this exact name.</p>
          </Section>
          <Section title="Friends">
            <form action={sendFriendRequest} className="mb-3 flex gap-2"><input name="name" className="input" placeholder="Display name" maxLength={40} required /><SubmitButton className="btn-ghost">Add</SubmitButton></form>
            <ul className="space-y-2 text-sm">
              {(friendships ?? []).map((f) => {
                const other = f.requester_id === userId ? f.addressee_id : f.requester_id;
                const incoming = f.status === "pending" && f.addressee_id === userId;
                return (
                  <li key={f.id} className="flex items-center justify-between gap-2">
                    <span>{nameOf.get(other) ?? "A user"} <span className="text-xs text-muted">{f.status === "accepted" ? "friend" : incoming ? "wants to be friends" : "request sent"}</span></span>
                    <span className="flex gap-1">
                      {incoming ? <form action={acceptFriend.bind(null, f.id)}><SubmitButton className="btn-ghost !px-2 !py-0.5 text-xs">Accept</SubmitButton></form> : null}
                      <form action={removeFriend.bind(null, f.id)}><SubmitButton className="btn-ghost !px-2 !py-0.5 text-xs">{f.status === "accepted" ? "Remove" : incoming ? "Decline" : "Cancel"}</SubmitButton></form>
                    </span>
                  </li>
                );
              })}
              {!friendships?.length ? <li className="text-muted">No friends yet. Friends can be invited into your chats.</li> : null}
            </ul>
          </Section>
          <form action={signOut}><SubmitButton className="btn-danger w-full">Sign out</SubmitButton></form>
        </div>
      </div>
    </div>
  );
}
