import Link from "next/link";
import Avatar from "./Avatar";
import { Badge } from "./ui";
import type { CardChar } from "@/lib/data/common";

export default function CharacterCard({ c, hood }: { c: CardChar; hood?: string }) {
  return (
    <Link href={`/ai/${c.id}`} className="card-tight group flex items-center gap-3 transition hover:border-violet-400">
      <Avatar appearance={c.appearance} outfit={c.outfit} badge={c.prisoner_badge} idSeed={c.id} size={56} lifeStage={c.life_stage} archived={c.status === "deceased"} title={c.name} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-bold group-hover:text-white">{c.name}</span>
          {c.is_founder ? <span title="Founding AI" className="text-xs">✦</span> : null}
        </div>
        <div className="truncate text-xs text-muted">{c.status === "deceased" ? "Archived" : c.activity}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          <Badge kind={c.category_id}>{c.category_id}</Badge>
          {c.is_villainous ? <Badge kind="villainous">villainous</Badge> : null}
          {c.legal_status === "convicted" ? <Badge kind="convicted">guilty</Badge> : null}
          {c.status !== "active" ? <Badge kind={c.status} /> : null}
          {c.life_stage !== "adult" ? <span className="chip">{c.life_stage}</span> : null}
          {hood ? <span className="chip">{hood}</span> : null}
        </div>
      </div>
    </Link>
  );
}
