import { useState, type ReactNode } from "react";
import Avatar from "@/components/Avatar";
import { Badge, TabLinks } from "@/components/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Char } from "./engine/types";
import { useWorld } from "./engine/store";

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const words = (s: string) => cap(s.replaceAll("_", " "));

export function Face({ c, size = 56 }: { c: Char; size?: number }) {
  return <Avatar appearance={c.appearance} outfit={c.outfit} badge={c.prisoner_badge} idSeed={c.id} size={size} lifeStage={c.life_stage} archived={c.status === "deceased"} decorations={c.decor} title={c.name} />;
}
export function Person({ id }: { id: string }) {
  const w = useWorld();
  if (id === "me") return <b>{w.me.name} (you)</b>;
  const c = w.chars[id];
  return c ? <Link href={`/ai/${id}`} className="link">{c.name}</Link> : <>Someone</>;
}
export function Card({ c, note }: { c: Char; note?: ReactNode }) {
  const w = useWorld();
  return (
    <Link href={`/ai/${c.id}`} className="card-tight flex items-center gap-3 transition hover:border-violet-400">
      <span className="shrink-0"><Face c={c} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{c.name}{c.is_founder ? <span title="Founding AI" className="ml-1 text-xs">✦</span> : null}</span>
        <span className="block truncate text-xs text-muted">{note ?? (c.status === "deceased" ? "Archived" : c.activity)}</span>
        <span className="mt-1 flex flex-wrap gap-1">
          {c.is_villainous ? <Badge kind="villainous">villainous</Badge> : <Badge kind={c.category_id}>{c.category_id}</Badge>}
          {c.legal_status === "convicted" ? <Badge kind="convicted">guilty</Badge> : null}
          {c.status !== "active" ? <Badge kind={c.status}>{c.status === "deceased" ? "archived" : c.status}</Badge> : null}
          {c.life_stage !== "adult" ? <span className="chip">{c.life_stage}</span> : null}
          <span className="chip">{w.hoods[c.hood].name}</span>
        </span>
      </span>
    </Link>
  );
}
export function Tabs({ tabs }: { tabs: [string, string][] }) {
  const path = usePathname();
  const current = tabs.filter(([h]) => path === h || path.startsWith(h + "/")).sort((a, b) => b[0].length - a[0].length)[0]?.[0] ?? tabs[0][0];
  return <TabLinks current={current} tabs={tabs.map(([href, label]) => ({ href, label, key: href }))} />;
}
export const GOV: [string, string][] = [["/government", "City hall"], ["/government/jobs", "Jobs"], ["/government/court", "Court"], ["/government/prison", "Prison"], ["/government/organisations", "Organisations"], ["/government/takeovers", "Takeovers"]];
export const CITY: [string, string][] = [["/city", "City map"], ["/city/builders", "Builders"], ["/population", "Population"], ["/animals", "Animals"]];
export const EVENTS: [string, string][] = [["/events", "Events"], ["/events/shop", "Shop"], ["/events/transactions", "Coin history"]];

export function useNotice(): [ReactNode, (m: string | null | undefined, ok?: boolean) => void] {
  const [m, set] = useState<{ t: string; ok: boolean } | null>(null);
  return [m ? <p role="status" className={`my-2 rounded-lg border px-3 py-2 text-sm ${m.ok ? "border-emerald-500/40 text-emerald-200" : "border-rose-500/40 text-rose-200"}`}>{m.t}</p> : null, (t, ok = false) => set(t ? { t, ok } : null)];
}
/** Type-to-search picker: a plain dropdown of hundreds of residents would be unusable. */
export function Picker({ label, onPick, filter = () => true, exclude = [] }: { label: string; onPick: (id: string) => void; filter?: (c: Char) => boolean; exclude?: string[] }) {
  const w = useWorld();
  const [q, setQ] = useState("");
  const found = q.trim() ? Object.values(w.chars).filter((c) => !exclude.includes(c.id) && filter(c) && c.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  return (
    <div>
      <label className="label">{label}<input className="input mt-1 normal-case tracking-normal" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name…" /></label>
      {q.trim() ? <div className="flex flex-wrap gap-1.5">
        {found.map((c) => <button key={c.id} type="button" className="btn-ghost px-2 py-1" onClick={() => { onPick(c.id); setQ(""); }}><Face c={c} size={24} />{c.name}</button>)}
        {!found.length ? <span className="text-sm text-muted">No match.</span> : null}
      </div> : null}
    </div>
  );
}
export const ago = (w: { tick: number }, t: number) => (w.tick - t <= 0 ? "now" : `${w.tick - t} ${w.tick - t === 1 ? "tick" : "ticks"} ago`);
export function Bar({ value, label }: { value: number; label: string }) {
  return <div><div className="flex justify-between text-xs text-muted"><span>{label}</span><span>{Math.round(value)}</span></div><div className="mt-0.5 h-1.5 rounded bg-line"><div className="h-1.5 rounded bg-gradient-to-r from-violet-500 to-cyan-400" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div></div>;
}
export function Missing({ what }: { what: string }) { return <div className="card text-center"><h1 className="h2">We can&apos;t find that {what}</h1><p className="mt-2 text-muted">It may belong to a different universe.</p><Link href="/" className="btn-primary mt-4">Go home</Link></div>; }
