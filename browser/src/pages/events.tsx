import { useState } from "react";
import Link from "next/link";
import { go } from "../go";
import { Badge, Empty, PageHeader, Section } from "@/components/ui";
import { buy, createEvent, enterEvent } from "../engine/actions";
import { CATALOG, EVENT_KINDS, TRIVIA, type EventKind, type ItemKind } from "../engine/catalog";
import { useWorld } from "../engine/store";
import type { CityEvent } from "../engine/types";
import { EVENTS, Missing, Person, Tabs, ago, useNotice, words } from "../common";

const kindOf = (k: EventKind) => EVENT_KINDS.find((x) => x.kind === k)!;
export function Events() {
  const w = useWorld();
  const row = (e: CityEvent) => <Link key={e.id} href={`/events/${e.id}`} className="card-tight flex items-center gap-3 hover:border-violet-400"><span className="text-3xl">{kindOf(e.kind).icon}</span><span className="min-w-0 flex-1"><b className="block truncate">{e.title}</b><span className="text-xs text-muted">{w.hoods[e.hood].name} · {e.entries.length} entered · 🪙 {e.prize}</span></span><Badge kind={e.status === "running" ? "active" : ""}>{e.status === "running" ? `ends in ${Math.max(0, e.end - w.tick)}` : e.status === "scheduled" ? `starts in ${Math.max(0, e.start - w.tick)}` : "finished"}</Badge></Link>;
  const live = w.events.filter((e) => e.status !== "finished"); const past = w.events.filter((e) => e.status === "finished").slice(-20).reverse();
  return <div><Tabs tabs={EVENTS} /><PageHeader title="Events" subtitle="Compete for fictional coins, or host something yourself." actions={<Link href="/events/new" className="btn-primary">+ Create event</Link>} />
    <div className="grid gap-6 lg:grid-cols-2"><Section title="On now and coming up"><div className="space-y-2">{live.map(row)}{!live.length ? <Empty>Nothing planned. Create the next event.</Empty> : null}</div></Section><Section title="Finished"><div className="space-y-2">{past.map(row)}{!past.length ? <Empty>No finished events yet.</Empty> : null}</div></Section></div></div>;
}
export function NewEvent({ hood }: { hood?: string }) {
  const w = useWorld();
  const [notice, note] = useNotice();
  const [kind, setKind] = useState<EventKind>("trivia"); const [title, setTitle] = useState(""); const [description, setD] = useState(""); const [prize, setPrize] = useState(50); const [where, setWhere] = useState(hood && w.hoods[hood] ? hood : Object.keys(w.hoods)[0]);
  return <div className="mx-auto max-w-2xl"><PageHeader title="Create an event" /><form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); const r = createEvent({ kind, title, description, prize, hood: where }); if (r.id) go(`/events/${r.id}`); else note(r.error); }}>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{EVENT_KINDS.map((k) => <button type="button" key={k.kind} aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)} className={`card-tight text-sm ${kind === k.kind ? "border-violet-400 bg-violet-500/20" : ""}`}><div className="text-2xl">{k.icon}</div>{k.label}</button>)}</div>
    <label className="label">Name<input className="input mt-1 normal-case" required maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
    <label className="label">Description<textarea className="input mt-1 normal-case" rows={3} maxLength={400} value={description} onChange={(e) => setD(e.target.value)} /></label>
    <div className="grid gap-3 sm:grid-cols-2"><label className="label">Where<select className="input mt-1 normal-case" value={where} onChange={(e) => setWhere(e.target.value)}>{Object.values(w.hoods).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label><label className="label">Prize (you have 🪙 {w.me.coins})<input className="input mt-1" type="number" min={0} max={w.me.coins} value={prize} onChange={(e) => setPrize(+e.target.value)} /></label></div>
    {notice}<button className="btn-primary">Create event</button></form></div>;
}
export function EventPage({ id }: { id: string }) {
  const w = useWorld();
  const e = w.events.find((x) => x.id === id);
  const [text, setText] = useState(""); const [picks, setPicks] = useState<number[]>([]);
  if (!e) return <Missing what="event" />;
  const mine = e.entries.find((x) => x.who === "me"); const k = kindOf(e.kind);
  return <div className="space-y-5"><Tabs tabs={EVENTS} /><PageHeader eyebrow={`${k.icon} ${k.label} · ${w.hoods[e.hood].name}`} title={e.title} subtitle={e.description} actions={<span className="chip text-base">Prize pot 🪙 {e.prize}</span>} />
    <p className="text-sm text-muted">Hosted by <Person id={e.by} />. {e.status === "scheduled" ? `Starts in ${Math.max(0, e.start - w.tick)} ticks.` : e.status === "running" ? `Ends in ${Math.max(0, e.end - w.tick)} ticks.` : "Finished."}</p>
    {e.winners.length ? <Section title="Winners"><ol className="space-y-1">{e.winners.map((x, i) => <li key={x.who}>{["🥇", "🥈", "🥉"][i]} <Person id={x.who} />, 🪙 {x.amount}</li>)}</ol></Section> : null}
    {e.status === "running" && !mine ? <Section title="Take part"><form onSubmit={(ev) => { ev.preventDefault(); enterEvent(id, text, e.trivia ? picks : undefined); }}><p className="mb-3 text-sm text-muted">{k.prompt}</p>
      {e.trivia ? e.trivia.map((q, i) => <fieldset key={q} className="mb-4"><legend className="mb-1 font-semibold">{i + 1}. {TRIVIA[q].q}</legend><div className="flex flex-wrap gap-2">{TRIVIA[q].options.map((o, n) => <label key={o} className={`btn-ghost cursor-pointer ${picks[i] === n ? "border-violet-400 bg-violet-500/25" : ""}`}><input type="radio" className="sr-only" name={`q${i}`} required checked={picks[i] === n} onChange={() => setPicks(Object.assign([...picks], { [i]: n }))} />{o}</label>)}</div></fieldset>)
        : <textarea className="input mb-3" aria-label="Your entry" required rows={3} maxLength={500} value={text} onChange={(ev) => setText(ev.target.value)} />}<button className="btn-primary">Enter</button></form></Section> : null}
    {e.status === "scheduled" ? <div className="card text-sm">Entries open when the event starts.</div> : null}
    <Section title={`${e.entries.length} entered`}><ul className="divide-y divide-line text-sm">{[...e.entries].sort((a, b) => b.score - a.score).map((x) => <li key={x.who} className="flex justify-between gap-3 py-2"><span><Person id={x.who} />: {x.text}</span><b>{x.score}</b></li>)}</ul>{!e.entries.length ? <p className="text-sm text-muted">Nobody yet.</p> : null}</Section></div>;
}
const SHOP: [ItemKind, string][] = [["avatar_decor", "Avatar decorations"], ["furniture", "Furniture"], ["house_decor", "House decorations"], ["backyard_decor", "Backyard decorations"]];
export function Shop() {
  const w = useWorld(); const [notice, note] = useNotice();
  return <div><Tabs tabs={EVENTS} /><PageHeader title="Shop" subtitle="Give avatar decorations to an AI from their profile. Place everything else in the house editor." actions={<span className="chip text-base">🪙 {w.me.coins}</span>} />{notice}
    <div className="space-y-6">{SHOP.map(([k, label]) => <Section key={k} title={label}><div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">{CATALOG.filter((i) => i.kind === k && i.price > 0).map((i) => <div key={i.id} className="card-tight text-center text-sm"><div className="text-3xl">{i.icon}</div><b>{i.name}</b><div className="text-xs text-muted">You own {w.me.items[i.id] ?? 0}</div><button className="btn-ghost mt-2 w-full px-2 py-1" disabled={w.me.coins < i.price} onClick={() => { const e = buy(i.id); note(e ?? `You bought: ${i.name}.`, !e); }}>🪙 {i.price}</button></div>)}</div></Section>)}</div></div>;
}
export function Transactions() {
  const w = useWorld(); const [all, setAll] = useState(false);
  const list = w.tx.filter((t) => all || t.who === "me").slice(-120).reverse();
  return <div><Tabs tabs={EVENTS} /><PageHeader title="Coin history" subtitle="Coins are fictional and can't be exchanged for real money. You earn landlord's income every 10 ticks." actions={<button className="btn-ghost" onClick={() => setAll(!all)}>{all ? "Show only yours" : "Show the whole city"}</button>} />
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-xs text-muted"><tr><th className="pb-2">Who</th><th>What</th><th>When</th><th className="text-right">Coins</th></tr></thead><tbody>{list.map((t) => <tr key={t.id} className="border-t border-line"><td className="py-2 pr-3"><Person id={t.who} /></td><td className="pr-3">{t.reason} <span className="text-xs text-muted">{words(t.kind)}</span></td><td className="whitespace-nowrap pr-3 text-muted">{ago(w, t.tick)}</td><td className={`text-right font-bold ${t.amount < 0 ? "text-rose-300" : "text-emerald-300"}`}>{t.amount > 0 ? "+" : ""}{t.amount}</td></tr>)}</tbody></table></div></div>;
}
