"use client";
import { useRef, useState, useTransition } from "react";
import type { Room } from "@/lib/types";

export type Placed = { id: string; item_id: string; area: "room" | "backyard"; room_index: number; x: number; y: number; rotation: number };
export type CatalogItem = { id: string; name: string; icon: string; kind: string; price: number; width: number; height: number };

type Actions = {
  place: (i: { houseId: string; itemId: string; area: "room" | "backyard"; roomIndex: number; x: number; y: number }) => Promise<string>;
  move: (id: string, x: number, y: number, rotation: number) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

const CELL = 34;

export default function HouseEditor({ houseId, rooms, backyard, items: initial, catalog, available, readOnly, actions }: {
  houseId: string; rooms: Room[]; backyard: { theme: string; width: number; height: number }; items: Placed[]; catalog: CatalogItem[];
  available: Record<string, number>; readOnly?: boolean; actions?: Actions;
}) {
  const [items, setItems] = useState(initial);
  const [tab, setTab] = useState<number>(0); // room index, or -1 for backyard
  const [selected, setSelected] = useState<string | null>(null); // catalog item to place
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  const area: "room" | "backyard" = tab === -1 ? "backyard" : "room";
  const w = tab === -1 ? backyard.width : rooms[tab]?.width ?? 10;
  const h = tab === -1 ? backyard.height : rooms[tab]?.height ?? 7;
  const visible = items.filter((i) => i.area === area && (area === "backyard" || i.room_index === tab));
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const palette = catalog.filter((c) => (area === "backyard" ? c.kind === "backyard_decor" : c.kind === "furniture" || c.kind === "house_decor"));
  const room = tab >= 0 ? rooms[tab] : null;

  const cellFrom = (e: React.PointerEvent | React.MouseEvent) => {
    const r = grid.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(w - 1, Math.floor((e.clientX - r.left) / CELL))), y: Math.max(0, Math.min(h - 1, Math.floor((e.clientY - r.top) / CELL))) };
  };

  const onGridClick = (e: React.MouseEvent) => {
    if (readOnly || !selected || !actions) return;
    const { x, y } = cellFrom(e);
    const itemId = selected;
    setError(null);
    start(async () => {
      try {
        const id = await actions.place({ houseId, itemId, area, roomIndex: Math.max(0, tab), x, y });
        setItems((s) => [...s, { id, item_id: itemId, area, room_index: Math.max(0, tab), x, y, rotation: 0 }]);
      } catch (err) { setError(err instanceof Error ? err.message : "Could not place item"); }
    });
  };

  const onPointerDown = (e: React.PointerEvent, it: Placed) => {
    if (readOnly) return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { id: it.id, dx: 0, dy: 0 };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const { x, y } = cellFrom(e);
    setItems((s) => s.map((i) => (i.id === drag.current!.id ? { ...i, x, y } : i)));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !actions) return;
    const it = items.find((i) => i.id === d.id);
    if (it) start(() => actions.move(it.id, it.x, it.y, it.rotation));
  };
  const rotate = (it: Placed) => {
    const rotation = (it.rotation + 90) % 360;
    setItems((s) => s.map((i) => (i.id === it.id ? { ...i, rotation } : i)));
    if (actions) start(() => actions.move(it.id, it.x, it.y, rotation));
  };
  const del = (it: Placed) => {
    setItems((s) => s.filter((i) => i.id !== it.id));
    if (actions) start(() => actions.remove(it.id));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        {rooms.map((r, i) => <button key={i} onClick={() => setTab(i)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === i ? "bg-violet-500/30" : "bg-panel-2 text-muted"}`}>{r.name}</button>)}
        <button onClick={() => setTab(-1)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === -1 ? "bg-emerald-500/30" : "bg-panel-2 text-muted"}`}>🌿 Backyard · {backyard.theme}</button>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="overflow-auto rounded-xl border border-line p-2 lg:self-start" style={{ background: room ? room.wall : "#14532d" }}>
          <div ref={grid} onClick={onGridClick} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
            className={`relative ${selected && !readOnly ? "cursor-crosshair" : ""}`}
            style={{ width: w * CELL, height: h * CELL, background: room ? room.floor : "#4ade80",
              backgroundImage: "linear-gradient(rgba(0,0,0,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,.08) 1px, transparent 1px)", backgroundSize: `${CELL}px ${CELL}px` }}>
            {visible.map((it) => {
              const c = byId.get(it.item_id);
              const iw = (c?.width ?? 1) * CELL, ih = (c?.height ?? 1) * CELL;
              return (
                <div key={it.id} tabIndex={readOnly ? undefined : 0} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => onPointerDown(e, it)} title={c?.name}
                  className={`group absolute grid place-items-center rounded-md ${readOnly ? "" : "cursor-grab hover:ring-2 hover:ring-violet-400 active:cursor-grabbing"}`}
                  style={{ left: it.x * CELL, top: it.y * CELL, width: iw, height: ih, fontSize: Math.min(iw, ih) * 0.7, transform: `rotate(${it.rotation}deg)`, touchAction: "none" }}>
                  <span className="pointer-events-none select-none">{c?.icon ?? "📦"}</span>
                  {!readOnly ? (
                    <div className="absolute -top-3 right-0 hidden gap-0.5 group-focus-within:flex group-hover:flex" style={{ transform: `rotate(-${it.rotation}deg)` }}>
                      <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); rotate(it); }} className="rounded bg-ink px-1 text-[10px]" aria-label="Rotate">⟳</button>
                      <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); del(it); }} className="rounded bg-rose-600 px-1 text-[10px]" aria-label="Remove">✕</button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
        {!readOnly ? (
          <div className="flex-1">
            <div className="label">Choose an item, then click the floor to place it · drag to move · hover or tap to rotate or remove</div>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
              {palette.map((c) => {
                const stock = c.price === 0 ? "free" : `${available[c.id] ?? 0} owned`;
                const disabled = c.price > 0 && !(available[c.id] > 0);
                return (
                  <button key={c.id} onClick={() => setSelected(selected === c.id ? null : c.id)} disabled={disabled}
                    className={`card-tight flex flex-col items-center gap-0.5 p-2 text-xs disabled:opacity-40 ${selected === c.id ? "border-violet-400 bg-violet-500/20" : ""}`} title={disabled ? "Buy this in the shop first" : c.name}>
                    <span className="text-2xl">{c.icon}</span><span className="truncate">{c.name}</span><span className="text-muted">{stock}</span>
                  </button>
                );
              })}
            </div>
            {error ? <p className="mt-2 text-sm text-rose-300" role="alert">{error}</p> : null}
            {pending ? <p className="mt-2 text-xs text-muted">Saving…</p> : <p className="mt-2 text-xs text-muted">Changes save automatically.</p>}
          </div>
        ) : null}
      </div>
    </div>
  );
}
