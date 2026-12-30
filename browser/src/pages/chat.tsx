import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { go } from "../go";
import VoiceButton from "@/components/VoiceButton";
import { Empty, PageHeader, Section } from "@/components/ui";
import { chatWith, invite, patchConv, send, toggleAi } from "../engine/actions";
import { nameOf } from "../engine/core";
import { useWorld } from "../engine/store";
import type { Conv } from "../engine/types";
import { Face, Missing, Picker } from "../common";

const TABS = { mine: "Your chats", ai: "AIs talking", story: "Stories", archived: "Archived" };
export function ChatList() {
  const w = useWorld();
  const [tab, setTab] = useState<keyof typeof TABS>("mine");
  const [q, setQ] = useState("");
  const match = (v: Conv) => tab === "archived" ? v.archived : !v.archived && (tab === "story" ? v.kind === "story" : tab === "mine" ? v.mine && v.kind !== "story" : !v.mine);
  const list = w.convs.filter((v) => match(v) && (!q || v.title.toLowerCase().includes(q.toLowerCase()) || v.members.some((m) => nameOf(w, m).toLowerCase().includes(q.toLowerCase())))).sort((a, b) => b.updated - a.updated).slice(0, 80);
  return (
    <div>
      <PageHeader title="Chatting" subtitle="Talk to anyone, or listen in on conversations the AIs start themselves." actions={<Link href="/chat/new" className="btn-primary">+ New chat</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((k) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === k ? "bg-violet-500/25" : "text-muted hover:text-white"}`}>{TABS[k]}</button>)}
        <input className="input ml-auto max-w-56" aria-label="Search chats" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        {list.map((v) => { const last = v.msgs.at(-1); return (
          <Link key={v.id} href={`/chat/${v.id}`} className="card-tight flex items-center gap-3 hover:border-violet-400">
            <span className="flex shrink-0 -space-x-4">{v.members.slice(0, 3).map((m) => w.chars[m] ? <Face key={m} c={w.chars[m]} size={42} /> : null)}</span>
            <span className="min-w-0 flex-1"><span className="flex gap-2 font-bold"><span className="truncate">{v.title}</span>{v.unread ? <span className="rounded-full bg-violet-500 px-2 text-xs leading-5">{v.unread}</span> : null}</span>
              <span className="block truncate text-sm text-muted">{last ? `${nameOf(w, last.from)}: ${last.text}` : "No messages yet"}</span></span>
          </Link>); })}
      </div>
      {!list.length ? <Empty>{tab === "mine" ? <>You haven&apos;t started a chat yet. <Link className="link" href="/chat/new">Say hello to someone</Link>.</> : tab === "story" ? <>No stories yet. Start one from any <Link className="link" href="/city">neighbourhood</Link>.</> : "Nothing here."}</Empty> : null}
    </div>
  );
}

export function NewChat() {
  const w = useWorld();
  const [ids, setIds] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const ideas = Object.values(w.chars).filter((c) => c.is_founder && c.status !== "deceased" && !ids.includes(c.id)).slice(0, 18);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="New chat" subtitle="Pick one AI for a private chat, or several for a group." />
      <Section title={ids.length ? "In this chat" : "Who would you like to talk to?"}>
        <div className="mb-3 flex flex-wrap gap-2">{ids.map((id) => <button key={id} className="btn-ghost px-2 py-1" onClick={() => setIds(ids.filter((x) => x !== id))} aria-label={`Remove ${nameOf(w, id)}`}><Face c={w.chars[id]} size={28} />{nameOf(w, id)} ✕</button>)}</div>
        <Picker label="Search all residents" exclude={ids} filter={(c) => c.status !== "deceased"} onPick={(id) => setIds([...ids, id])} />
        <div className="label mt-4">Founding AIs</div>
        <div className="flex flex-wrap gap-2">{ideas.map((c) => <button key={c.id} className="btn-ghost px-2 py-1" onClick={() => setIds([...ids, c.id])}><Face c={c} size={28} />{c.name}</button>)}</div>
        {ids.length > 1 ? <label className="label mt-4">Group name (optional)<input className="input mt-1 normal-case" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} /></label> : null}
        <button className="btn-primary mt-4" disabled={!ids.length} onClick={() => go(`/chat/${chatWith(ids, title)}`)}>Start chatting</button>
      </Section>
    </div>
  );
}

export function ChatRoom({ id }: { id: string }) {
  const w = useWorld();
  const v = w.convs.find((x) => x.id === id);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const count = v?.msgs.length;
  const unread = v?.unread;
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [count, typing, id]);
  useEffect(() => { if (unread) patchConv(id, { unread: 0 }); }, [unread, id]);
  if (!v) return <Missing what="chat" />;
  const people = v.members.map((m) => w.chars[m]).filter(Boolean);
  const able = people.filter((c) => c.enabled && c.status !== "deceased");
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div className="card flex h-[calc(100dvh-9rem)] min-h-96 flex-col p-0">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Link href="/chat" aria-label="Back to chats" className="text-muted">←</Link>
          <div className="min-w-0 flex-1"><h1 className="truncate font-bold">{v.title}</h1><div className="truncate text-xs text-muted">{v.hood ? `${v.place ? `${v.place}, ` : ""}${w.hoods[v.hood]?.name}` : ""}</div></div>
          <button className="btn-ghost px-3 py-1" onClick={() => patchConv(id, { archived: !v.archived })}>{v.archived ? "Restore" : "Archive"}</button>
        </div>
        <div ref={box} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
          {!v.msgs.length ? <p className="text-center text-sm text-muted">Say hello. You can ask about their job, family, friends, house, pets or what they think of someone.</p> : null}
          {v.msgs.map((m) => {
            const c = w.chars[m.from];
            if (m.from === "narrator") return <p key={m.id} className="text-center text-xs text-muted">{m.text}</p>;
            const me = m.from === "me";
            return (
              <div key={m.id} className={`pop flex items-end gap-2 ${me ? "justify-end" : ""}`}>
                {c ? <Link href={`/ai/${c.id}`} className="shrink-0"><Face c={c} size={34} /></Link> : null}
                <div className={`max-w-[80%] rounded-2xl px-3 py-2 ${me ? "bg-violet-600" : "bg-panel-2"}`}>
                  {!me ? <div className="flex items-center gap-1 text-xs font-bold text-cyan-300">{nameOf(w, m.from)}{c ? <VoiceButton text={m.text} voice={c.voice} characterId={c.id} /> : null}</div> : null}
                  <div className="whitespace-pre-wrap break-words text-sm">{m.text}</div>
                </div>
              </div>);
          })}
          {typing ? <p className="text-xs text-muted">{nameOf(w, typing)} is typing…</p> : null}
        </div>
        {able.length ? (
          <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (!t || typing) return; setText(""); send(id, t, setTyping); }}>
            <input className="input" aria-label="Your message" maxLength={1000} placeholder={v.mine ? "Write a message…" : "Say something to join in…"} value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn-primary" disabled={!text.trim() || !!typing}>Send</button>
          </form>
        ) : <p className="border-t border-line p-3 text-center text-sm text-muted">Nobody here can reply right now. Switch an AI on, or invite someone.</p>}
      </div>
      <aside className="card h-fit space-y-3">
        <h2 className="h2">In this chat</h2>
        {people.map((c) => (
          <div key={c.id} className="flex items-center gap-2 text-sm"><Face c={c} size={32} /><Link href={`/ai/${c.id}`} className="min-w-0 flex-1 truncate font-semibold hover:underline">{c.name}</Link>
            {c.status === "deceased" ? <span className="text-xs text-muted">Archived</span> : <button role="switch" aria-checked={c.enabled} aria-label={`${c.name} can talk`} onClick={() => toggleAi(c.id)} className={`chip ${c.enabled ? "text-emerald-300" : ""}`}>{c.enabled ? "On" : "Off"}</button>}</div>))}
        {adding ? <Picker label="Invite" exclude={v.members} filter={(c) => c.status !== "deceased"} onPick={(who) => { invite(id, who); setAdding(false); }} /> : <button className="btn-ghost w-full" onClick={() => setAdding(true)}>+ Invite an AI</button>}
      </aside>
    </div>
  );
}
