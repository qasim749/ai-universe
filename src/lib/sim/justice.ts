import "server-only";
import { must } from "./db";
import { activeAdults, officers, restoreLegalStatus, setPendingLegalStatus, type SimChar, type TickCtx } from "./context";

const CHARGES = [
  "orchestrating a fictional scheme to rename every street after themselves",
  "running an unlicensed midnight parade",
  "plotting to take over the city fountain (fictional)",
  "releasing a flock of confetti pigeons in the council chamber",
  "hiding every umbrella in the neighbourhood on a rainy day",
  "forging invitations to the mayor's garden party",
  "staging a dramatic fictional heist of the bakery's secret recipe",
  "recruiting neighbours with misleading flyers",
];
const EVIDENCE = [
  "A trail of glitter leading to the accused's front door.", "Security-camera stills from the plaza (fictional).", "A suspiciously detailed plan sketched on a napkin.",
  "Multiple witness statements.", "A recruitment flyer signed by the accused.", "Paw prints from the accused's pet at the scene.", "An overheard monologue.",
];
const DEFENCES = [
  "It was performance art, Your Honour.", "I was at home all evening — ask my houseplants.", "A misunderstanding blown out of proportion!",
  "I have done nothing the city didn't secretly enjoy.", "I accept responsibility and ask for leniency.", "My accuser is a known rival!",
];
const WORK_DUTIES = ["gardening", "building", "cooking", "cleaning", "city projects", "shop assistance"];

type Investigation = { id: string; report_id: string; accused_id: string; lead_officer_id: string | null; status: string; evidence_strength: number; opened_tick: number };
type Case = { id: string; accused_id: string; investigation_id: string | null; status: string; hearing_tick: number; charge: string };

/** AIs report villainous behaviour; a report only opens an investigation. */
export async function reports(ctx: TickCtx) {
  const { db, rng, universeId, tick } = ctx;
  if (rng.chance(0.05)) {
    const villains = ctx.chars.filter((c) => c.is_villainous && c.status === "active");
    const pool = villains.length && rng.chance(0.8) ? villains : activeAdults(ctx);
    const accused = rng.pick(pool);
    const reporter = rng.pick(activeAdults(ctx).filter((c) => c.id !== accused?.id && !c.is_villainous));
    if (accused && reporter) {
      const { count } = await db.from("reports").select("id", { count: "exact", head: true }).eq("accused_id", accused.id).in("status", ["filed", "investigating", "referred_to_court"]);
      if ((count ?? 0) === 0) {
        await db.from("reports").insert({ universe_id: universeId, reporter_character_id: reporter.id, accused_id: accused.id, description: `${reporter.name} reported ${accused.name} for ${rng.pick(CHARGES)}.`, created_tick: tick });
        await setPendingLegalStatus(ctx, accused.id, "reported");
        await ctx.log("report", `${reporter.name} reported ${accused.name} to the authorities. An investigation will follow — this is not a conviction.`, [reporter.id, accused.id], accused.neighbourhood_id);
      }
    }
  }
  // Filed reports → investigations led by a police officer.
  const filed = must(await db.from("reports").select("id, accused_id, description").eq("universe_id", universeId).eq("status", "filed").limit(5), "filed") as { id: string; accused_id: string; description: string }[];
  const cops = officers(ctx);
  for (const r of filed) {
    const lead = rng.pick(cops.filter((c) => c.id !== r.accused_id));
    if (!lead) break;
    const inv = must(await db.from("investigations").insert({ universe_id: universeId, report_id: r.id, accused_id: r.accused_id, lead_officer_id: lead.id, opened_tick: tick }).select("id").single(), "investigation") as { id: string };
    await db.from("reports").update({ status: "investigating" }).eq("id", r.id);
    await db.from("police_assignments").insert({ universe_id: universeId, officer_id: lead.id, investigation_id: inv.id, guarded_character_id: null, duty: "investigation" });
    await setPendingLegalStatus(ctx, r.accused_id, "under_investigation");
    await ctx.log("investigation", `Officer ${lead.name} opened an investigation into ${ctx.byId.get(r.accused_id)?.name}.`, [lead.id, r.accused_id]);
  }
}

export async function investigations(ctx: TickCtx) {
  const { db, rng, universeId, tick } = ctx;
  const open = must(await db.from("investigations").select("*").eq("universe_id", universeId).eq("status", "open").limit(10), "open inv") as Investigation[];
  for (const inv of open) {
    const accused = ctx.byId.get(inv.accused_id);
    let strength = inv.evidence_strength;
    if (rng.chance(0.6)) {
      const s = rng.int(5, accused?.is_villainous ? 30 : 15);
      strength = Math.min(100, strength + s);
      await db.from("evidence").insert({ universe_id: universeId, investigation_id: inv.id, description: rng.pick(EVIDENCE), strength: s, collected_by: inv.lead_officer_id });
      await db.from("investigations").update({ evidence_strength: strength }).eq("id", inv.id);
    }
    const age = tick - inv.opened_tick;
    if (age >= 4 && strength >= 50) {
      const report = must(await db.from("reports").select("description").eq("id", inv.report_id).single(), "report") as { description: string };
      const charge = report.description.replace(/^.*? for /, "").replace(/\.$/, "") || rng.pick(CHARGES);
      await db.from("court_cases").insert({ universe_id: universeId, investigation_id: inv.id, accused_id: inv.accused_id, charge, hearing_tick: tick + 3, prosecution: `Evidence strength ${strength}/100 gathered by the investigating officer.` });
      await db.from("investigations").update({ status: "referred", closed_tick: tick, findings: "Sufficient evidence for a court hearing." }).eq("id", inv.id);
      await db.from("reports").update({ status: "referred_to_court" }).eq("id", inv.report_id);
      await db.from("police_assignments").update({ status: "ended", ended_at: new Date().toISOString() }).eq("investigation_id", inv.id);
      await setPendingLegalStatus(ctx, inv.accused_id, "on_trial");
      await ctx.log("court", `${accused?.name ?? "An AI"} will face a court hearing. They remain legally innocent unless the court finds otherwise.`, [inv.accused_id]);
    } else if (age >= 9) {
      await db.from("investigations").update({ status: "closed_no_case", closed_tick: tick, findings: "Insufficient evidence." }).eq("id", inv.id);
      await db.from("reports").update({ status: "dismissed" }).eq("id", inv.report_id);
      await db.from("police_assignments").update({ status: "ended", ended_at: new Date().toISOString() }).eq("investigation_id", inv.id);
      await restoreLegalStatus(ctx, inv.accused_id);
      await ctx.log("investigation", `The investigation into ${accused?.name} closed with no case to answer.`, [inv.accused_id]);
    }
  }
}

/** Hearings, defences, witnesses, verdicts and sentencing. */
export async function court(ctx: TickCtx) {
  const { db, rng, universeId, tick } = ctx;
  const cases = must(await db.from("court_cases").select("id, accused_id, investigation_id, status, hearing_tick, charge").eq("universe_id", universeId).in("status", ["scheduled", "hearing", "deliberation"]).limit(10), "cases") as Case[];
  for (const cs of cases) {
    const accused = ctx.byId.get(cs.accused_id);
    if (!accused) continue;
    if (cs.status === "scheduled" && tick >= cs.hearing_tick) {
      const pool = activeAdults(ctx).filter((c) => c.id !== accused.id && c.neighbourhood_id === accused.neighbourhood_id);
      const ws = rng.pickN(pool, 3);
      if (ws.length) {
        await db.from("witnesses").insert(ws.map((w, i) => ({
          universe_id: universeId, case_id: cs.id, character_id: w.id, side: i === 2 ? "defence" : "prosecution",
          testimony: i === 2 ? `${accused.name} has always been kind to me.` : rng.pick([`I saw ${accused.name} near the scene.`, `${accused.name} talked about it openly.`, "I can't be completely sure what I saw."]),
        })));
      }
      await db.from("court_cases").update({ status: "hearing", defence: rng.pick(DEFENCES) }).eq("id", cs.id);
      const inUniform = accused.status === "imprisoned" ? " (appearing in prison uniform)" : "";
      await ctx.log("court", `${accused.name} appeared in court${inUniform} to answer the charge of ${cs.charge}.`, [accused.id, ...ws.map((w) => w.id)]);
    } else if (cs.status === "hearing") {
      await db.from("court_cases").update({ status: "deliberation" }).eq("id", cs.id);
    } else if (cs.status === "deliberation") {
      const inv = cs.investigation_id ? (must(await db.from("investigations").select("evidence_strength, report_id").eq("id", cs.investigation_id).single(), "inv") as { evidence_strength: number; report_id: string }) : { evidence_strength: 60, report_id: null };
      const guilty = rng.chance(Math.min(0.92, inv.evidence_strength / 110));
      const verdict = must(await db.from("verdicts").insert({
        universe_id: universeId, case_id: cs.id, accused_id: cs.accused_id, outcome: guilty ? "guilty" : "not_guilty", decided_tick: tick,
        reasoning: guilty ? `The court found the evidence (${inv.evidence_strength}/100) and testimony convincing.` : "The evidence did not meet the required standard.",
      }).select("id").single(), "verdict") as { id: string };
      await db.from("court_cases").update({ status: "decided" }).eq("id", cs.id);
      if (!guilty) {
        await ctx.log("court", `${accused.name} was found NOT guilty of ${cs.charge}.`, [accused.id]);
        continue;
      }
      await sentence(ctx, accused, cs, verdict.id, inv.evidence_strength, inv.report_id);
    }
  }
}

async function sentence(ctx: TickCtx, accused: SimChar, cs: Case, verdictId: string, strength: number, reportId: string | null) {
  const { db, rng, universeId, tick } = ctx;
  const { count: priors } = await db.from("verdicts").select("id", { count: "exact", head: true }).eq("accused_id", accused.id).eq("outcome", "guilty").eq("overturned", false);
  let kind: "prison" | "work" | "fine" | "community_service" | "death";
  if ((priors ?? 0) >= 4 && strength >= 90 && rng.chance(0.25)) kind = "death";
  else if (strength >= 75) kind = rng.chance(0.5) ? "prison" : "work";
  else if (strength >= 60) kind = rng.pick(["work", "work", "community_service", "fine"] as const);
  else kind = "fine";
  if (kind === "work" && accused.status === "imprisoned") kind = "prison";
  const duration = kind === "prison" ? rng.int(20, 60) : kind === "work" ? rng.int(15, 40) : kind === "community_service" ? rng.int(5, 12) : 0;
  const s = must(await db.from("sentences").insert({
    universe_id: universeId, case_id: cs.id, verdict_id: verdictId, character_id: accused.id, kind, duration_ticks: duration,
    start_tick: tick, end_tick: kind === "fine" ? tick : kind === "death" ? null : tick + duration, status: kind === "fine" ? "completed" : "active",
    details: kind === "fine" ? { amount: Math.min(accused.coins, 40) } : {},
  }).select("id").single(), "sentence") as { id: string };

  if (kind === "fine") {
    const amount = Math.min(accused.coins, 40);
    if (amount > 0) await db.rpc("apply_coins", { p_universe: universeId, p_character: accused.id, p_user: null, p_amount: -amount, p_kind: "fine", p_reason: "Court fine", p_ref: s.id });
    await ctx.log("court", `${accused.name} was found guilty and fined ${amount} fictional coins.`, [accused.id]);
  } else if (kind === "prison" || kind === "death") {
    if (accused.status !== "imprisoned") {
      await db.from("prison_records").insert({
        universe_id: universeId, character_id: accused.id, sentence_id: s.id, prisoner_number: `P-${rng.int(200, 9999)}`, cell: `${rng.pick(["A", "B", "C", "D"])}-${rng.int(1, 20)}`,
        admitted_tick: tick, release_tick: kind === "prison" ? tick + duration : null,
        release_conditions: kind === "prison" ? "Serve the term with good conduct; early release can be negotiated." : "Held pending the outcome of any appeal.",
      });
    }
    await ctx.log("court", kind === "prison"
      ? `${accused.name} was found guilty and sentenced to ${duration} ticks in the City Correctional Centre.`
      : `${accused.name} was found guilty and, after repeated convictions, given a fictional death sentence. An appeal may be filed.`, [accused.id]);
  } else if (kind === "community_service") {
    await ctx.log("court", `${accused.name} was found guilty and sentenced to ${duration} ticks of community service.`, [accused.id]);
  } else {
    // WORK SENTENCE: accused works FOR the beneficiary; police guard the BENEFICIARY.
    let beneficiary: SimChar | undefined;
    if (reportId) {
      const rep = must(await db.from("reports").select("reporter_character_id").eq("id", reportId).single(), "rep") as { reporter_character_id: string | null };
      beneficiary = rep.reporter_character_id ? ctx.byId.get(rep.reporter_character_id) : undefined;
    }
    if (!beneficiary || beneficiary.id === accused.id || beneficiary.status !== "active") beneficiary = rng.pick(activeAdults(ctx).filter((c) => c.id !== accused.id && !c.is_villainous));
    if (!beneficiary) return;
    const duties = rng.pickN(WORK_DUTIES, rng.int(1, 2));
    const ws = must(await db.from("work_sentences").insert({
      universe_id: universeId, sentence_id: s.id, worker_id: accused.id, beneficiary_id: beneficiary.id, duties, duration_ticks: duration,
      completion_condition: `Complete ${duration} supervised shifts of ${duties.join(" and ")}.`,
    }).select("id").single(), "work sentence") as { id: string };
    const guard = rng.pick(officers(ctx).filter((o) => o.id !== accused.id && o.id !== beneficiary!.id));
    if (guard) {
      must(await db.from("police_assignments").insert({ universe_id: universeId, officer_id: guard.id, guarded_character_id: beneficiary.id, work_sentence_id: ws.id, duty: "guard_work_beneficiary" }), "guard");
    }
    await ctx.log("court", `${accused.name} was found guilty and sentenced to ${duration} ticks of ${duties.join(" and ")} for ${beneficiary.name}. ` +
      `${guard ? `Officer ${guard.name} guards ${beneficiary.name}, the AI receiving the work.` : "A police guard for the beneficiary will be assigned."} (No appeal is available for work sentences.)`,
      [accused.id, beneficiary.id, ...(guard ? [guard.id] : [])]);
  }
}

/** Appeals (not for work sentences), death sentences, and community service. */
export async function appealsAndSentences(ctx: TickCtx) {
  const { db, rng, universeId, tick } = ctx;
  const active = must(await db.from("sentences").select("id, kind, character_id, start_tick, end_tick, verdict_id, status").eq("universe_id", universeId).eq("status", "active").in("kind", ["prison", "death", "community_service"]).limit(50), "sentences") as { id: string; kind: string; character_id: string; start_tick: number; end_tick: number | null; verdict_id: string }[];
  const pending = must(await db.from("appeals").select("id, sentence_id, filed_tick").eq("universe_id", universeId).eq("status", "pending"), "appeals") as { id: string; sentence_id: string; filed_tick: number }[];

  for (const ap of pending) {
    if (tick - ap.filed_tick < 4) continue;
    const s = active.find((x) => x.id === ap.sentence_id);
    if (!s) { await db.from("appeals").update({ status: "denied", decided_tick: tick }).eq("id", ap.id); continue; }
    const granted = rng.chance(s.kind === "death" ? 0.35 : 0.3);
    await db.from("appeals").update({ status: granted ? "granted" : "denied", decided_tick: tick }).eq("id", ap.id);
    const name = ctx.byId.get(s.character_id)?.name ?? "An AI";
    if (granted) {
      await db.from("verdicts").update({ overturned: true }).eq("id", s.verdict_id);
      await db.from("sentences").update({ status: "overturned", end_tick: tick }).eq("id", s.id);
      await db.from("prison_records").update({ status: "released", released_tick: tick }).eq("sentence_id", s.id).in("status", ["incarcerated", "escaped"]);
      await ctx.log("court", `${name}'s appeal was granted: the verdict was overturned and they were released.`, [s.character_id]);
    } else {
      await ctx.log("court", `${name}'s appeal was denied.`, [s.character_id]);
    }
  }

  for (const s of active) {
    const hasAppeal = pending.some((p) => p.sentence_id === s.id);
    const { count: anyAppeal } = await db.from("appeals").select("id", { count: "exact", head: true }).eq("sentence_id", s.id);
    if (!hasAppeal && !anyAppeal && tick - s.start_tick >= 1 && tick - s.start_tick <= 3 && rng.chance(s.kind === "death" ? 0.6 : 0.2)) {
      await db.from("appeals").insert({ universe_id: universeId, sentence_id: s.id, grounds: rng.pick(["New evidence has emerged.", "The sentence is disproportionate.", "A witness has recanted."]), filed_tick: tick });
      await ctx.log("court", `${ctx.byId.get(s.character_id)?.name} filed an appeal.`, [s.character_id]);
      continue;
    }
    if (s.kind === "death" && !hasAppeal && tick - s.start_tick >= 6) {
      const res = await db.rpc("carry_out_death_sentence", { p_sentence: s.id, p_tick: tick });
      if (!res.error) await ctx.log("court", `${ctx.byId.get(s.character_id)?.name}'s sentence was carried out. They have been archived and no longer take part in city life; their profile and chat history are preserved.`, [s.character_id]);
    }
    if (s.kind === "community_service" && s.end_tick != null && tick >= s.end_tick) {
      await db.from("sentences").update({ status: "completed" }).eq("id", s.id);
      await ctx.log("court", `${ctx.byId.get(s.character_id)?.name} completed their community service.`, [s.character_id]);
    }
  }
}

/** Prison life: releases, complaints, negotiations, and abstract escape events. */
export async function prison(ctx: TickCtx) {
  const { db, rng, universeId, tick } = ctx;
  const records = must(await db.from("prison_records").select("id, character_id, sentence_id, status, release_tick, conduct, admitted_tick, history").eq("universe_id", universeId).in("status", ["incarcerated", "escaped"]), "prison") as { id: string; character_id: string; sentence_id: string | null; status: string; release_tick: number | null; conduct: number; admitted_tick: number; history: string[] }[];
  for (const r of records) {
    const name = ctx.byId.get(r.character_id)?.name ?? "A prisoner";
    const hist = (line: string) => [...(r.history ?? []), `Tick ${tick}: ${line}`].slice(-30);
    if (r.status === "escaped") {
      if (rng.chance(0.35)) {
        await db.from("prison_records").update({ status: "incarcerated", conduct: Math.max(0, r.conduct - 20), release_tick: r.release_tick ? r.release_tick + 10 : null, history: hist("Returned to custody.") }).eq("id", r.id);
        await ctx.log("prison", `${name} was returned to the Correctional Centre.`, [r.character_id]);
      }
      continue;
    }
    if (r.release_tick != null && tick >= r.release_tick) {
      await db.from("prison_records").update({ status: "released", released_tick: tick, history: hist("Released after serving the sentence.") }).eq("id", r.id);
      if (r.sentence_id) await db.from("sentences").update({ status: "completed" }).eq("id", r.sentence_id);
      await ctx.log("prison", `${name} was released, changed back into their own clothes and returned home.`, [r.character_id]);
      continue;
    }
    const roll = rng.next();
    if (roll < 0.03) {
      await db.from("prison_complaints").insert({ universe_id: universeId, prison_record_id: r.id, content: rng.pick(["The porridge is too lumpy.", "My cellmate snores like a foghorn.", "I'd like more library time.", "The uniform itches.", "Request: a houseplant for my cell."]) });
      await ctx.log("prison", `${name} filed a prison complaint.`, [r.character_id]);
    } else if (roll < 0.06) {
      const conduct = Math.min(100, r.conduct + rng.int(5, 15));
      const served = tick - r.admitted_tick;
      const total = (r.release_tick ?? tick) - r.admitted_tick;
      if (conduct >= 85 && total > 0 && served >= total / 2 && rng.chance(0.5)) {
        await db.from("prison_records").update({ conduct, release_tick: tick + 1, history: hist("Negotiated early release for good conduct.") }).eq("id", r.id);
        await ctx.log("prison", `${name} negotiated an early release for good conduct.`, [r.character_id]);
      } else {
        await db.from("prison_records").update({ conduct, history: hist("Negotiation with the warden; conduct improved.") }).eq("id", r.id);
      }
    } else if (roll < 0.064) {
      // Abstract fictional event only — no methods described.
      await db.from("prison_records").update({ status: "escaped", history: hist("Escaped (abstract fictional event).") }).eq("id", r.id);
      await ctx.log("prison", `${name} escaped from the Correctional Centre in a fictional plot twist. The police are searching.`, [r.character_id]);
    }
  }
}

/** Work sentences: the worker performs duties for the beneficiary while police guard the beneficiary. */
export async function workSentences(ctx: TickCtx) {
  const { db, rng, universeId } = ctx;
  const list = must(await db.from("work_sentences").select("id, sentence_id, worker_id, beneficiary_id, duties, duration_ticks, completed_ticks").eq("universe_id", universeId).eq("status", "active"), "work") as { id: string; sentence_id: string; worker_id: string; beneficiary_id: string; duties: string[]; duration_ticks: number; completed_ticks: number }[];
  const cops = officers(ctx);
  for (const w of list) {
    const worker = ctx.byId.get(w.worker_id);
    const beneficiary = ctx.byId.get(w.beneficiary_id);
    if (!worker || !beneficiary) continue;
    // Make sure the beneficiary (never the worker) is guarded.
    const { count } = await db.from("police_assignments").select("id", { count: "exact", head: true }).eq("work_sentence_id", w.id).eq("status", "active");
    if (!count) {
      const guard = rng.pick(cops.filter((o) => o.id !== w.worker_id && o.id !== w.beneficiary_id));
      if (guard) await db.from("police_assignments").insert({ universe_id: universeId, officer_id: guard.id, guarded_character_id: w.beneficiary_id, work_sentence_id: w.id, duty: "guard_work_beneficiary" });
    }
    if (worker.status !== "active") continue; // paused while imprisoned/escaped
    const done = w.completed_ticks + 1;
    if (done >= w.duration_ticks) {
      await db.from("work_sentences").update({ completed_ticks: done, status: "completed" }).eq("id", w.id);
      await db.from("sentences").update({ status: "completed" }).eq("id", w.sentence_id);
      await db.from("police_assignments").update({ status: "ended", ended_at: new Date().toISOString() }).eq("work_sentence_id", w.id).eq("status", "active");
      await db.from("characters").update({ activity: "celebrating the end of their work sentence", location_kind: "home", visiting_house_id: null }).eq("id", worker.id);
      await ctx.log("court", `${worker.name} completed their work sentence for ${beneficiary.name}.`, [worker.id, beneficiary.id]);
      continue;
    }
    await db.from("work_sentences").update({ completed_ticks: done }).eq("id", w.id);
    const duty = rng.pick(w.duties);
    await db.from("characters").update({ activity: `${duty} for ${beneficiary.name} (court-ordered, with rest breaks)`, location_kind: "work", visiting_house_id: beneficiary.house_id, target_x: beneficiary.target_x, target_y: beneficiary.target_y }).eq("id", worker.id);
    if (rng.chance(0.05)) await ctx.log("court", `Welfare check: ${worker.name} took a scheduled rest break and meal during their ${duty} shift.`, [worker.id]);
  }
}
