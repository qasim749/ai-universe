"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUniverse } from "@/lib/auth";
import { liveRng } from "@/lib/rng";
import { logActivity } from "@/lib/sim/db";
import { admin } from "@/lib/supabase/admin";
import { assertInUniverse, int, str, uuid } from "./guard";

async function tickOf(universeId: string) {
  const { data } = await admin().from("universes").select("tick_count").eq("id", universeId).single();
  return Number(data?.tick_count ?? 0);
}

// ---------------------------------------------------------------------------
// Employment
// ---------------------------------------------------------------------------
export async function assignJob(fd: FormData) {
  const { universeId } = await requireUniverse();
  const characterId = str(fd, "characterId");
  const jobId = str(fd, "jobId");
  await assertInUniverse("characters", [characterId], universeId);
  await assertInUniverse("jobs", [jobId], universeId);
  const db = admin();
  const { data: c } = await db.from("characters").select("name, life_stage, status").eq("id", characterId).single();
  if (!c || c.life_stage !== "adult" || c.status !== "active") throw new Error("Only active adult AIs can be employed.");
  const { data: job } = await db.from("jobs").select("title, kind, max_positions").eq("id", jobId).single();
  const { count } = await db.from("employment").select("id", { count: "exact", head: true }).eq("job_id", jobId).eq("status", "active");
  if ((count ?? 0) >= (job?.max_positions ?? 0)) throw new Error(`All ${job?.title} positions are filled.`);
  if (job?.kind === "police_officer") {
    const { count: inOrg } = await db.from("org_memberships").select("id", { count: "exact", head: true }).eq("character_id", characterId).eq("status", "active");
    if (inOrg) throw new Error("Members of villainous organisations can't join the police.");
  }
  await db.from("employment").update({ status: "ended", ended_at: new Date().toISOString() }).eq("character_id", characterId).eq("status", "active");
  const { error } = await db.from("employment").insert({ universe_id: universeId, job_id: jobId, character_id: characterId, assigned_by: "landlord" });
  if (error) throw new Error(error.message);
  await logActivity(db, universeId, await tickOf(universeId), "job", `The landlord appointed ${c.name} as ${job?.title}.`, [characterId]);
  revalidatePath("/government/jobs");
}

export async function endEmployment(employmentId: string) {
  const { universeId } = await requireUniverse();
  await admin().from("employment").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", employmentId).eq("universe_id", universeId);
  revalidatePath("/government/jobs");
}

/** The landlord takes a job themselves. */
export async function takeJob(jobId: string) {
  const { userId, universeId } = await requireUniverse();
  await assertInUniverse("jobs", [jobId], universeId);
  const db = admin();
  await db.from("employment").update({ status: "ended", ended_at: new Date().toISOString() }).eq("user_id", userId).eq("status", "active");
  const { data: job } = await db.from("jobs").select("title").eq("id", jobId).single();
  await db.from("employment").insert({ universe_id: universeId, job_id: jobId, user_id: userId, assigned_by: "self" });
  await db.from("profiles").update({ job_title: job?.title ?? null }).eq("id", userId);
  revalidatePath("/government/jobs");
}

export async function quitMyJob() {
  const { userId } = await requireUniverse();
  const db = admin();
  await db.from("employment").update({ status: "ended", ended_at: new Date().toISOString() }).eq("user_id", userId).eq("status", "active");
  await db.from("profiles").update({ job_title: null }).eq("id", userId);
  revalidatePath("/government/jobs");
}

// ---------------------------------------------------------------------------
// Council decisions — the AI council votes, the landlord has the final say
// ---------------------------------------------------------------------------
export async function proposeDecision(fd: FormData) {
  const { universeId } = await requireUniverse();
  const d = z.object({ title: z.string().min(3).max(100), description: z.string().min(3).max(600), kind: z.enum(["policy", "budget", "law", "response", "appointment"]) })
    .parse({ title: str(fd, "title", 100), description: str(fd, "description", 600), kind: str(fd, "kind") || "policy" });
  const db = admin();
  const { data: council } = await db.from("employment").select("character_id, jobs!inner(is_government, kind)").eq("universe_id", universeId).eq("status", "active").eq("jobs.is_government", true).not("character_id", "is", null);
  const ids = (council ?? []).map((c) => c.character_id as string);
  const { data: members } = ids.length ? await db.from("characters").select("personality, is_villainous").in("id", ids) : { data: [] };
  const rng = liveRng();
  let yes = 0, no = 0;
  for (const m of members ?? []) {
    const p = m.personality as { kindness: number; ambition: number };
    const lean = d.kind === "budget" ? p.ambition : p.kindness;
    if (rng.next() * 100 < lean - (m.is_villainous ? 20 : 0) + 10) yes++; else no++;
  }
  await db.from("government_decisions").insert({ universe_id: universeId, ...d, votes_for: yes, votes_against: no });
  await logActivity(db, universeId, await tickOf(universeId), "government", `Council vote on "${d.title}": ${yes} for, ${no} against. Awaiting the landlord's decision.`);
  revalidatePath("/government");
}

export async function decide(decisionId: string, approve: boolean) {
  const { universeId } = await requireUniverse();
  const db = admin();
  const { data } = await db.from("government_decisions").update({ status: approve ? "approved" : "rejected", decided_at: new Date().toISOString() })
    .eq("id", decisionId).eq("universe_id", universeId).eq("status", "proposed").select("title").maybeSingle();
  if (data) await logActivity(db, universeId, await tickOf(universeId), "government", `The landlord ${approve ? "signed" : "vetoed"} "${data.title}".`);
  revalidatePath("/government");
}

// ---------------------------------------------------------------------------
// City projects (builders carry them out during the simulation)
// ---------------------------------------------------------------------------
export async function createProject(fd: FormData) {
  const { userId, universeId } = await requireUniverse();
  const p = z.object({
    title: z.string().min(3).max(80), kind: z.enum(["road", "park", "public_space", "housing", "repair", "new_neighbourhood"]),
    neighbourhoodId: z.string().regex(uuid).nullable(), budget: z.number().int().min(0).max(10000),
  }).parse({ title: str(fd, "title", 80), kind: str(fd, "kind"), neighbourhoodId: str(fd, "neighbourhoodId") || null, budget: int(fd, "budget", 0, 10000, 0) });
  if (p.kind !== "new_neighbourhood" && !p.neighbourhoodId) throw new Error("Choose a neighbourhood for this project.");
  if (p.neighbourhoodId) await assertInUniverse("neighbourhoods", [p.neighbourhoodId], universeId);
  const db = admin();
  if (p.budget > 0) {
    const pay = await db.rpc("apply_coins", { p_universe: universeId, p_character: null, p_user: userId, p_amount: -p.budget, p_kind: "project_funding", p_reason: `Project: ${p.title}`, p_ref: null });
    if (pay.error) throw new Error("Not enough coins for that budget.");
  }
  await db.from("city_projects").insert({ universe_id: universeId, title: p.title, kind: p.kind, neighbourhood_id: p.kind === "new_neighbourhood" ? null : p.neighbourhoodId, budget: p.budget, proposed_by_user: true, progress: Math.min(40, Math.floor(p.budget / 25)) });
  await logActivity(db, universeId, await tickOf(universeId), "construction", `The landlord commissioned "${p.title}". Builder AIs will pick it up.`, [], p.neighbourhoodId);
  revalidatePath("/city/builders");
}

// ---------------------------------------------------------------------------
// Takeover responses (fictional, reversible game mechanics)
// ---------------------------------------------------------------------------
export async function respondToTakeover(takeoverId: string, action: "police" | "negotiate" | "repair") {
  const { userId, universeId } = await requireUniverse();
  await assertInUniverse("takeovers", [takeoverId], universeId);
  const db = admin();
  const { data: t } = await db.from("takeovers").select("status, damage, neighbourhood_id, police_deployed, log").eq("id", takeoverId).single();
  if (!t || ["restored", "repelled"].includes(t.status)) return;
  const tick = await tickOf(universeId);
  const log = [...((t.log as string[]) ?? [])];
  if (action === "police") {
    const { data: cops } = await db.from("employment").select("character_id, jobs!inner(kind)").eq("universe_id", universeId).eq("status", "active").eq("jobs.kind", "police_officer").limit(4);
    const squad = (cops ?? []).map((c) => c.character_id as string).filter(Boolean);
    if (squad.length) await db.from("police_assignments").insert(squad.map((o) => ({ universe_id: universeId, officer_id: o, takeover_id: takeoverId, duty: "takeover_response" })));
    log.push(`Tick ${tick}: The landlord deployed ${squad.length} more officers.`);
    await db.from("takeovers").update({ status: t.status === "occupied" ? "police_response" : t.status, police_deployed: t.police_deployed + squad.length, government_response: "Landlord-ordered police response.", log }).eq("id", takeoverId);
  } else if (action === "negotiate") {
    log.push(`Tick ${tick}: The landlord led negotiations personally — the organisation agreed to withdraw.`);
    await db.from("takeovers").update({ status: "restoring", log }).eq("id", takeoverId);
    await db.from("neighbourhoods").update({ status: "restoring", controlled_by_org: null }).eq("id", t.neighbourhood_id);
  } else {
    const pay = await db.rpc("apply_coins", { p_universe: universeId, p_character: null, p_user: userId, p_amount: -150, p_kind: "project_funding", p_reason: "Emergency repairs", p_ref: takeoverId });
    if (pay.error) throw new Error("Repairs cost 150 coins.");
    const damage = Math.max(0, t.damage - 30);
    log.push(`Tick ${tick}: Landlord-funded repair crews reduced damage to ${damage}%.`);
    await db.from("takeovers").update({ damage, log, ...(damage === 0 && t.status === "restoring" ? { status: "restored", resolved_tick: tick } : {}) }).eq("id", takeoverId);
    await db.from("neighbourhoods").update({ damage, ...(damage === 0 && t.status === "restoring" ? { status: "normal" } : {}) }).eq("id", t.neighbourhood_id);
  }
  await logActivity(db, universeId, tick, "takeover", log[log.length - 1].replace(/^Tick \d+: /, ""), [], t.neighbourhood_id);
  revalidatePath("/government/takeovers");
}

// ---------------------------------------------------------------------------
// Prison administration
// ---------------------------------------------------------------------------
export async function respondToComplaint(complaintId: string, fd: FormData) {
  const { universeId } = await requireUniverse();
  const response = str(fd, "response", 300) || "Noted by the warden.";
  const status = str(fd, "status") === "dismissed" ? "dismissed" : "resolved";
  await admin().from("prison_complaints").update({ response, status }).eq("id", complaintId).eq("universe_id", universeId);
  revalidatePath("/government/prison");
}

/** Negotiated early release with conditions. */
export async function grantEarlyRelease(recordId: string, fd: FormData) {
  const { universeId } = await requireUniverse();
  const db = admin();
  const conditions = str(fd, "conditions", 200) || "Good behaviour and weekly check-ins with an officer.";
  const tick = await tickOf(universeId);
  const { data: r } = await db.from("prison_records").select("character_id, history, sentence_id, status, characters(name), sentences(kind)").eq("id", recordId).eq("universe_id", universeId).single();
  if (!r || r.status !== "incarcerated") return;
  if ((r.sentences as unknown as { kind: string } | null)?.kind === "death") throw new Error("A death sentence can only be changed through an appeal.");
  await db.from("prison_records").update({ release_tick: tick + 1, release_conditions: `Early release: ${conditions}`, history: [...((r.history as string[]) ?? []), `Tick ${tick}: Early release negotiated with the landlord.`] }).eq("id", recordId);
  await logActivity(db, universeId, tick, "prison", `The landlord negotiated an early release for ${(r.characters as unknown as { name: string }).name}: ${conditions}`, [r.character_id]);
  revalidatePath("/government/prison");
}
