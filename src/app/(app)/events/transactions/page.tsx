import Link from "next/link";
import { Empty, PageHeader, TabLinks, timeAgo } from "@/components/ui";
import { requireUniverse } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Transactions" };

export default async function Transactions({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const { who = "me" } = await searchParams;
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  let q = db.from("coin_transactions").select("id, amount, balance_after, kind, reason, created_at, character_id, characters(name)").eq("universe_id", universeId).order("created_at", { ascending: false }).limit(150);
  q = who === "me" ? q.eq("user_id", userId) : q.not("character_id", "is", null);
  const { data: tx } = await q;
  return (
    <div>
      <PageHeader eyebrow={<Link href="/events" className="hover:underline">← Events</Link>} title="Transaction history" subtitle="Every fictional coin movement: prizes, salaries, purchases, fines and project funding." />
      <TabLinks current={who} tabs={[{ key: "me", label: "My wallet", href: "/events/transactions" }, { key: "ai", label: "AI wallets", href: "/events/transactions?who=ai" }]} />
      {!tx?.length ? <Empty>No transactions yet.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted"><tr><th className="p-3">When</th>{who === "ai" ? <th className="p-3">AI</th> : null}<th className="p-3">Type</th><th className="p-3">Reason</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">Balance</th></tr></thead>
            <tbody>
              {tx.map((t) => (
                <tr key={t.id} className="border-t border-line">
                  <td className="p-3 text-muted">{timeAgo(t.created_at)}</td>
                  {who === "ai" ? <td className="p-3"><Link className="link" href={`/ai/${t.character_id}`}>{(t.characters as unknown as { name: string } | null)?.name}</Link></td> : null}
                  <td className="p-3">{t.kind.replace("_", " ")}</td><td className="p-3">{t.reason}</td>
                  <td className={`p-3 text-right font-bold ${t.amount >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{t.amount >= 0 ? "+" : ""}{t.amount}</td>
                  <td className="p-3 text-right">{t.balance_after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
