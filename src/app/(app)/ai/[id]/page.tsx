import Link from "next/link";
import { notFound } from "next/navigation";
import ActivityFeed, { type Activity } from "@/components/ActivityFeed";
import Avatar from "@/components/Avatar";
import SubmitButton from "@/components/SubmitButton";
import VoiceButton from "@/components/VoiceButton";
import { Badge, Empty, Section, legalLabel, timeAgo } from "@/components/ui";
import { chatWith } from "@/lib/actions/chat";
import { giftAvatarItem, reportCharacter, toggleAi } from "@/lib/actions/world";
import { requireUniverse } from "@/lib/auth";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { CharacterRow } from "@/lib/types";

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="flex justify-between text-xs text-muted"><span>{label}</span><span>{value}</span></div>
      <div className="h-1.5 rounded bg-line"><div className="h-1.5 rounded bg-gradient-to-r from-violet-500 to-cyan-400" style={{ width: `${value}%` }} /></div>
    </div>
  );
}

export default async function Profile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const { data } = await db.from("characters").select("*").eq("id", id).eq("universe_id", universeId).maybeSingle();
  if (!data) notFound();
  const c = data as CharacterRow;

  const [hood, house, job, rels, fam, birth, orgs, prisonRec, cases, worksAs, worksFor, guards, pets, decor, msgs, activity, myItems, settings] = await Promise.all([
    c.neighbourhood_id ? db.from("neighbourhoods").select("id, name").eq("id", c.neighbourhood_id).single() : Promise.resolve({ data: null }),
    c.house_id ? db.from("houses").select("id, name, size, owner_character_id").eq("id", c.house_id).single() : Promise.resolve({ data: null }),
    db.from("employment").select("started_at, jobs(title, kind)").eq("character_id", id).eq("status", "active").maybeSingle(),
    db.from("relationships").select("a_id, b_id, kind, strength").or(`a_id.eq.${id},b_id.eq.${id}`).order("strength", { ascending: false }).limit(40),
    db.from("family_members").select("family_id, role, families(name)").eq("character_id", id),
    db.from("births").select("tick, generation, parent1_id, parent2_id").eq("child_id", id).maybeSingle(),
    db.from("org_memberships").select("role, status, offer, joined_at, left_at, organisations(id, name, emblem)").eq("character_id", id).order("created_at", { ascending: false }),
    db.from("prison_records").select("id, prisoner_number, cell, status, release_tick, release_conditions, conduct").eq("character_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("court_cases").select("id, charge, status, is_historical, verdicts(outcome, overturned)").eq("accused_id", id).order("created_at", { ascending: false }),
    db.from("work_sentences").select("id, duties, status, completed_ticks, duration_ticks, beneficiary_id").eq("worker_id", id).order("created_at", { ascending: false }),
    db.from("work_sentences").select("id, duties, status, completed_ticks, duration_ticks, worker_id").eq("beneficiary_id", id).order("created_at", { ascending: false }),
    db.from("police_assignments").select("id, duty, guarded_character_id, work_sentence_id").eq("officer_id", id).eq("status", "active"),
    db.from("animals").select("id, name, species, emoji").eq("owner_character_id", id),
    db.from("owned_items").select("item_id, equipped").eq("owner_character_id", id),
    db.from("messages").select("id, content, created_at, conversation_id").eq("character_id", id).order("created_at", { ascending: false }).limit(8),
    db.from("activity_log").select("id, kind, summary, created_at, tick").eq("universe_id", universeId).contains("character_ids", [id]).order("id", { ascending: false }).limit(15),
    db.from("owned_items").select("item_id, decoration_catalog!inner(name, kind)").eq("owner_user_id", userId).eq("decoration_catalog.kind", "avatar_decor"),
    db.from("ai_settings").select("tts_enabled").eq("universe_id", universeId).single(),
  ]);

  // Family: parents, children and siblings.
  const familyIds = (fam.data ?? []).map((f) => f.family_id);
  const { data: famMembers } = familyIds.length ? await db.from("family_members").select("character_id, role, family_id").in("family_id", familyIds) : { data: [] };
  const relIds = (rels.data ?? []).map((r) => (r.a_id === id ? r.b_id : r.a_id));
  const otherIds = [...new Set([...relIds, ...(famMembers ?? []).map((m) => m.character_id), ...(worksAs.data ?? []).map((w) => w.beneficiary_id), ...(worksFor.data ?? []).map((w) => w.worker_id), ...(guards.data ?? []).map((g) => g.guarded_character_id).filter(Boolean)])].filter((x) => x !== id) as string[];
  const { data: others } = otherIds.length ? await db.from("characters").select("id, name, status").in("id", otherIds) : { data: [] };
  const nameOf = new Map((others ?? []).map((o) => [o.id, o.name]));
  const myRole = (fam.data ?? []).map((f) => f.role);
  const parents = (famMembers ?? []).filter((m) => m.role === "parent" && myRole.includes("child") && m.character_id !== id);
  const children = (famMembers ?? []).filter((m) => m.role === "child" && myRole.includes("parent") && m.character_id !== id);
  const siblings = (famMembers ?? []).filter((m) => m.role === "child" && myRole.includes("child") && m.character_id !== id);

  const equipped = (decor.data ?? []).filter((d) => d.equipped).map((d) => d.item_id);
  const archived = c.status === "deceased";
  const jobInfo = job.data?.jobs as unknown as { title: string; kind: string } | null;
  const p = c.personality;

  return (
    <div className="space-y-6">
      <div className="card flex flex-col gap-6 md:flex-row md:items-center">
        <div className={`shrink-0 rounded-3xl p-2 ${c.status === "imprisoned" ? "ring-2 ring-orange-500" : ""}`}>
          <Avatar appearance={c.appearance} outfit={c.outfit} badge={c.prisoner_badge} idSeed={c.id} size={180} lifeStage={c.life_stage} archived={archived} decorations={equipped} title={c.name} />
        </div>
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="h1">{c.name}</h1>
            {c.is_founder ? <span className="chip">✦ Founding AI</span> : null}
            <span className="chip">{c.pronouns}</span>
            <span className="chip">{c.life_stage} · gen {c.generation}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge kind={c.category_id}>{c.category_id}</Badge>
            {c.is_villainous ? <Badge kind="villainous">villainous (not the same as guilty)</Badge> : null}
            <Badge kind={c.legal_status}>{legalLabel(c.legal_status)}</Badge>
            <Badge kind={c.status}>{archived ? "archived / inactive" : c.status}</Badge>
            {!c.ai_enabled ? <span className="chip">AI turned off</span> : null}
          </div>
          <p className="text-muted">{c.description}</p>
          <p className="text-sm"><span className="text-muted">Right now:</span> {archived ? "No longer active in the city. Their profile and chat history are preserved." : `${c.activity} · feeling ${c.mood} (generated behaviour)`}</p>
          {!archived ? (
            <div className="flex flex-wrap gap-2 pt-2">
              <form action={chatWith.bind(null, c.id)}><SubmitButton>💬 Chat with {c.name}</SubmitButton></form>
              <form action={toggleAi.bind(null, c.id, !c.ai_enabled)}><SubmitButton className="btn-ghost">{c.ai_enabled ? "Turn AI off" : "Turn AI on"}</SubmitButton></form>
              {settings.data?.tts_enabled ? <span className="btn-ghost"><VoiceButton text={`Hello! I'm ${c.name}. ${c.speaking_style}`} voice={c.voice} characterId={c.id} serverTts={Boolean(env.ttsKey())} /> Hear voice</span> : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Personality & behaviour">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 text-sm">
                <p><span className="text-muted">Traits:</span> {p.traits.join(", ")}</p>
                <p><span className="text-muted">Behaviour:</span> {c.behaviour}</p>
                <p><span className="text-muted">Speaking style:</span> {c.speaking_style}</p>
                <p><span className="text-muted">Interests:</span> {c.interests.join(", ")}</p>
                <p><span className="text-muted">Hobbies:</span> {c.hobbies.join(", ")}</p>
                <p><span className="text-muted">Loves:</span> {c.preferences.favouriteFood}, {c.preferences.favouriteColour}, {c.preferences.musicTaste} · <span className="text-muted">Dislikes:</span> {c.preferences.dislikes}</p>
                <p><span className="text-muted">Favourite place:</span> {c.preferences.favouritePlace}</p>
              </div>
              <div className="space-y-2">
                <Bar label="Sociability" value={p.sociability} /><Bar label="Curiosity" value={p.curiosity} /><Bar label="Kindness" value={p.kindness} />
                <Bar label="Ambition" value={p.ambition} /><Bar label="Humour" value={p.humour} /><Bar label="Boldness" value={p.boldness} />
              </div>
            </div>
          </Section>

          <Section title="Relationships & family">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-1 text-sm font-bold">Family</h3>
                {fam.data?.length ? (
                  <ul className="space-y-1 text-sm">
                    {(fam.data ?? []).map((f) => <li key={f.family_id} className="text-muted">{(f.families as unknown as { name: string })?.name} ({f.role})</li>)}
                    {parents.map((m) => <li key={m.character_id}>Parent: <Link className="link" href={`/ai/${m.character_id}`}>{nameOf.get(m.character_id)}</Link></li>)}
                    {siblings.map((m) => <li key={m.character_id}>Sibling: <Link className="link" href={`/ai/${m.character_id}`}>{nameOf.get(m.character_id)}</Link></li>)}
                    {children.map((m) => <li key={m.character_id}>Child: <Link className="link" href={`/ai/${m.character_id}`}>{nameOf.get(m.character_id)}</Link></li>)}
                  </ul>
                ) : <p className="text-sm text-muted">No recorded family yet.</p>}
                {birth.data ? <p className="mt-2 text-xs text-muted">Born at tick {birth.data.tick} · generation {birth.data.generation}</p> : null}
              </div>
              <div>
                <h3 className="mb-1 text-sm font-bold">Relationships</h3>
                <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">
                  {(rels.data ?? []).map((r) => {
                    const other = r.a_id === id ? r.b_id : r.a_id;
                    return <li key={other} className="flex justify-between gap-2"><Link className="link truncate" href={`/ai/${other}`}>{nameOf.get(other) ?? "AI"}</Link><span className="text-muted">{r.kind.replace("_", " ")} · {r.strength}</span></li>;
                  })}
                  {!rels.data?.length ? <li className="text-muted">No relationships yet.</li> : null}
                </ul>
              </div>
            </div>
          </Section>

          <Section title="Legal record">
            <div className="space-y-3 text-sm">
              <p>{legalLabel(c.legal_status)}. {c.is_villainous && c.legal_status !== "convicted" ? `${c.name} is villainous, but has not been convicted — villainy alone does not make an AI legally guilty.` : null}</p>
              {prisonRec.data ? (
                <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-3">
                  <p className="font-bold">Prison profile · {prisonRec.data.prisoner_number} · cell {prisonRec.data.cell}</p>
                  <p className="text-muted">Status: {prisonRec.data.status} · conduct {prisonRec.data.conduct}/100{prisonRec.data.release_tick != null ? ` · release at tick ${prisonRec.data.release_tick}` : ""}</p>
                  <p className="text-muted">Release conditions: {prisonRec.data.release_conditions}</p>
                  <Link className="link" href="/government/prison">Prison administration →</Link>
                </div>
              ) : null}
              <ul className="space-y-1">
                {(cases.data ?? []).map((cs) => {
                  const v = (cs.verdicts as unknown as { outcome: string; overturned: boolean }[])?.[0];
                  return <li key={cs.id}><Link className="link" href={`/government/court/${cs.id}`}>{cs.charge}</Link> <span className="text-muted">· {cs.status}{v ? ` · ${v.overturned ? "overturned" : v.outcome.replace("_", " ")}` : ""}{cs.is_historical ? " · before founding" : ""}</span></li>;
                })}
              </ul>
              {(worksAs.data ?? []).map((w) => <p key={w.id}>⚒️ Work sentence: {w.duties.join(", ")} for <Link className="link" href={`/ai/${w.beneficiary_id}`}>{nameOf.get(w.beneficiary_id)}</Link> ({w.completed_ticks}/{w.duration_ticks}, {w.status}). Police guard {nameOf.get(w.beneficiary_id)}, not {c.name}.</p>)}
              {(worksFor.data ?? []).map((w) => <p key={w.id}>🛡️ Receives court-ordered {w.duties.join(", ")} from <Link className="link" href={`/ai/${w.worker_id}`}>{nameOf.get(w.worker_id)}</Link> ({w.status}). Police officers guard {c.name}.</p>)}
              {(guards.data ?? []).map((g) => <p key={g.id}>👮 On duty: {g.duty.replaceAll("_", " ")}{g.guarded_character_id ? <> — guarding <Link className="link" href={`/ai/${g.guarded_character_id}`}>{nameOf.get(g.guarded_character_id)}</Link></> : null}</p>)}
              {!archived ? (
                <form action={reportCharacter.bind(null, c.id)} className="flex gap-2 pt-2">
                  <input name="description" className="input" placeholder={`Report ${c.name} (starts an investigation, not a conviction)`} maxLength={400} />
                  <SubmitButton className="btn-ghost" confirm={`Report ${c.name} to the authorities?`}>Report</SubmitButton>
                </form>
              ) : null}
            </div>
          </Section>

          <Section title="Recent activity"><ActivityFeed items={(activity.data ?? []) as Activity[]} /></Section>
        </div>

        <div className="space-y-6">
          <Section title="Home & work">
            <ul className="space-y-1.5 text-sm">
              <li><span className="text-muted">Neighbourhood:</span> {hood.data ? <Link className="link" href={`/city/${hood.data.id}`}>{hood.data.name}</Link> : "—"}</li>
              <li><span className="text-muted">House:</span> {house.data ? <Link className="link" href={`/houses/${house.data.id}`}>{house.data.name}</Link> : "—"} {house.data ? <span className="text-muted">({house.data.size}, with backyard)</span> : null}</li>
              <li><span className="text-muted">Location:</span> {c.location_kind}</li>
              <li><span className="text-muted">Job:</span> {jobInfo ? jobInfo.title : "Unemployed"} {c.life_stage === "adult" && !archived ? <Link className="link" href="/government/jobs">(manage)</Link> : null}</li>
              <li><span className="text-muted">Coins:</span> 🪙 {c.coins} (fictional)</li>
              <li><span className="text-muted">Voice:</span> {c.voice.label} · {c.voice.lang} · pitch {c.voice.pitch} · rate {c.voice.rate}</li>
            </ul>
          </Section>
          <Section title="Organisations">
            {orgs.data?.length ? (
              <ul className="space-y-1 text-sm">
                {(orgs.data ?? []).map((m, i) => {
                  const o = m.organisations as unknown as { id: string; name: string; emblem: string };
                  return <li key={i}><Link className="link" href={`/government/organisations/${o.id}`}>{o.emblem} {o.name}</Link> <span className="text-muted">· {m.role} · {m.status}{m.offer ? ` · ${m.offer}` : ""}</span></li>;
                })}
              </ul>
            ) : <p className="text-sm text-muted">Not part of any organisation.</p>}
          </Section>
          <Section title="Pets">
            {pets.data?.length ? <ul className="space-y-1 text-sm">{(pets.data ?? []).map((a) => <li key={a.id}><Link className="link" href={`/animals/${a.id}`}>{a.emoji} {a.name ?? a.species}</Link> <span className="text-muted">({a.species})</span></li>)}</ul> : <p className="text-sm text-muted">No pets.</p>}
          </Section>
          <Section title="Wardrobe & decorations">
            <p className="text-sm text-muted">{equipped.length ? `Wearing: ${equipped.join(", ")}` : "No avatar decorations yet."}</p>
            {c.saved_outfit ? <p className="mt-1 text-xs text-muted">Their own outfit is stored while they wear the prison uniform; it is restored on release.</p> : null}
            {!archived && myItems.data?.length ? (
              <form action={giftAvatarItem.bind(null, c.id)} className="mt-3 flex gap-2">
                <select name="itemId" className="input">{(myItems.data ?? []).map((it, i) => <option key={i} value={it.item_id}>{(it.decoration_catalog as unknown as { name: string }).name}</option>)}</select>
                <SubmitButton className="btn-ghost">Gift</SubmitButton>
              </form>
            ) : null}
          </Section>
          <Section title="Chat history">
            {msgs.data?.length ? (
              <ul className="space-y-2 text-sm">{(msgs.data ?? []).map((m) => <li key={m.id}><Link href={`/chat/${m.conversation_id}`} className="block rounded-lg bg-ink/50 p-2 hover:bg-ink">“{m.content}” <span className="block text-xs text-muted">{timeAgo(m.created_at)}</span></Link></li>)}</ul>
            ) : <Empty>No messages yet.</Empty>}
          </Section>
        </div>
      </div>
    </div>
  );
}
