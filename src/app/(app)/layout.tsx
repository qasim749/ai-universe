import Nav from "@/components/Nav";
import SimulationPulse from "@/components/SimulationPulse";
import { requireUniverse } from "@/lib/auth";
import { setPaused } from "@/lib/actions/account";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId, universeId } = await requireUniverse();
  const supabase = await createClient();
  const [{ data: profile }, { data: uni }, { data: settings }] = await Promise.all([
    supabase.from("profiles").select("display_name, coins").eq("id", userId).single(),
    supabase.from("universes").select("tick_count").eq("id", universeId).single(),
    supabase.from("ai_settings").select("paused").eq("universe_id", universeId).single(),
  ]);
  return (
    <>
      <Nav coins={profile?.coins ?? 0} name={profile?.display_name ?? "Landlord"} tick={Number(uni?.tick_count ?? 0)} />
      {settings?.paused ? (
        <div className="border-b border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-center text-sm text-yellow-100">
          The simulation is paused.{" "}
          <form action={setPaused.bind(null, false)} className="inline"><button className="font-bold underline">Resume</button></form>
        </div>
      ) : null}
      <SimulationPulse />
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      <footer className="mx-auto max-w-7xl px-4 pb-8 pt-4 text-xs text-muted">
        AI Universe is fiction. AI characters&apos; emotions are generated character behaviour, not genuine feelings. Coins are fictional and can&apos;t be exchanged for real money.
      </footer>
    </>
  );
}
