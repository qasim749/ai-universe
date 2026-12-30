import { useState } from "react";
import Link from "next/link";
import { go } from "../go";
import VoiceButton from "@/components/VoiceButton";
import { Badge, Empty, PageHeader, Section, Stat, legalLabel } from "@/components/ui";
import { chatWith, giveDecor, report, takeDecor, toggleAi } from "../engine/actions";
import { ITEM } from "../engine/catalog";
import { alive, jobTitle, nameOf } from "../engine/core";
import { CHARGES } from "../engine/justice";
import { useWorld } from "../engine/store";
import { Bar, CITY, Card, Face, Missing, Person, Tabs, ago, cap, useNotice, words } from "../common";

export function Directory() {
  const w = useWorld();
  const [q, setQ] = useState(""); const [hood, setHood] = useState(""); const [group, setGroup] = useState("founders"); const [n, setN] = useState(48);
  const G: Record<string, (c: (typeof w.chars)[string]) => boolean> = {
    everyone: () => true, founders: (c) => c.is_founder, villainous: (c) => c.is_villainous, guilty: (c) => c.legal_status === "convicted", imprisoned: (c) => c.status === "imprisoned" || c.status === "escaped",
    children: (c) => c.life_stage !== "adult", "born here": (c) => c.parents.length > 0 && c.born > 0, archived: (c) => c.status === "deceased",
  };
  const list = Object.values(w.chars).filter((c) => G[group](c) && (group === "archived" || c.status !== "deceased" || group === "founders") && (!hood || c.hood === hood) && (!q || `${c.name} ${c.category_id} ${jobTitle(c.job)} ${c.interests.join(" ")}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Number(b.is_founder) - Number(a.is_founder) || a.name.localeCompare(b.name));
  return (
    <div>
      <PageHeader title="AI Directory" subtitle="Everyone in the city. Villainous and guilty are different things: only a court can find an AI guilty." />
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <input className="input" aria-label="Search" placeholder="Search by name, job or interest" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" aria-label="Group" value={group} onChange={(e) => { setGroup(e.target.value); setN(48); }}>{Object.keys(G).map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select>
        <select className="input" aria-label="Neighbourhood" value={hood} onChange={(e) => setHood(e.target.value)}><option value="">All neighbourhoods</option>{Object.values(w.hoods).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
      </div>
      <p className="mb-2 text-sm text-muted">{list.length} {list.length === 1 ? "AI" : "AIs"}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.slice(0, n).map((c) => <Card key={c.id} c={c} />)}</div>
      {!list.length ? <Empty>Nobody matches.</Empty> : null}
      {list.length > n ? <button className="btn-ghost mt-4 w-full" onClick={() => setN(n + 48)}>Show more</button> : null}
    </div>
  );
}

export function Profile({ id }: { id: string }) {
  const w = useWorld();
  const [notice, note] = useNotice();
  const [charge, setCharge] = useState<string>(CHARGES[0]);
  const c = w.chars[id];
  if (!c) return <Missing what="AI" />;
  const p = c.personality; const h = w.houses[c.house];
  const rels = Object.entries(c.rels).sort((a, b) => b[1].strength - a[1].strength);
  const fam = rels.filter(([, r]) => ["partner", "parent", "child", "sibling"].includes(r.kind));
  const social = rels.filter(([, r]) => !["partner", "parent", "child", "sibling"].includes(r.kind));
  const org = w.orgs.find((o) => o.members.some((m) => m.who === id && m.status === "active"));
  const cases = w.cases.filter((x) => x.accused === id); const s = w.sentences.find((x) => x.who === id && x.status === "active");
  const pets = Object.values(w.animals).filter((a) => a.owner === id);
  const chats = w.convs.filter((v) => v.members.includes(id)).sort((a, b) => b.updated - a.updated).slice(0, 8);
  const gifts = Object.keys(w.me.items).filter((k) => w.me.items[k] > 0 && ITEM.get(k)?.kind === "avatar_decor");
  const gone = c.status === "deceased";
  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center gap-6">
        <Face c={c} size={150} />
        <div className="min-w-60 flex-1">
          <div className="flex flex-wrap items-center gap-2"><h1 className="h1">{c.name}</h1>{c.is_founder ? <span className="chip">✦ Founding AI</span> : null}{c.is_villainous ? <Badge kind="villainous">Villainous</Badge> : <Badge kind={c.category_id}>{cap(c.category_id)}</Badge>}<Badge kind={c.legal_status}>{legalLabel(c.legal_status)}</Badge>{c.status !== "active" ? <Badge kind={c.status}>{gone ? "Archived" : cap(c.status)}</Badge> : null}</div>
          <p className="mt-1 text-sm text-muted">{c.pronouns} · {cap(c.life_stage)} · Generation {c.generation} · Feeling {c.mood}</p>
          <p className="mt-2">{c.description}</p><p className="mt-1 text-muted">{c.behaviour}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {!gone ? <button className="btn-primary" onClick={() => go(`/chat/${chatWith([id])}`)}>💬 Chat</button> : null}
            <Link href={`/houses/${c.house}`} className="btn-ghost">🏡 Visit house and backyard</Link>
            {!gone ? <button role="switch" aria-checked={c.enabled} className="btn-ghost" onClick={() => toggleAi(id)}>{c.enabled ? "Talking: on" : "Talking: off"}</button> : null}
          </div>
        </div>
      </div>
      {notice}
      {s ? <div className="card border-orange-500/40"><b>Current sentence: {words(s.kind)}.</b> {s.kind === "work" ? <>{c.name} does {s.duties!.join(" and ")} for <Person id={s.beneficiary!} />: {s.done} of {s.duration} shifts done.{s.guard ? <> Officer <Person id={s.guard} /> guards <Person id={s.beneficiary!} />, who receives the work.</> : null}</> : s.kind === "prison" ? <>Cell {s.cell}, due out at tick {s.release}. <Link href="/government/prison" className="link">Prison</Link></> : null}</div> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="Personality"><p className="mb-3 text-sm">{p.traits.map(cap).join(", ")}</p><div className="space-y-2">{(["sociability", "curiosity", "kindness", "ambition", "humour", "boldness"] as const).map((k) => <Bar key={k} label={cap(k)} value={p[k]} />)}</div></Section>
        <Section title="About">
          <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm [&_dt]:text-muted">
            <dt>Home</dt><dd><Link className="link" href={`/city/${c.hood}`}>{w.hoods[c.hood].name}</Link></dd>
            <dt>Right now</dt><dd>{gone ? "Archived" : `${cap(c.activity)}${c.at !== c.hood ? `, in ${w.hoods[c.at].name}` : ""}`}</dd>
            <dt>House</dt><dd><Link className="link" href={`/houses/${c.house}`}>{h.name}</Link></dd><dt>Backyard</dt><dd>{h.yard.theme}</dd>
            <dt>Job</dt><dd>{jobTitle(c.job)}</dd><dt>Coins</dt><dd>🪙 {c.coins}</dd>
            {org ? <><dt>Organisation</dt><dd><Link className="link" href={`/government/organisations/${org.id}`}>{org.name}</Link></dd></> : null}
            <dt>Interests</dt><dd>{c.interests.join(", ")}</dd><dt>Hobbies</dt><dd>{c.hobbies.join(", ")}</dd>
            <dt>Loves</dt><dd>{c.preferences.favouriteFood}, {c.preferences.musicTaste}, {c.preferences.favouriteColour}</dd><dt>Dislikes</dt><dd>{c.preferences.dislikes}</dd>
            <dt>Speaks</dt><dd>{c.speaking_style}</dd>
            <dt>Voice</dt><dd>{c.voice.label} ({c.voice.lang}) <VoiceButton text={`Hello, I'm ${c.name}. ${c.speaking_style.includes("theatrical") ? "Behold!" : "Lovely to meet you."}`} voice={c.voice} characterId={c.id} /></dd>
            {pets.length ? <><dt>Pets</dt><dd>{pets.map((a) => <Link key={a.id} className="link mr-2" href={`/animals/${a.id}`}>{a.emoji} {a.name}</Link>)}</dd></> : null}
          </dl>
        </Section>
        <Section title="Family">{fam.length ? <ul className="space-y-1.5 text-sm">{fam.map(([o, r]) => <li key={o} className="flex justify-between"><Person id={o} /><span className="text-muted">{cap(r.kind)}</span></li>)}</ul> : <p className="text-sm text-muted">No family in the city yet.</p>}
          <h3 className="mb-2 mt-5 font-bold">Friends and rivals</h3><ul className="space-y-1.5 text-sm">{social.slice(0, 10).map(([o, r]) => <li key={o} className="flex justify-between"><Person id={o} /><span className={r.strength < 0 ? "text-rose-300" : "text-muted"}>{words(r.kind)} · {r.strength}</span></li>)}</ul></Section>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="History"><ul className="space-y-2 text-sm">{c.history.slice(-10).reverse().map((x, i) => <li key={i}>{x.text} <span className="text-xs text-muted">{ago(w, x.tick)}</span></li>)}{!c.history.length ? <li className="text-muted">Their story is just starting.</li> : null}</ul></Section>
        <Section title="Conversations"><ul className="space-y-1.5 text-sm">{chats.map((v) => <li key={v.id}><Link className="link" href={`/chat/${v.id}`}>{v.title}</Link></li>)}{!chats.length ? <li className="text-muted">None yet.</li> : null}</ul></Section>
        <Section title="Landlord's desk">
          <h3 className="label">Decorations</h3>
          <div className="mb-3 flex flex-wrap gap-1">{c.decor.map((d) => <button key={d} className="chip" onClick={() => takeDecor(d, id)} aria-label={`Take back ${ITEM.get(d)?.name}`}>{ITEM.get(d)?.icon} ✕</button>)}{gifts.map((d) => <button key={d} className="chip border-violet-400 text-white" onClick={() => note(giveDecor(d, id))}>Give {ITEM.get(d)?.icon}</button>)}{!gifts.length ? <Link href="/events/shop" className="link text-sm">Buy a gift in the shop</Link> : null}</div>
          <h3 className="label">Court record</h3>
          <ul className="mb-3 text-sm">{cases.map((x) => <li key={x.id}><Link className="link" href={`/government/court/${x.id}`}>{cap(x.charge)}</Link> <span className="text-muted">· {x.overturned ? "Overturned" : words(x.verdict ?? x.stage)}</span></li>)}{!cases.length ? <li className="text-muted">No cases.</li> : null}</ul>
          {!gone && c.life_stage === "adult" ? <><label className="label">Report to the authorities<select className="input mt-1 normal-case" value={charge} onChange={(e) => setCharge(e.target.value)}>{CHARGES.map((x) => <option key={x}>{x}</option>)}</select></label><button className="btn-ghost mt-2" onClick={() => { const r = report(id, charge); if (r.id) go(`/government/court/${r.id}`); else note(r.error); }}>Report</button></> : null}
        </Section>
      </div>
    </div>
  );
}

export function Population() {
  const w = useWorld();
  const people = alive(w); const gens = new Map<number, number>(); for (const c of people) gens.set(c.generation, (gens.get(c.generation) ?? 0) + 1);
  return (
    <div><Tabs tabs={CITY} /><PageHeader title="Population and families" subtitle="Each neighbourhood can hold 10,000 AIs. When one is full, newcomers go elsewhere or a new neighbourhood is founded." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4"><Stat label="Residents" value={people.length} /><Stat label="Babies and children" value={people.filter((c) => c.life_stage !== "adult").length} /><Stat label="Born here" value={w.births.length} /><Stat label="Generations" value={gens.size} hint={[...gens].sort((a, b) => a[0] - b[0]).map(([g, n]) => `Gen ${g}: ${n}`).join(" · ")} /></div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Birth records">{w.births.length ? <ul className="divide-y divide-line text-sm">{w.births.slice(-40).reverse().map((b) => <li key={b.child} className="flex items-center gap-3 py-2"><Face c={w.chars[b.child]} size={36} /><span className="flex-1"><Person id={b.child} />, child of <Person id={b.parents[0]} /> and <Person id={b.parents[1]} /></span><span className="text-xs text-muted">{w.hoods[b.hood].name}, tick {b.tick}</span></li>)}</ul> : <Empty>No births yet. Give it a few minutes.</Empty>}</Section>
        <Section title="Largest families"><ul className="divide-y divide-line text-sm">{people.map((c) => ({ c, kids: Object.keys(c.rels).filter((k) => c.rels[k].kind === "child") })).filter((x) => x.kids.length).sort((a, b) => b.kids.length - a.kids.length).slice(0, 16).map(({ c, kids }) => <li key={c.id} className="py-2"><Person id={c.id} />: {kids.map((k) => nameOf(w, k)).join(", ")}</li>)}</ul></Section>
      </div></div>
  );
}
