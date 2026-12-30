import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import { PageHeader, Section } from "@/components/ui";
import { assignJob, endEmployment, quitMyJob, takeJob } from "@/lib/actions/government";
import { requireUniverse } from "@/lib/auth";
import { charMap } from "@/lib/data/common";
import { createClient } from "@/lib/supabase/server";
import GovTabs from "../GovTabs";

export const metadata = { title: "Jobs" };

export default async function Jobs() {
  const { userId, universeId } = await requireUniverse();
  const db = await createClient();
  const [{ data: jobs }, { data: emp }, { data: candidates }] = await Promise.all([
    db.from("jobs").select("*").eq("universe_id", universeId).order("is_government", { ascending: false }).order("title"),
    db.from("employment").select("id, job_id, character_id, user_id, assigned_by").eq("universe_id", universeId).eq("status", "active"),
    db.from("characters").select("id, name").eq("universe_id", universeId).eq("life_stage", "adult").eq("status", "active").order("name").limit(1000),
  ]);
  const names = await charMap(db, (emp ?? []).map((e) => e.character_id), "id, name");
  const employed = new Set((emp ?? []).map((e) => e.character_id));
  const unemployed = (candidates ?? []).filter((c) => !employed.has(c.id));
  const mine = (emp ?? []).find((e) => e.user_id === userId);
  return (
    <div className="space-y-6">
      <PageHeader title="Jobs" subtitle="Twelve professions keep AI City running. AIs find work on their own, and you can appoint, dismiss — or take a job yourself. Salaries are paid in fictional coins every 20 ticks." />
      <GovTabs current="jobs" />
      <Section title="Appoint an AI">
        <form action={assignJob} className="flex flex-wrap items-end gap-2">
          <div><label className="label" htmlFor="characterId">AI ({unemployed.length} without a job)</label>
            <select id="characterId" name="characterId" className="input" required>{(candidates ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{employed.has(c.id) ? " (employed — will switch)" : ""}</option>)}</select></div>
          <div><label className="label" htmlFor="jobId">Job</label>
            <select id="jobId" name="jobId" className="input" required>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</select></div>
          <SubmitButton>Appoint</SubmitButton>
        </form>
        <p className="mt-2 text-xs text-muted">Members of villainous organisations cannot join the police.</p>
      </Section>
      {mine ? <form action={quitMyJob} className="card-tight flex items-center justify-between"><span>You currently work as <b>{jobs?.find((j) => j.id === mine.job_id)?.title}</b>.</span><SubmitButton className="btn-ghost">Quit my job</SubmitButton></form> : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(jobs ?? []).map((j) => {
          const staff = (emp ?? []).filter((e) => e.job_id === j.id);
          return (
            <section key={j.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <div><h2 className="h2">{j.title}</h2><div className="text-xs text-muted">{j.is_government ? "🏛️ Government · " : ""}🪙 {j.salary}/payday · {staff.length}/{j.max_positions} filled</div></div>
                {mine?.job_id !== j.id && staff.length < j.max_positions ? <form action={takeJob.bind(null, j.id)}><SubmitButton className="btn-ghost">Take it</SubmitButton></form> : null}
              </div>
              <p className="my-2 text-sm text-muted">{j.description}</p>
              <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                {staff.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2">
                    {e.user_id ? <span>👑 You</span> : <Link className="link" href={`/ai/${e.character_id}`}>{names.get(e.character_id!)?.name ?? "…"}</Link>}
                    <span className="flex items-center gap-2 text-xs text-muted">{e.assigned_by}
                      {e.character_id ? <form action={endEmployment.bind(null, e.id)}><SubmitButton className="btn-ghost !px-2 !py-0.5 text-xs" confirm="End this employment?">End</SubmitButton></form> : null}</span>
                  </li>
                ))}
                {!staff.length ? <li className="text-muted">Nobody yet.</li> : null}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
