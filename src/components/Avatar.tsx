import type { Appearance, Outfit } from "@/lib/types";

type Props = {
  appearance: Appearance;
  outfit: Outfit;
  badge?: string | null;
  size?: number;
  idSeed: string;
  lifeStage?: "baby" | "child" | "adult";
  archived?: boolean;
  decorations?: string[]; // equipped avatar_decor item ids
  title?: string;
};

const DECOR_POS: Record<string, { emoji: string; x: number; y: number; s: number }> = {
  crown: { emoji: "👑", x: 50, y: 14, s: 22 },
  tophat: { emoji: "🎩", x: 50, y: 12, s: 26 },
  wizardhat: { emoji: "🧙", x: 50, y: 10, s: 24 },
  flowercrown: { emoji: "🌸", x: 50, y: 20, s: 16 },
  sunglasses: { emoji: "🕶️", x: 50, y: 47, s: 22 },
  headphones: { emoji: "🎧", x: 50, y: 36, s: 34 },
  scarf: { emoji: "🧣", x: 50, y: 78, s: 20 },
  bowtie: { emoji: "🎀", x: 50, y: 79, s: 14 },
  starpin: { emoji: "⭐", x: 34, y: 88, s: 10 },
};

function headPath(shape: Appearance["faceShape"]) {
  switch (shape) {
    case "square": return <rect x="29" y="26" width="42" height="44" rx="11" />;
    case "long": return <ellipse cx="50" cy="48" rx="19" ry="25" />;
    case "heart": return <path d="M50 72 C30 64 28 46 30 36 C32 26 42 24 50 30 C58 24 68 26 70 36 C72 46 70 64 50 72Z" />;
    case "oval": return <ellipse cx="50" cy="48" rx="21" ry="24" />;
    default: return <circle cx="50" cy="48" r="22" />;
  }
}

function hairBack(style: Appearance["hairStyle"], color: string) {
  switch (style) {
    case "long": return <path d="M27 44 C26 22 74 22 73 44 L75 80 L25 80Z" fill={color} />;
    case "braids": return <g fill={color}><rect x="24" y="44" width="8" height="34" rx="4" /><rect x="68" y="44" width="8" height="34" rx="4" /></g>;
    case "afro": return <circle cx="50" cy="40" r="31" fill={color} />;
    case "waves": return <path d="M27 46 C24 26 76 26 73 46 L74 64 C66 60 34 60 26 64Z" fill={color} />;
    case "ponytail": return <ellipse cx="74" cy="52" rx="7" ry="16" fill={color} />;
    default: return null;
  }
}

function hairFront(style: Appearance["hairStyle"], color: string) {
  switch (style) {
    case "bald": return null;
    case "mohawk": return <path d="M45 30 L50 8 L55 30Z M44 24 L56 24 L55 34 L45 34Z" fill={color} />;
    case "spiky": return <path d="M28 38 L32 20 L38 30 L43 15 L50 28 L56 14 L62 29 L68 19 L72 38 C64 30 36 30 28 38Z" fill={color} />;
    case "bun": return <g fill={color}><circle cx="50" cy="20" r="9" /><path d="M28 40 C30 22 70 22 72 40 C62 32 38 32 28 40Z" /></g>;
    case "bob": return <path d="M26 54 C22 24 78 24 74 54 L70 54 C70 38 60 32 50 32 C40 32 30 38 30 54Z" fill={color} />;
    case "curly": return <g fill={color}>{[30, 38, 46, 54, 62, 70].map((x, i) => <circle key={i} cx={x} cy={i % 2 ? 28 : 31} r="7" />)}</g>;
    case "afro": return <path d="M28 40 C30 24 70 24 72 40 C62 33 38 33 28 40Z" fill={color} />;
    default: return <path d="M28 40 C30 22 70 22 72 40 C64 34 52 30 40 34 C34 36 30 38 28 40Z" fill={color} />;
  }
}

function eyes(shape: Appearance["eyeShape"], color: string) {
  const L = 41, R = 59, Y = 47;
  switch (shape) {
    case "visor": return <rect x="34" y="42" width="32" height="9" rx="4.5" fill="#22d3ee" stroke="#0e7490" strokeWidth="1.5" />;
    case "sleepy": return <g stroke="#1f2937" strokeWidth="2" fill="none" strokeLinecap="round"><path d={`M${L - 4} ${Y} q4 3 8 0`} /><path d={`M${R - 4} ${Y} q4 3 8 0`} /></g>;
    case "almond": return <g fill={color}><ellipse cx={L} cy={Y} rx="4" ry="2.5" /><ellipse cx={R} cy={Y} rx="4" ry="2.5" /></g>;
    case "wide": return <g><circle cx={L} cy={Y} r="4.5" fill="#fff" /><circle cx={R} cy={Y} r="4.5" fill="#fff" /><circle cx={L} cy={Y} r="2.4" fill={color} /><circle cx={R} cy={Y} r="2.4" fill={color} /></g>;
    case "sparkle": return <g><circle cx={L} cy={Y} r="3.4" fill={color} /><circle cx={R} cy={Y} r="3.4" fill={color} /><circle cx={L + 1.2} cy={Y - 1.2} r="1.1" fill="#fff" /><circle cx={R + 1.2} cy={Y - 1.2} r="1.1" fill="#fff" /></g>;
    default: return <g fill={color}><circle cx={L} cy={Y} r="3" /><circle cx={R} cy={Y} r="3" /></g>;
  }
}

function brows(kind: Appearance["brows"], color: string) {
  const p = { flat: ["M36 40 h9", "M55 40 h9"], arched: ["M36 41 q4.5 -4 9 0", "M55 41 q4.5 -4 9 0"], angry: ["M36 38 l9 3", "M64 38 l-9 3"], worried: ["M36 41 l9 -3", "M64 41 l-9 -3"], thick: ["M35 40 h11", "M54 40 h11"] }[kind];
  return <g stroke={color} strokeWidth={kind === "thick" ? 3 : 2} strokeLinecap="round" fill="none">{p.map((d) => <path key={d} d={d} />)}</g>;
}

function mouth(kind: Appearance["mouth"]) {
  const s = { stroke: "#7f1d1d", strokeWidth: 2, fill: "none", strokeLinecap: "round" as const };
  switch (kind) {
    case "grin": return <path d="M41 58 q9 9 18 0 Z" fill="#7f1d1d" />;
    case "smirk": return <path d="M43 59 q6 3 13 -2" {...s} />;
    case "neutral": return <path d="M44 59 h12" {...s} />;
    case "open": return <ellipse cx="50" cy="59" rx="4" ry="3.2" fill="#7f1d1d" />;
    case "pout": return <ellipse cx="50" cy="59" rx="3" ry="2" fill="#be185d" />;
    default: return <path d="M42 57 q8 7 16 0" {...s} />;
  }
}

function patternDefs(id: string, o: Outfit) {
  const c = o.secondary;
  switch (o.pattern) {
    case "stripes": return <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill={o.primary} /><rect width="8" height="3" fill={c} opacity=".7" /></pattern>;
    case "dots": return <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill={o.primary} /><circle cx="4" cy="4" r="1.6" fill={c} /></pattern>;
    case "zigzag": return <pattern id={id} width="10" height="6" patternUnits="userSpaceOnUse"><rect width="10" height="6" fill={o.primary} /><path d="M0 5 L5 1 L10 5" stroke={c} strokeWidth="1.4" fill="none" /></pattern>;
    case "stars": return <pattern id={id} width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill={o.primary} /><text x="2" y="10" fontSize="8" fill={c}>★</text></pattern>;
    default: return <pattern id={id} width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill={o.primary} /></pattern>;
  }
}

function body(o: Outfit, fill: string) {
  switch (o.style) {
    case "suit": return <g><path d="M14 100 C16 78 32 72 50 72 C68 72 84 78 86 100Z" fill={fill} /><path d="M44 72 L50 92 L56 72Z" fill="#f8fafc" /><path d="M48 76 L50 90 L52 76Z" fill={o.secondary} /></g>;
    case "dress": return <path d="M18 100 C22 80 34 72 50 72 C66 72 78 80 82 100Z M38 74 Q50 84 62 74" fill={fill} />;
    case "hoodie": return <g><path d="M14 100 C16 76 30 70 50 70 C70 70 84 76 86 100Z" fill={fill} /><path d="M36 72 Q50 86 64 72" stroke={o.secondary} strokeWidth="3" fill="none" /></g>;
    case "robe": return <g><path d="M12 100 C14 76 30 70 50 70 C70 70 86 76 88 100Z" fill={fill} /><path d="M50 72 V100" stroke={o.secondary} strokeWidth="3" /></g>;
    case "armor": return <g><path d="M14 100 C16 76 30 70 50 70 C70 70 84 76 86 100Z" fill={fill} /><path d="M24 80 h52 M22 90 h56" stroke={o.secondary} strokeWidth="2.5" /></g>;
    case "cape": return <g><path d="M8 100 C10 70 30 66 50 68 C70 66 90 70 92 100Z" fill={o.secondary} /><path d="M22 100 C24 80 34 74 50 74 C66 74 76 80 78 100Z" fill={fill} /></g>;
    case "overalls": return <g><path d="M14 100 C16 78 32 72 50 72 C68 72 84 78 86 100Z" fill={o.secondary} /><rect x="34" y="82" width="32" height="18" fill={fill} /><path d="M36 82 L32 72 M64 82 L68 72" stroke={fill} strokeWidth="4" /></g>;
    case "lab_coat": return <g><path d="M14 100 C16 78 32 72 50 72 C68 72 84 78 86 100Z" fill="#f8fafc" /><path d="M42 72 L50 100 L58 72Z" fill={fill} /></g>;
    case "jumpsuit": return <g><path d="M14 100 C16 76 30 70 50 70 C70 70 84 76 86 100Z" fill={fill} /><path d="M50 74 V100" stroke="#7c2d12" strokeWidth="1.5" /></g>;
    default: return <path d="M14 100 C16 78 32 72 50 72 C68 72 84 78 86 100Z" fill={fill} />;
  }
}

function feature(kind: Appearance["feature"], hair: string) {
  switch (kind) {
    case "antenna": return <g><path d="M50 26 V12" stroke="#64748b" strokeWidth="2" /><circle cx="50" cy="10" r="3.5" fill="#f43f5e" /></g>;
    case "earring": return <circle cx="28" cy="56" r="2.4" fill="#facc15" />;
    case "scar": return <path d="M60 52 l5 6" stroke="#9f1239" strokeWidth="1.5" />;
    case "beauty_mark": return <circle cx="60" cy="56" r="1.2" fill="#3f1d0b" />;
    case "bandana": return <path d="M28 34 C36 26 64 26 72 34 L72 38 C62 34 38 34 28 38Z" fill="#dc2626" />;
    case "headband": return <path d="M28 36 C36 30 64 30 72 36" stroke="#22c55e" strokeWidth="3.5" fill="none" />;
    case "horns": return <g fill={hair === "#1f1a17" ? "#7f1d1d" : "#1f2937"}><path d="M33 30 L28 14 L40 27Z" /><path d="M67 30 L72 14 L60 27Z" /></g>;
    default: return null;
  }
}

/** Procedural portrait. Face (appearance) and outfit are independent layers. */
export default function Avatar({ appearance: a, outfit, badge, size = 96, idSeed, lifeStage = "adult", archived, decorations = [], title }: Props) {
  const pid = `pat-${idSeed.replace(/[^a-z0-9]/gi, "").slice(0, 12)}`;
  const prison = outfit.label === "prison";
  const scale = lifeStage === "baby" ? 0.78 : lifeStage === "child" ? 0.88 : 1;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={title ?? "AI portrait"}
      style={archived ? { filter: "grayscale(1)", opacity: 0.7 } : undefined}>
      {title ? <title>{title}</title> : null}
      <defs>
        {patternDefs(pid, prison ? { ...outfit, pattern: "stripes" } : outfit)}
        <clipPath id={`${pid}-c`}><circle cx="50" cy="50" r="50" /></clipPath>
      </defs>
      <g clipPath={`url(#${pid}-c)`}>
        <rect width="100" height="100" fill={a.background} />
        <g transform={`translate(${50 - 50 * scale} ${100 - 100 * scale}) scale(${scale})`}>
          {hairBack(a.hairStyle, a.hairColor)}
          {body(outfit, `url(#${pid})`)}
          <rect x="44" y="62" width="12" height="12" fill={a.skin} />
          <g fill={a.skin}>{headPath(a.faceShape)}</g>
          {hairFront(a.hairStyle, a.hairColor)}
          {brows(a.brows, a.hairColor === "#e8e8e8" ? "#9ca3af" : a.hairColor)}
          {eyes(a.eyeShape, a.eyeColor)}
          {a.cheeks ? <g fill="#fb7185" opacity=".35"><circle cx="36" cy="55" r="4" /><circle cx="64" cy="55" r="4" /></g> : null}
          {a.freckles ? <g fill="#92400e" opacity=".55">{[[37, 52], [40, 54], [60, 54], [63, 52]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r=".9" />)}</g> : null}
          {mouth(a.mouth)}
          {a.glasses !== "none" ? (
            <g stroke="#111827" strokeWidth="1.6" fill="rgba(255,255,255,.15)">
              {a.glasses === "square" ? <><rect x="34" y="42" width="13" height="10" rx="2" /><rect x="53" y="42" width="13" height="10" rx="2" /></>
                : a.glasses === "star" ? <><text x="33" y="52" fontSize="14" fill="#facc15" stroke="none">★</text><text x="53" y="52" fontSize="14" fill="#facc15" stroke="none">★</text></>
                : <><circle cx="41" cy="47" r="6" /><circle cx="59" cy="47" r="6" /></>}
              <path d="M47 47 h6" />
            </g>
          ) : null}
          {feature(a.feature, a.hairColor)}
          {prison && badge ? (
            <g>
              <rect x="56" y="80" width="24" height="11" rx="2" fill="#f8fafc" stroke="#111827" strokeWidth="1" />
              <text x="68" y="88" fontSize="6.5" textAnchor="middle" fontFamily="monospace" fill="#111827">{badge}</text>
            </g>
          ) : null}
          {decorations.map((d) => {
            const p = DECOR_POS[d];
            return p ? <text key={d} x={p.x} y={p.y} fontSize={p.s} textAnchor="middle" dominantBaseline="middle">{p.emoji}</text> : null;
          })}
        </g>
      </g>
    </svg>
  );
}
