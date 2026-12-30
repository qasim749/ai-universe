"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Palette, PublicSpace, Road } from "@/lib/types";

export type MapHouse = { id: string; name: string; lot_x: number; lot_y: number; size: string; exterior: { wall?: string; roof?: string; door?: string }; owner_user_id: string | null; owner_character_id: string | null };
export type MapChar = { id: string; name: string; x: number | null; y: number | null; target_x: number | null; target_y: number | null; activity: string; status: string; life_stage: string; skin: string; hair: string; shirt: string; prison: boolean; villain: boolean };
export type MapAnimal = { id: string; emoji: string; name: string | null; x: number | null; y: number | null };

export default function CityMap({ palette, spaces, roads, houses, chars, animals, bubbles, height, chatWith, damaged }: {
  palette: Palette; spaces: PublicSpace[]; roads: Road[]; houses: MapHouse[]; chars: MapChar[]; animals: MapAnimal[];
  bubbles: Record<string, string>; height: number; chatWith: (id: string) => Promise<void>; damaged: number;
}) {
  // Walkers render at their old spot, then glide to their target once the frame has painted.
  const [arrivedSig, setArrivedSig] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const signature = useMemo(() => chars.map((c) => `${c.id}:${c.target_x}:${c.target_y}`).join("|"), [chars]);
  const arrived = arrivedSig === signature;
  useEffect(() => {
    let inner = 0;
    const outer = requestAnimationFrame(() => { inner = requestAnimationFrame(() => setArrivedSig(signature)); });
    return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
  }, [signature]);
  const sel = chars.find((c) => c.id === selected);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line" style={{ background: palette.ground }}>
      <svg viewBox={`0 0 100 ${height}`} className="block w-full" role="img" aria-label="Neighbourhood map">
        <defs>
          <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="0.4" stdDeviation="0.4" floodOpacity="0.35" /></filter>
        </defs>
        {roads.map((r, i) => (
          <g key={i}>
            <line x1={r.x1} y1={r.y1} x2={r.x2} y2={Math.min(r.y2, height)} stroke={palette.road} strokeWidth="2.6" strokeLinecap="round" />
            <line x1={r.x1} y1={r.y1} x2={r.x2} y2={Math.min(r.y2, height)} stroke="#fff" strokeOpacity=".5" strokeWidth=".15" strokeDasharray="1.2 1.2" />
          </g>
        ))}
        {spaces.map((s, i) => (
          <g key={i} filter="url(#shadow)">
            <rect x={s.x} y={s.y} width={s.w} height={s.h} rx="2" fill={palette.lot} stroke={palette.accent} strokeWidth=".3" />
            <text x={s.x + s.w / 2} y={s.y + s.h / 2 - 0.5} fontSize={s.w > 12 ? 5 : 3.5} textAnchor="middle" dominantBaseline="middle">{s.icon}</text>
            <text x={s.x + s.w / 2} y={s.y + s.h - 1.4} fontSize="1.8" textAnchor="middle" fill={palette.text} fontWeight="700">{s.name.length > 26 ? s.name.slice(0, 25) + "…" : s.name}</text>
          </g>
        ))}
        {houses.map((h) => {
          const w = h.size === "mansion" ? 8.6 : h.size === "villa" ? 7.4 : h.size === "cottage" ? 5.4 : 6.4;
          const x = h.lot_x + (8.6 - w) / 2, y = h.lot_y + 2.5;
          return (
            <Link key={h.id} href={`/houses/${h.id}`}>
              <g filter="url(#shadow)" className="cursor-pointer">
                <title>{h.name}</title>
                <rect x={h.lot_x} y={h.lot_y} width="8.6" height="9" rx="1" fill={palette.lot} opacity=".55" />
                <rect x={x} y={y + 2} width={w} height={4.6} fill={h.exterior.wall ?? "#f5f5f4"} />
                <path d={`M${x - 0.6} ${y + 2} L${x + w / 2} ${y - 1} L${x + w + 0.6} ${y + 2}Z`} fill={h.exterior.roof ?? palette.roof} />
                <rect x={x + w / 2 - 0.7} y={y + 4.4} width="1.4" height="2.2" fill={h.exterior.door ?? "#7c2d12"} />
                {h.owner_user_id ? <text x={x + w / 2} y={y - 1.6} fontSize="2" textAnchor="middle">👑</text> : null}
                {!h.owner_user_id && !h.owner_character_id ? <text x={x + w / 2} y={y + 8.6} fontSize="1.4" textAnchor="middle" fill={palette.text}>vacant</text> : null}
                <rect x={h.lot_x + 0.5} y={h.lot_y + 7.2} width="7.6" height="1.4" rx=".4" fill="#86efac" opacity=".55" />
              </g>
            </Link>
          );
        })}
        {animals.map((a) => (a.x == null ? null : (
          <text key={a.id} x={a.x} y={a.y ?? 0} fontSize="2.4" textAnchor="middle" className="walker" style={{ transform: "translate(0,0)" }}>{a.emoji}<title>{a.name ?? "animal"}</title></text>
        )))}
        {chars.map((c) => {
          if (c.x == null || c.y == null) return null;
          const tx = arrived && c.target_x != null ? c.target_x - c.x : 0;
          const ty = arrived && c.target_y != null ? c.target_y - c.y : 0;
          const r = c.life_stage === "adult" ? 1 : c.life_stage === "child" ? 0.8 : 0.6;
          return (
            <g key={c.id} className={arrived ? "walker" : undefined} style={{ transform: `translate(${tx}px, ${ty}px)` }} onClick={() => setSelected(c.id)} cursor="pointer">
              <g className="walker-body">
                <circle cx={c.x} cy={c.y + r * 1.2} r={r * 1.1} fill={c.prison ? "#f97316" : c.shirt} stroke={c.villain ? "#ef4444" : "none"} strokeWidth=".25" />
                <circle cx={c.x} cy={c.y} r={r * 0.85} fill={c.skin} />
                <path d={`M${c.x - r * 0.85} ${c.y - r * 0.1} a${r * 0.85} ${r * 0.85} 0 0 1 ${r * 1.7} 0`} fill={c.hair} />
              </g>
              <title>{`${c.name} — ${c.activity}`}</title>
              {bubbles[c.id] ? (
                <g>
                  <rect x={c.x - 9} y={c.y - 6.4} width="18" height="4" rx="1.2" fill="#fff" opacity=".95" />
                  <text x={c.x} y={c.y - 3.8} fontSize="1.35" textAnchor="middle" fill="#111827">{bubbles[c.id].length > 26 ? bubbles[c.id].slice(0, 25) + "…" : bubbles[c.id]}</text>
                </g>
              ) : null}
            </g>
          );
        })}
        {damaged > 0 ? <rect x="0" y="0" width="100" height={height} fill="#7f1d1d" opacity={Math.min(0.35, damaged / 200)} pointerEvents="none" /> : null}
      </svg>
      {sel ? (
        <div className="absolute bottom-3 left-3 right-3 card-tight flex flex-wrap items-center gap-3 bg-ink/90 sm:right-auto sm:max-w-sm">
          <div className="min-w-0 flex-1">
            <div className="font-bold">{sel.name}</div>
            <div className="text-xs text-muted">{sel.activity}</div>
          </div>
          <Link href={`/ai/${sel.id}`} className="btn-ghost px-3 py-1">Profile</Link>
          {sel.status === "active" ? <form action={chatWith.bind(null, sel.id)}><button className="btn-primary px-3 py-1">Invite to chat</button></form> : null}
          <button onClick={() => setSelected(null)} className="text-muted" aria-label="Close">✕</button>
        </div>
      ) : null}
    </div>
  );
}
