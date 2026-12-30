import { ACTIVITY_ICON } from "@/lib/data/common";
import { timeAgo } from "./ui";

export type Activity = { id: number; kind: string; summary: string; created_at: string; tick: number };

export default function ActivityFeed({ items }: { items: Activity[] }) {
  if (!items.length) return <p className="text-sm text-muted">The city is quiet… for now.</p>;
  return (
    <ul className="space-y-2">
      {items.map((a) => (
        <li key={a.id} className="pop flex gap-3 rounded-xl border border-line/60 bg-ink/40 p-2.5 text-sm">
          <span className="text-lg leading-none">{ACTIVITY_ICON[a.kind] ?? "•"}</span>
          <div className="min-w-0 flex-1">
            <p>{a.summary}</p>
            <p className="mt-0.5 text-xs text-muted">Tick {a.tick} · {timeAgo(a.created_at)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
