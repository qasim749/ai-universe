import { useState } from "react";
import Link from "next/link";
import { PageHeader, Section, Stat } from "@/components/ui";
import { patchSettings } from "../engine/actions";
import { MAX_POPULATION, alive, population } from "../engine/core";
import { step, useWorld } from "../engine/store";
import { openTakeovers } from "../engine/social";
import type { LogEntry } from "../engine/types";
import { Card, ago, words } from "../common";

const ICON: Record<string, string> = { universe: "🌌", birth: "👶", growth: "🌱", relationship: "💞", move: "📦", animal: "🐾", job: "💼", shop: "🛍️", government: "🏛️", event: "🎉", construction: "🏗️", neighbourhood: "🌍", organisation: "🃏", rebellion: "🕊️", takeover: "⚠️", report: "📣", investigation: "🔎", court: "⚖️", prison: "🔒", chat: "💬", story: "📖" };
export function Feed({ items }: { items: LogEntry[] }) {
  const w = useWorld();
  return (
    <ul className="divide-y divide-line">
      {items.map((l) => (
        <li key={l.id} className="pop flex gap-3 py-2 text-sm">
          <span aria-hidden>{ICON[l.kind] ?? "✨"}</span>
          <span className="flex-1">{l.who[0] && w.chars[l.who[0]] ? <Link href={`/ai/${l.who[0]}`} className="hover:underline">{l.text}</Link> : l.text}</span>
          <span className="shrink-0 text-xs text-muted">{ago(w, l.tick)}</span>
        </li>
      ))}
    </ul>
  );
}
const FILTERS = { Everything: null, "City life": ["birth", "growth", "relationship", "move", "animal", "job", "shop", "chat", "story"], "Building & events": ["event", "construction", "neighbourhood", "government"], "Crime & court": ["organisation", "rebellion", "takeover", "report", "investigation", "court", "prison"] } as const;

export function Home() {
  const w = useWorld();
  const [f, setF] = useState<keyof typeof FILTERS>("Everything");
  const [pick] = useState(() => Object.values(w.chars).filter((c) => c.is_founder && c.status !== "deceased").sort(() => Math.random() - 0.5).slice(0, 5).map((c) => c.id));
  const kinds = FILTERS[f] as readonly string[] | null;
  const feed = w.log.filter((l) => !kinds || kinds.includes(l.kind)).slice(-30).reverse();
  const live = w.events.filter((e) => e.status !== "finished");
  const cases = w.cases.filter((c) => c.stage !== "decided" && c.stage !== "dismissed");
  const unread = w.convs.filter((v) => v.mine && v.unread && !v.archived);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Your living AI civilisation" title={`Welcome, ${w.me.name}`} subtitle="You are the landlord of AI City. Everyone here talks, works, falls out, falls in love and schemes on their own."
        actions={<>
          <button className="btn-ghost" onClick={step}>⏭ Advance one tick</button>
          <button className="btn-ghost" onClick={() => patchSettings({ paused: !w.settings.paused })}>{w.settings.paused ? "▶ Resume" : "⏸ Pause"}</button>
          <Link href="/chat/new" className="btn-primary">💬 Start a chat</Link>
        </>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Residents" value={alive(w).length.toLocaleString()} />
        <Stat label="Neighbourhoods" value={Object.keys(w.hoods).length} />
        <Stat label="Births" value={w.births.length} />
        <Stat label="City treasury" value={`🪙 ${w.treasury.toLocaleString()}`} />
        <Stat label="City age" value={`${w.tick} ticks`} hint="one tick is 12 seconds" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section title="City news">
            <div className="mb-2 flex flex-wrap gap-1">{(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((k) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)} className={`chip ${f === k ? "border-violet-400 text-white" : ""}`}>{k}</button>)}</div>
            {feed.length ? <Feed items={feed} /> : <p className="text-sm text-muted">Nothing here yet.</p>}
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Happening now">
            <ul className="space-y-2 text-sm">
              {unread.map((v) => <li key={v.id}><Link className="link" href={`/chat/${v.id}`}>💬 {v.title}</Link> <span className="text-muted">· {v.unread} new</span></li>)}
              {openTakeovers(w).map((t) => <li key={t.id}><Link className="link" href="/government/takeovers">⚠️ {w.hoods[t.hood].name} takeover</Link> <span className="text-muted">· {words(t.status)}</span></li>)}
              {live.map((e) => <li key={e.id}><Link className="link" href={`/events/${e.id}`}>🎉 {e.title}</Link> <span className="text-muted">· {e.status === "running" ? "on now" : "soon"} · 🪙 {e.prize}</span></li>)}
              {cases.slice(-4).map((c) => <li key={c.id}><Link className="link" href={`/government/court/${c.id}`}>⚖️ {w.chars[c.accused].name}</Link> <span className="text-muted">· {words(c.stage)}</span></li>)}
              {!unread.length && !live.length && !cases.length ? <li className="text-muted">All quiet. <Link className="link" href="/events/new">Create an event?</Link></li> : null}
            </ul>
          </Section>
          <Section title="Founding AIs" action={<Link className="link text-sm" href="/directory">See everyone</Link>}><div className="space-y-2">{pick.map((id) => <Card key={id} c={w.chars[id]} />)}</div></Section>
          <Section title="Neighbourhoods">
            <ul className="space-y-2 text-sm">{Object.values(w.hoods).map((h) => <li key={h.id}><Link href={`/city/${h.id}`} className="flex justify-between hover:underline"><span>{h.name}{h.status !== "normal" ? <span className="text-orange-300"> ({h.status})</span> : null}</span><span className="text-muted">{population(w, h.id)} / {MAX_POPULATION.toLocaleString()}</span></Link></li>)}</ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
