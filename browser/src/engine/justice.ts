// Reports → investigation → court → sentence. Rules enforced here:
//  • only `deliver` (a court verdict) can make an AI legally guilty
//  • work sentences can't be appealed, and police guard the AI RECEIVING the work
//  • prison swaps the outfit, keeps the face and name, and release restores the outfit
import type { Rng } from "@/lib/rng";
import type { Case, Char, Sentence, World } from "./types";
import { activeAdults, log, moveCoins, nameOf, officers, uid } from "./core";

export const CHARGES = [
  "running an unlicensed midnight parade", "releasing confetti pigeons in the council chamber", "hiding every umbrella on a rainy day",
  "forging invitations to the mayor's garden party", "plotting to take over the city fountain", "recruiting neighbours with misleading flyers",
  "staging a dramatic heist of the bakery's secret recipe", "renaming every street after themselves",
];
const EVIDENCE = [
  "A trail of glitter leading to the accused's front door.", "Camera stills from the plaza.", "A suspiciously detailed plan sketched on a napkin.",
  "A flyer signed by the accused.", "Paw prints from the accused's pet.", "An overheard monologue.", "A receipt for four hundred balloons.",
];
const DEFENCES = [
  "It was performance art, Your Honour.", "I was at home all evening. Ask my houseplants.", "A misunderstanding, blown out of proportion!",
  "I accept responsibility and ask for leniency.", "My accuser is a known rival!",
];
export const DUTIES = ["gardening", "building", "cooking", "cleaning", "city projects", "shop assistance"];
const COMPLAINTS = ["The porridge is too lumpy.", "My cellmate snores like a foghorn.", "I'd like more library time.", "The uniform itches.", "Please may I have a houseplant for my cell?"];
export const PRISON_OUTFIT = { style: "jumpsuit", primary: "#f97316", secondary: "#7c2d12", pattern: "stripes", label: "prison" } as const;

const openCase = (c: Case) => c.stage !== "decided" && c.stage !== "dismissed";
export const hasOpenCase = (w: World, who: string) => w.cases.some((c) => c.accused === who && openCase(c));
export const activeSentence = (w: World, who: string, kind?: Sentence["kind"]) => w.sentences.find((s) => s.who === who && s.status === "active" && (!kind || s.kind === kind));

/** A conviction still on record outranks any pending status. */
export function refreshLegal(w: World, c: Char) {
  const mine = w.cases.filter((x) => x.accused === c.id);
  if (mine.some((x) => x.verdict === "guilty" && !x.overturned)) { c.legal_status = "convicted"; return; }
  const open = mine.find(openCase);
  if (open) c.legal_status = open.stage === "filed" ? "reported" : open.stage === "investigating" ? "under_investigation" : "on_trial";
  else c.legal_status = mine.some((x) => x.verdict) ? "acquitted" : "clear";
}

export function fileReport(w: World, reporter: string, accused: string, charge: string): Case | null {
  const a = w.chars[accused];
  if (!a || a.status === "deceased" || a.life_stage !== "adult" || reporter === accused || hasOpenCase(w, accused)) return null;
  const c: Case = {
    id: uid(w, "k"), accused, reporter, charge, opened: w.tick, lead: null, stage: "filed", evidence: [], strength: 0, witnesses: [], defence: "",
    hearing: null, verdict: null, reasoning: "", overturned: false, decided: null,
  };
  w.cases.push(c);
  refreshLegal(w, a);
  log(w, "report", `${nameOf(w, reporter)} reported ${a.name} for ${charge}. This starts an investigation. It is not a conviction.`, [accused, reporter], a.hood);
  return c;
}

export function imprison(w: World, rng: Rng, c: Char, s: Sentence) {
  s.badge = `P-${rng.int(200, 9999)}`;
  s.cell = `${rng.pick(["A", "B", "C", "D"])}-${rng.int(1, 20)}`;
  s.conduct = 50; s.complaints = []; s.log = [{ tick: w.tick, text: "Admitted to the Correctional Centre." }];
  s.release = s.kind === "prison" ? s.start + s.duration : null;
  if (!c.saved_outfit) c.saved_outfit = c.outfit;
  c.outfit = { ...PRISON_OUTFIT };
  c.prisoner_badge = s.badge;
  c.status = "imprisoned"; c.visiting = null; c.at = c.hood; c.activity = "at the Correctional Centre";
}
export function release(w: World, c: Char, s: Sentence, why: string) {
  if (c.saved_outfit) c.outfit = c.saved_outfit;
  c.saved_outfit = null; c.prisoner_badge = null;
  c.status = "active"; c.activity = "enjoying being home again";
  s.release = w.tick;
  s.log?.push({ tick: w.tick, text: why });
}

/** The court's verdict: the single place a conviction is recorded. */
export function deliver(w: World, rng: Rng, c: Case, guilty: boolean) {
  const a = w.chars[c.accused];
  c.verdict = guilty ? "guilty" : "not_guilty"; c.stage = "decided"; c.decided = w.tick;
  c.reasoning = guilty ? `The court found the evidence (${c.strength}/100) and testimony convincing.` : "The evidence did not meet the required standard.";
  refreshLegal(w, a);
  if (!guilty) { log(w, "court", `${a.name} was found not guilty of ${c.charge}.`, [a.id], a.hood); return; }
  const priors = w.cases.filter((x) => x.accused === a.id && x.verdict === "guilty" && !x.overturned).length - 1;
  let kind: Sentence["kind"] = "fine";
  if (priors >= 4 && c.strength >= 90 && rng.chance(0.25)) kind = "death";
  else if (c.strength >= 75) kind = rng.chance(0.5) ? "prison" : "work";
  else if (c.strength >= 60) kind = rng.pick(["work", "work", "community_service", "fine"] as const);
  if ((kind === "work" || kind === "prison" || kind === "community_service") && (a.status !== "active" || activeSentence(w, a.id))) kind = "fine";
  if (kind === "death" && a.status !== "active") kind = "fine";
  sentence(w, rng, c, kind);
}

export function sentence(w: World, rng: Rng, c: Case, kind: Sentence["kind"], over: Partial<Sentence> = {}): Sentence {
  const a = w.chars[c.accused];
  const duration = kind === "prison" ? rng.int(20, 60) : kind === "work" ? rng.int(15, 40) : kind === "community_service" ? rng.int(5, 12) : 0;
  const s: Sentence = { id: uid(w, "s"), caseId: c.id, who: a.id, kind, start: w.tick, duration, status: "active", appeal: null, ...over };
  w.sentences.push(s);
  if (kind === "fine") {
    s.amount = Math.min(a.coins, 40); s.status = "completed";
    if (s.amount > 0) moveCoins(w, a.id, -s.amount, "fine", "Court fine");
    w.treasury += s.amount;
    log(w, "court", `${a.name} was found guilty of ${c.charge} and fined ${s.amount} coins.`, [a.id], a.hood);
  } else if (kind === "prison" || kind === "death") {
    imprison(w, rng, a, s);
    log(w, "court", kind === "prison" ? `${a.name} was found guilty of ${c.charge} and sentenced to ${s.duration} ticks in prison.`
      : `After repeated convictions, the fictional court gave ${a.name} a death sentence. An appeal may be filed.`, [a.id], a.hood);
  } else if (kind === "community_service") {
    log(w, "court", `${a.name} was found guilty of ${c.charge} and given ${s.duration} ticks of community service.`, [a.id], a.hood);
  } else {
    const pick = s.beneficiary ? w.chars[s.beneficiary] : c.reporter !== "me" ? w.chars[c.reporter] : undefined;
    const b = pick && pick.status === "active" && pick.id !== a.id ? pick : rng.pick(activeAdults(w).filter((x) => x.id !== a.id && !x.is_villainous));
    s.beneficiary = b.id; s.done = s.done ?? 0; s.duties = s.duties ?? rng.pickN(DUTIES, rng.int(1, 2));
    s.guard = assignGuard(w, rng, s);
    log(w, "court", `${a.name} was found guilty of ${c.charge} and must do ${s.duration} ticks of ${s.duties.join(" and ")} for ${b.name}. ${s.guard ? `Officer ${nameOf(w, s.guard)} guards ${b.name}, who is receiving the work.` : ""}`, [a.id, b.id], a.hood);
  }
  return s;
}

/** Officer who guards the BENEFICIARY. Never the worker, and never one of the two parties. */
function assignGuard(w: World, rng: Rng, s: Sentence): string | null {
  const pool = officers(w).filter((o) => o.id !== s.who && o.id !== s.beneficiary);
  return pool.length ? rng.pick(pool).id : null;
}

export function fileAppeal(w: World, s: Sentence, grounds: string): boolean {
  if ((s.kind !== "prison" && s.kind !== "death") || s.status !== "active" || s.appeal) return false; // work sentences: no appeal
  s.appeal = { status: "pending", filed: w.tick, grounds };
  log(w, "court", `An appeal was filed for ${nameOf(w, s.who)}: “${grounds}”`, [s.who]);
  return true;
}

export function justiceTick(w: World, rng: Rng) {
  // New reports from residents.
  if (rng.chance(0.05)) {
    const adults = activeAdults(w);
    const villains = adults.filter((c) => c.is_villainous);
    const accused = rng.pick(villains.length && rng.chance(0.8) ? villains : adults);
    const reporter = rng.pick(adults.filter((c) => !c.is_villainous && c.id !== accused?.id));
    if (accused && reporter) fileReport(w, reporter.id, accused.id, rng.pick(CHARGES));
  }
  for (const c of w.cases.filter(openCase)) stepCase(w, rng, c);
  for (const s of w.sentences.filter((x) => x.status === "active")) stepSentence(w, rng, s);
}

function stepCase(w: World, rng: Rng, c: Case) {
  const a = w.chars[c.accused];
  if (a.status === "deceased") { c.stage = "dismissed"; return; }
  if (c.stage === "filed") {
    const lead = rng.pick(officers(w).filter((o) => o.id !== a.id));
    if (!lead) return;
    c.lead = lead.id; c.stage = "investigating";
    log(w, "investigation", `Officer ${lead.name} opened an investigation into ${a.name}.`, [lead.id, a.id], a.hood);
  } else if (c.stage === "investigating") {
    if (rng.chance(w.policies.includes("detective_unit") ? 0.85 : 0.6)) {
      const strength = rng.int(5, a.is_villainous ? 30 : 15);
      c.evidence.push({ text: rng.pick(EVIDENCE), strength });
      c.strength = Math.min(100, c.strength + strength);
    }
    const age = w.tick - c.opened;
    if (age >= 4 && (c.strength >= 60 || (age >= 8 && c.strength >= 40))) {
      c.stage = "scheduled"; c.hearing = w.tick + 2;
      log(w, "court", `${a.name} will face a court hearing. They stay legally innocent unless the court finds otherwise.`, [a.id], a.hood);
    } else if (age >= 9) {
      c.stage = "dismissed"; c.reasoning = "Not enough evidence.";
      log(w, "investigation", `The case against ${a.name} was closed: no case to answer.`, [a.id], a.hood);
    }
  } else if (c.stage === "scheduled" && w.tick >= (c.hearing ?? 0)) {
    const pool = activeAdults(w).filter((x) => x.id !== a.id && x.hood === a.hood);
    c.witnesses = rng.pickN(pool, 3).map((x, i) => ({
      who: x.id, side: i === 2 ? "defence" : "prosecution",
      text: i === 2 ? `${a.name} has always been kind to me.` : rng.pick([`I saw ${a.name} near the scene.`, `${a.name} talked about it openly.`, "I can't be completely sure what I saw."]),
    }));
    c.defence = rng.pick(DEFENCES); c.stage = "hearing";
    log(w, "court", `${a.name} appeared in court${a.status === "imprisoned" ? " in prison uniform" : ""}, accused of ${c.charge}.`, [a.id], a.hood);
  } else if (c.stage === "hearing") c.stage = "deliberation";
  else if (c.stage === "deliberation") { deliver(w, rng, c, rng.chance(Math.min(0.92, c.strength / 110))); return; }
  refreshLegal(w, a);
}

function stepSentence(w: World, rng: Rng, s: Sentence) {
  const a = w.chars[s.who];
  if (s.appeal?.status === "pending" && w.tick - s.appeal.filed >= 4) {
    const granted = rng.chance(0.33);
    s.appeal.status = granted ? "granted" : "denied";
    if (granted) {
      s.status = "overturned";
      const c = w.cases.find((x) => x.id === s.caseId);
      if (c) c.overturned = true;
      release(w, a, s, "Released: appeal granted.");
      refreshLegal(w, a);
      log(w, "court", `${a.name}'s appeal was granted. The verdict was overturned and they are free.`, [a.id], a.hood);
      return;
    }
    log(w, "court", `${a.name}'s appeal was denied.`, [a.id], a.hood);
  }
  const age = w.tick - s.start;
  if (!s.appeal && age >= 1 && age <= 3 && rng.chance(s.kind === "death" ? 0.6 : 0.2)) fileAppeal(w, s, rng.pick(["New evidence has emerged.", "The sentence is disproportionate.", "A witness has recanted."]));

  if (s.kind === "death") {
    if (age >= 8 && s.appeal?.status !== "pending") {
      s.status = "completed"; a.status = "deceased"; a.job = null; a.activity = "archived"; a.visiting = null;
      log(w, "court", `${a.name}'s sentence was carried out. They are archived and no longer part of city life. Their profile and chats are kept.`, [a.id], a.hood);
    }
  } else if (s.kind === "community_service") {
    if (age >= s.duration) { s.status = "completed"; log(w, "court", `${a.name} completed their community service.`, [a.id], a.hood); }
    else if (a.status === "active") a.activity = "doing community service";
  } else if (s.kind === "work") {
    const b = w.chars[s.beneficiary!];
    if (b.status !== "active") { // the work must have a recipient
      s.beneficiary = rng.pick(activeAdults(w).filter((x) => x.id !== a.id && !x.is_villainous)).id;
      s.guard = null;
    }
    const g = s.guard ? w.chars[s.guard] : null;
    if (!g || g.status !== "active" || g.job !== "police_officer" || g.id === s.beneficiary) s.guard = assignGuard(w, rng, s);
    if (a.status !== "active") return; // paused while away
    s.done = (s.done ?? 0) + 1;
    const boss = w.chars[s.beneficiary!];
    if (s.done >= s.duration) {
      s.status = "completed"; a.activity = "celebrating the end of their work sentence";
      log(w, "court", `${a.name} completed their work sentence for ${boss.name}.`, [a.id, boss.id], a.hood);
      return;
    }
    a.activity = s.done % 5 === 0 ? "taking a rest break and a meal" : `${rng.pick(s.duties!)} for ${boss.name} (court-ordered)`;
    a.at = boss.at; a.tx = Math.min(97, boss.tx + 1.5); a.ty = boss.ty; a.visiting = boss.house; a.yard = true;
    if (s.guard) { const o = w.chars[s.guard]; o.at = boss.at; o.tx = Math.max(3, boss.tx - 1.5); o.ty = boss.ty; o.activity = `guarding ${boss.name}`; }
  } else if (s.kind === "prison") {
    if (a.status === "escaped") {
      if (rng.chance(0.35)) {
        a.status = "imprisoned"; a.activity = "at the Correctional Centre"; a.at = a.hood; a.visiting = null; s.release = (s.release ?? w.tick) + 10; s.conduct = Math.max(0, (s.conduct ?? 50) - 20);
        s.log?.push({ tick: w.tick, text: "Returned to custody." });
        log(w, "prison", `${a.name} was found and returned to prison.`, [a.id], a.hood);
      }
      return;
    }
    if (w.tick >= (s.release ?? 0)) {
      s.status = "completed"; release(w, a, s, "Released after serving the sentence.");
      log(w, "prison", `${a.name} was released, changed back into their own clothes and went home.`, [a.id], a.hood);
      return;
    }
    const roll = rng.next();
    if (roll < 0.03) { s.complaints!.push({ text: rng.pick(COMPLAINTS), tick: w.tick, resolved: false }); log(w, "prison", `${a.name} filed a prison complaint.`, [a.id], a.hood); }
    else if (roll < 0.07) negotiate(w, rng, s);
    else if (roll < 0.074) {
      a.status = "escaped"; a.activity = "somewhere in the city, in disguise"; s.log?.push({ tick: w.tick, text: "Escaped (fictional event)." });
      log(w, "prison", `Plot twist: ${a.name} has escaped from prison. The police are searching.`, [a.id], a.hood);
    }
  }
}

/** Conduct improves; good conduct after half the term earns early release. */
export function negotiate(w: World, rng: Rng, s: Sentence): "released" | "improved" {
  const a = w.chars[s.who];
  s.conduct = Math.min(100, (s.conduct ?? 50) + rng.int(5, 15));
  if (s.conduct >= 80 && w.tick - s.start >= s.duration / 2) {
    s.release = w.tick + 1; s.log?.push({ tick: w.tick, text: "Early release agreed for good conduct." });
    log(w, "prison", `${a.name} negotiated an early release for good conduct.`, [a.id], a.hood);
    return "released";
  }
  s.log?.push({ tick: w.tick, text: `Met the warden. Conduct is now ${s.conduct}/100.` });
  return "improved";
}
