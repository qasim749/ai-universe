import { useState } from "react";
import Link from "next/link";
import { go } from "../go";
import CityMap from "@/components/CityMap";
import { Badge, Empty, PageHeader, Section, Stat } from "@/components/ui";
import { mapHeight } from "@/lib/world/neighbourhoods";
import { adopt, build, buyHouse, chatWith, housePrice, moveItem, paintHouse, placeItem, project, removeItem, renamePet, story } from "../engine/actions";
import { CATALOG, HOUSE_SIZES, PROJECTS, STORY_THEMES, type HouseSize, type ProjectKind } from "../engine/catalog";
import { MAP_LOTS, MAX_POPULATION, nameOf, population } from "../engine/core";
import { useWorld } from "../engine/store";
import HouseEditor from "@/components/HouseEditor";
import { BACKYARD_THEMES } from "@/lib/world/generator";
import type { Animal } from "../engine/types";
import { Bar, CITY, Card, Missing, Person, Tabs, cap, useNotice } from "../common";

const ART: Record<string, string> = { antarctica: "🐧", un_inspired: "🕊️", underwater: "🐙", sunshine: "🌻", sky: "🎈", original: "✨" };
export function City() {
  const w = useWorld();
  return (
    <div><Tabs tabs={CITY} /><PageHeader title="AI City" subtitle="Choose a neighbourhood to walk its streets, visit homes and see who's about." actions={<Link href="/city/builders" className="btn-primary">🏗️ Build something</Link>} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Object.values(w.hoods).map((h) => { const pop = population(w, h.id); return (
          <Link key={h.id} href={`/city/${h.id}`} className="overflow-hidden rounded-2xl border border-line transition hover:border-violet-400">
            <div className="relative h-32" style={{ background: `linear-gradient(${h.palette.sky}, ${h.palette.ground})` }}>
              <span className="absolute left-4 top-3 text-4xl" aria-hidden>{ART[h.kind] ?? "✨"}</span>
              <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="absolute bottom-0 h-16 w-full" aria-hidden>{[4, 18, 33, 47, 62, 78].map((x, i) => <g key={x}><rect x={x} y={12 - (i % 3) * 2} width="11" height="14" fill={h.palette.lot} /><path d={`M${x - 1} ${12 - (i % 3) * 2} l6.5 -7 l6.5 7Z`} fill={h.palette.roof} /></g>)}</svg>
            </div>
            <div className="space-y-2 bg-panel p-4"><div className="flex items-center justify-between gap-2"><h2 className="h2">{h.name}</h2>{h.status !== "normal" ? <Badge kind="imprisoned">{h.status}</Badge> : null}</div><p className="text-sm text-muted">{h.description}</p><p className="text-xs">{pop.toLocaleString()} of {MAX_POPULATION.toLocaleString()} residents{h.inventedBy ? ` · invented by ${nameOf(w, h.inventedBy)}` : ""}</p></div>
          </Link>); })}
      </div></div>
  );
}

export function HoodPage({ id }: { id: string }) {
  const w = useWorld();
  const [page, setPage] = useState(0);
  const [notice, note] = useNotice();
  const h = w.hoods[id];
  if (!h) return <Missing what="neighbourhood" />;
  const homes = Object.values(w.houses).filter((x) => x.hood === id).sort((a, b) => a.lot - b.lot);
  const pages = Math.ceil(homes.length / MAP_LOTS);
  const shown = homes.slice(page * MAP_LOTS, (page + 1) * MAP_LOTS);
  const here = Object.values(w.chars).filter((c) => c.at === id && (c.status === "active" || c.status === "escaped"));
  const walkers = here.filter((_, i) => i % pages === page).slice(0, 90);
  const beasts = Object.values(w.animals).filter((a) => a.hood === id && a.habitat !== "home");
  const bubbles: Record<string, string> = {};
  for (const v of w.convs) if (v.hood === id && v.live && !v.archived && Object.keys(bubbles).length < 6) { const m = v.msgs.at(-1); if (m && walkers.some((c) => c.id === m.from)) bubbles[m.from] = m.text; }
  const org = w.orgs.find((o) => o.id === h.controlledBy);
  const events = w.events.filter((e) => e.hood === id && e.status !== "finished");
  const extra = h.spaces.length - 4;
  return (
    <div className="space-y-5"><Tabs tabs={CITY} />
      <PageHeader title={h.name} subtitle={h.description} actions={<><Link href={`/events/new/${id}`} className="btn-ghost">🎉 Create event</Link><Link href="/city/builders" className="btn-ghost">🏗️ Build here</Link></>} />
      {org || h.damage ? <div className="card border-orange-500/50">⚠️ {org ? <>{org.name} controls this neighbourhood.</> : "This neighbourhood is being repaired."} Fictional damage: {h.damage}%. <Link className="link" href="/government/takeovers">Respond</Link></div> : null}
      <p className="text-sm text-muted">Tap anyone to talk to them, or a house to visit. People move every tick.</p>
      <div className="overflow-x-auto"><div className="min-w-[720px]">
        <CityMap palette={h.palette} spaces={page ? [] : h.spaces} roads={h.roads} height={Math.max(mapHeight(shown.length), extra > 0 && !page ? 102 + Math.ceil(extra / 8) * 11 : 0)} damaged={h.damage}
          houses={shown.map((x, i) => ({ id: x.id, name: x.name, lot_x: 3 + (i % 10) * 9.6, lot_y: 29 + Math.floor(i / 10) * 12, size: x.size, exterior: { wall: x.wall, roof: x.roof, door: x.door }, owner_user_id: x.mine ? "me" : null, owner_character_id: x.owner }))}
          chars={walkers.map((c) => ({ id: c.id, name: c.name, x: c.x, y: c.y, target_x: c.tx, target_y: c.ty, activity: c.activity, status: c.status, life_stage: c.life_stage, skin: c.appearance.skin, hair: c.appearance.hairColor, shirt: c.outfit.primary, prison: c.status === "escaped", villain: c.is_villainous }))}
          animals={page ? [] : beasts.map((a) => ({ id: a.id, emoji: a.emoji, name: a.name, x: a.x, y: a.y }))} bubbles={bubbles} chatWith={async (who) => go(`/chat/${chatWith([who])}`)} />
      </div></div>
      {pages > 1 ? <div className="flex flex-wrap gap-1">{Array.from({ length: pages }, (_, i) => <button key={i} aria-pressed={i === page} className={`chip ${i === page ? "border-violet-400 text-white" : ""}`} onClick={() => setPage(i)}>District {i + 1}</button>)}</div> : null}
      {notice}
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="Start a story"><p className="mb-3 text-sm text-muted">Three locals act it out, and you can join in.</p><div className="flex flex-wrap gap-2">{STORY_THEMES.map((t) => <button key={t.id} className="btn-ghost" onClick={() => { const s = story(id, t.id); if (s) go(`/chat/${s}`); else note("Not enough people are here right now."); }}>{t.icon} {t.label}</button>)}</div>
          {events.length ? <><h3 className="mb-1 mt-5 font-bold">Events here</h3>{events.map((e) => <Link key={e.id} className="link block text-sm" href={`/events/${e.id}`}>{e.title}</Link>)}</> : null}</Section>
        <Section title="About"><dl className="space-y-2 text-sm [&_dt]:text-xs [&_dt]:text-muted"><div><dt>Residents</dt><dd>{population(w, id).toLocaleString()} of {MAX_POPULATION.toLocaleString()}</dd></div><div><dt>Architecture</dt><dd>{h.architecture}</dd></div><div><dt>Climate</dt><dd>{h.climate}</dd></div><div><dt>Wildlife</dt><dd>{cap(h.wildlife.join(", "))}</dd></div><div><dt>Public spaces</dt><dd>{h.spaces.map((s) => `${s.icon} ${s.name}`).join(", ")}</dd></div></dl></Section>
        <Section title="Out and about"><div className="space-y-2">{here.slice(0, 6).map((c) => <Card key={c.id} c={c} />)}</div></Section>
      </div></div>
  );
}

export function Builders() {
  const w = useWorld();
  const [notice, note] = useNotice();
  const [hood, setHood] = useState(Object.keys(w.hoods)[0]);
  const builders = Object.values(w.chars).filter((c) => c.job === "builder" && c.status === "active");
  return (
    <div><Tabs tabs={CITY} /><PageHeader title="Builder AIs" subtitle="Builders invent their own neighbourhoods and build whatever the city can afford." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Start a city project" action={<span className="chip">Treasury 🪙 {w.treasury}</span>}>
          <label className="label">Where<select className="input mt-1 normal-case" value={hood} onChange={(e) => setHood(e.target.value)}>{Object.values(w.hoods).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
          <div className="mt-3 grid gap-2">{PROJECTS.map((p) => <button key={p.kind} className="btn-ghost justify-between" disabled={w.treasury < p.cost} onClick={() => { const e = project(p.kind as ProjectKind, hood); note(e ?? `The builders have started: ${p.label.toLowerCase()}.`, !e); }}><span>{p.icon} {p.label}</span><span className="text-muted">🪙 {p.cost} · {p.work} ticks</span></button>)}</div>{notice}
          <p className="mt-3 text-sm text-muted">Short of money? <Link href="/government" className="link">Donate to the treasury</Link>.</p>
        </Section>
        <Section title="Projects"><div className="space-y-3">{w.projects.slice(-14).reverse().map((p) => <div key={p.id} className="card-tight text-sm"><div className="flex justify-between gap-2"><b>{p.hood ? <Link className="hover:underline" href={`/city/${p.hood}`}>{p.title}</Link> : p.title}</b><span className="text-muted">{p.status === "done" ? "Finished" : `${p.progress} of ${p.work}`}</span></div>{p.status === "building" ? <Bar label={p.builders.map((b) => nameOf(w, b)).join(", ")} value={(p.progress / p.work) * 100} /> : null}</div>)}{!w.projects.length ? <Empty>No projects yet. Start the first one.</Empty> : null}</div></Section>
        <div className="lg:col-span-2"><Section title={`${builders.length} builders`}><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{builders.slice(0, 18).map((c) => <Card key={c.id} c={c} />)}</div></Section></div>
      </div></div>
  );
}

export function Houses() {
  const w = useWorld();
  const [q, setQ] = useState(""); const [hood, setHood] = useState(""); const [show, setShow] = useState("all"); const [size, setSize] = useState<HouseSize>("cottage"); const [where, setWhere] = useState(Object.keys(w.hoods)[0]);
  const [notice, note] = useNotice();
  const all = Object.values(w.houses);
  const list = all.filter((h) => (!hood || h.hood === hood) && (show === "all" || (show === "mine" ? h.mine : !h.owner && !h.mine)) && h.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(b.mine) - Number(a.mine));
  return (
    <div className="space-y-6"><PageHeader title="Houses and backyards" subtitle="Visit and decorate any home. Build your own, or buy empty ones to earn rent." />
      <Section title="Build your own house" action={<span className="chip">🪙 {w.me.coins}</span>}>
        <div className="grid items-end gap-3 sm:grid-cols-3"><label className="label">Size<select className="input mt-1 normal-case" value={size} onChange={(e) => setSize(e.target.value as HouseSize)}>{HOUSE_SIZES.map((s) => <option key={s.size} value={s.size}>{s.label}: {s.price} coins</option>)}</select></label>
          <label className="label">Neighbourhood<select className="input mt-1 normal-case" value={where} onChange={(e) => setWhere(e.target.value)}>{Object.values(w.hoods).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
          <button className="btn-primary" onClick={() => { const r = build(where, size); if (r.id) go(`/houses/${r.id}`); else note(r.error); }}>Build it</button></div>{notice}
      </Section>
      <div className="grid gap-2 sm:grid-cols-3"><input className="input" aria-label="Search houses" placeholder="Search by owner" value={q} onChange={(e) => setQ(e.target.value)} /><select className="input" aria-label="Neighbourhood" value={hood} onChange={(e) => setHood(e.target.value)}><option value="">All neighbourhoods</option>{Object.values(w.hoods).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select><select className="input" aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)}><option value="all">All homes</option><option value="mine">Yours</option><option value="vacant">For sale</option></select></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{list.slice(0, 60).map((h) => <Link key={h.id} href={`/houses/${h.id}`} className="card-tight hover:border-violet-400"><svg viewBox="0 0 100 56" className="w-full rounded-lg" style={{ background: w.hoods[h.hood].palette.ground }} aria-hidden><rect x="26" y="26" width="48" height="26" fill={h.wall} /><path d="M20 27 L50 7 L80 27Z" fill={h.roof} /><rect x="45" y="36" width="10" height="16" fill={h.door} /><rect x="31" y="33" width="9" height="8" fill="#bae6fd" /><rect x="60" y="33" width="9" height="8" fill="#bae6fd" /></svg><div className="mt-2 truncate font-bold">{h.mine ? "👑 " : ""}{h.name}</div><div className="text-xs text-muted">{cap(h.size)}, {w.hoods[h.hood].name}{!h.owner && !h.mine ? ` · for sale 🪙 ${housePrice(h.size)}` : ""}</div></Link>)}</div>
      {!list.length ? <Empty>No homes match.</Empty> : null}{list.length > 60 ? <p className="text-center text-sm text-muted">Showing 60 of {list.length}. Search to narrow it down.</p> : null}</div>
  );
}

export function HousePage({ id }: { id: string }) {
  const w = useWorld();
  const [edit, setEdit] = useState(false); const [room, setRoom] = useState(0);
  const [notice, note] = useNotice();
  const h = w.houses[id];
  if (!h) return <Missing what="house" />;
  const people = Object.values(w.chars).filter((c) => c.house === id && c.status !== "deceased");
  const guests = Object.values(w.chars).filter((c) => c.visiting === id && c.status === "active" && c.house !== id);
  const colour = (label: string, value: string, set: (v: string) => void) => <label className="flex items-center gap-2 text-sm"><input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#c4b5fd"} onChange={(e) => set(e.target.value)} className="h-8 w-10 rounded bg-transparent" />{label}</label>;
  return (
    <div className="space-y-5"><PageHeader eyebrow={w.hoods[h.hood].name} title={h.name} subtitle={`${cap(h.size)} with ${h.rooms.length} rooms and a backyard: ${h.yard.theme.toLowerCase()}.`} actions={<><Link href={`/city/${h.hood}`} className="btn-ghost">🗺️ Neighbourhood</Link>{!h.owner && !h.mine ? <button className="btn-primary" onClick={() => note(buyHouse(id))}>Buy for 🪙 {housePrice(h.size)}</button> : null}<button className={edit ? "btn-ghost" : "btn-primary"} onClick={() => setEdit(!edit)}>{edit ? "Done" : "🎨 Decorate"}</button></>} />{notice}
      <Section title={edit ? "House editor" : "Look around"}>
        <HouseEditor key={`${id}${edit}`} houseId={id} rooms={h.rooms} backyard={h.yard} items={h.items.map((i) => ({ ...i }))} catalog={CATALOG} available={w.me.items} readOnly={!edit}
          actions={{ place: async (i) => placeItem(id, i.itemId, i.area, i.roomIndex, i.x, i.y), move: async (i, x, y, r) => moveItem(id, i, x, y, r), remove: async (i) => removeItem(id, i) }} />
        {edit ? <div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-3">
          <div className="space-y-2"><label className="label">House name<input className="input mt-1 normal-case" defaultValue={h.name} maxLength={50} onBlur={(e) => paintHouse(id, { name: e.target.value })} /></label><label className="label">Backyard theme<select className="input mt-1 normal-case" value={h.yard.theme} onChange={(e) => paintHouse(id, { theme: e.target.value })}>{BACKYARD_THEMES.map((t) => <option key={t}>{t}</option>)}</select></label></div>
          <div className="space-y-1"><div className="label">Outside</div>{colour("Walls", h.wall, (v) => paintHouse(id, { wall: v }))}{colour("Roof", h.roof, (v) => paintHouse(id, { roof: v }))}{colour("Door", h.door, (v) => paintHouse(id, { door: v }))}</div>
          <div className="space-y-1"><label className="label">Paint a room<select className="input mt-1 normal-case" value={room} onChange={(e) => setRoom(+e.target.value)}>{h.rooms.map((r, i) => <option key={i} value={i}>{r.name}</option>)}</select></label>{colour("Floor", h.rooms[room].floor, (v) => paintHouse(id, { room, floor: v }))}{colour("Walls", h.rooms[room].wall, (v) => paintHouse(id, { room, roomWall: v }))}</div></div> : null}
      </Section>
      <div className="grid gap-6 md:grid-cols-2"><Section title="Who lives here">{h.mine ? <p className="mb-2">👑 {w.me.name} (you)</p> : null}<div className="space-y-2">{people.map((c) => <Card key={c.id} c={c} />)}</div>{!people.length && !h.mine ? <p className="text-sm text-muted">Nobody. It&apos;s for sale.</p> : null}</Section>
        <Section title="Visiting now"><div className="space-y-2">{guests.map((c) => <Card key={c.id} c={c} note={c.yard ? "In the backyard" : "Inside the house"} />)}</div>{!guests.length ? <p className="text-sm text-muted">No guests at the moment.</p> : null}</Section></div></div>
  );
}

const AnimalCard = ({ a }: { a: Animal }) => <Link href={`/animals/${a.id}`} className="card-tight flex items-center gap-3 hover:border-violet-400"><span className="text-3xl">{a.emoji}</span><span className="min-w-0"><b className="block truncate">{a.name}</b><span className="text-xs text-muted">{cap(a.personality)} {a.stage === "baby" ? "baby " : ""}{a.species.toLowerCase()}, {a.owner ? "pet" : a.habitat === "park" ? "in the animal park" : "wild"}</span></span></Link>;
export function Animals() {
  const w = useWorld();
  const [hood, setHood] = useState(""); const [kind, setKind] = useState("adopt");
  const list = Object.values(w.animals).filter((a) => (!hood || a.hood === hood) && (kind === "mine" ? a.owner === "me" : kind === "pets" ? !!a.owner : kind === "park" ? a.habitat === "park" : kind === "wild" ? a.habitat === "wild" : !a.owner));
  return (
    <div><Tabs tabs={CITY} /><PageHeader title="Animals and pets" subtitle="Wild animals, animal parks and pets. Adopt one and give them a name." />
      <div className="mb-4 grid gap-2 sm:grid-cols-2"><select className="input" aria-label="Show" value={kind} onChange={(e) => setKind(e.target.value)}><option value="adopt">Ready to adopt</option><option value="mine">Your pets</option><option value="park">Animal parks</option><option value="wild">Wild habitats</option><option value="pets">All pets</option></select><select className="input" aria-label="Neighbourhood" value={hood} onChange={(e) => setHood(e.target.value)}><option value="">All neighbourhoods</option>{Object.values(w.hoods).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{list.map((a) => <AnimalCard key={a.id} a={a} />)}</div>{!list.length ? <Empty>{kind === "mine" ? "You have no pets yet." : "No animals here."}</Empty> : null}</div>
  );
}
export function AnimalPage({ id }: { id: string }) {
  const w = useWorld();
  const a = w.animals[id];
  const [name, setName] = useState(a?.name ?? "");
  const [notice, note] = useNotice();
  if (!a) return <Missing what="animal" />;
  const babies = Object.values(w.animals).filter((x) => x.parent === id);
  const home = a.owner && a.owner !== "me" ? w.houses[w.chars[a.owner].house] : null;
  return (
    <div className="mx-auto max-w-2xl"><div className="card text-center"><div className="text-8xl">{a.emoji}</div><h1 className="h1 mt-3">{a.name}</h1><p className="text-muted">{cap(a.personality)} {a.stage === "baby" ? "baby " : ""}{a.species.toLowerCase()} · {a.age} ticks old · {a.doing}</p>
      <div className="mt-4 grid grid-cols-3 gap-2 text-left"><Stat label="Lives in" value={<span className="text-base"><Link className="link" href={`/city/${a.hood}`}>{w.hoods[a.hood].name}</Link></span>} /><Stat label="Habitat" value={<span className="text-base">{home ? <Link className="link" href={`/houses/${home.id}`}>{home.name}</Link> : a.owner ? "Your home" : a.habitat === "park" ? "Animal park" : "The wild"}</span>} /><Stat label="Family" value={<span className="text-base">{a.parent && w.animals[a.parent] ? <Link className="link" href={`/animals/${a.parent}`}>{w.animals[a.parent].name}</Link> : babies.length ? babies.map((b) => <Link key={b.id} className="link mr-1" href={`/animals/${b.id}`}>{b.name}</Link>) : "None yet"}</span>} /></div>
      {a.owner === "me" || !a.owner ? <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (a.owner) { renamePet(id, name); note("Name saved.", true); } else { const er = adopt(id, name); note(er ?? "Welcome home!", !er); } }}><input className="input" aria-label="Pet name" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn-primary shrink-0">{a.owner ? "Save name" : "Adopt"}</button></form> : <p className="mt-5">Looked after by <Person id={a.owner} />.</p>}{notice}</div></div>
  );
}
