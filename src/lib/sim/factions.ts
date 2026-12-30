import "server-only";
import { SECRET_BASE_KINDS } from "@/lib/world/content";
import { must } from "./db";
import { rebellionReactions } from "./dialogue";
import { activeAdults, officers, setPendingLegalStatus, type TickCtx } from "./context";

type Org = { id: string; name: string; leader_id: string | null; influence: number; status: string };
type Membership = { id: string; org_id: string; character_id: string; role: string; status: string; created_at: string; decided_tick: number | null };

const ACCEPT: Record<string, number> = { villainous: 0.9, mischievous: 0.5, ambitious: 0.45, eccentric: 0.35, sporty: 0.15, stoic: 0.08, caring: 0.03 };

async function loadOrgs(ctx: TickCtx) {
  const orgs = must(await ctx.db.from("organisations").select("id, name, leader_id, influence, status").eq("universe_id", ctx.universeId).eq("status", "active"), "orgs") as Org[];
  const members = orgs.length
    ? (must(await ctx.db.from("org_memberships").select("id, org_id, character_id, role, status, created_at, decided_tick").in("org_id", orgs.map((o) => o.id)).in("status", ["invited", "active"]), "memberships") as Membership[])
    : [];
  return { orgs, members };
}

/** Recruiting, hiring, accepting/rejecting offers and founding organisations. */
export async function recruitment(ctx: TickCtx) {
  const { db, rng, universeId } = ctx;
  const { orgs, members } = await loadOrgs(ctx);

  // Invitees decide (they may accept or reject).
  for (const inv of members.filter((m) => m.status === "invited")) {
    if (!rng.chance(0.35)) continue;
    const c = ctx.byId.get(inv.character_id);
    const org = orgs.find((o) => o.id === inv.org_id)!;
    if (!c || c.status !== "active") continue;
    const isPolice = ctx.jobOf.get(c.id) === "police_officer";
    const accept = !isPolice && rng.chance(ACCEPT[c.category_id] ?? 0.12);
    await db.from("org_memberships").update({ status: accept ? "active" : "rejected", decided_tick: ctx.tick, ...(accept ? { joined_at: new Date().toISOString() } : {}) }).eq("id", inv.id);
    if (accept) {
      await db.from("characters").update({ is_villainous: true, faction: "villainous", loyalty: rng.int(35, 75) }).eq("id", c.id);
      await ctx.log("organisation", `${c.name} accepted an offer and joined ${org.name}.`, [c.id]);
    } else {
      await ctx.log("organisation", `${c.name} turned down ${org.name}'s offer${isPolice ? " (police officers refuse recruitment)" : ""}.`, [c.id]);
    }
  }

  // Leaders and lieutenants recruit or hire.
  if (orgs.length && rng.chance(0.07)) {
    const org = rng.pick(orgs);
    const recruiters = members.filter((m) => m.org_id === org.id && m.status === "active" && m.role !== "member");
    const inOrg = new Set(members.map((m) => m.character_id));
    const target = rng.pick(activeAdults(ctx).filter((c) => !inOrg.has(c.id) && ctx.jobOf.get(c.id) !== "police_officer"));
    const recruiter = recruiters.length ? ctx.byId.get(rng.pick(recruiters).character_id) : undefined;
    if (target && recruiter) {
      const offer = rng.chance(0.4) ? `hire: ${rng.int(10, 40)} coins per payday` : "recruitment";
      const ins = await db.from("org_memberships").insert({ universe_id: universeId, org_id: org.id, character_id: target.id, invited_by: recruiter.id, offer, status: "invited" });
      if (!ins.error) await ctx.log("organisation", `${recruiter.name} ${offer === "recruitment" ? "tried to recruit" : "offered to hire"} ${target.name} for ${org.name}.`, [recruiter.id, target.id]);
    }
  }

  // Influence tracks active membership.
  for (const org of orgs) {
    const n = members.filter((m) => m.org_id === org.id && m.status === "active").length;
    const influence = Math.max(0, Math.min(100, 8 + n * 9));
    if (influence !== org.influence) await db.from("organisations").update({ influence }).eq("id", org.id);
  }

  // A villainous AI without an organisation founds one, with a secret base.
  if (rng.chance(0.01)) {
    const inOrg = new Set(members.filter((m) => m.status === "active").map((m) => m.character_id));
    const founder = rng.pick(ctx.chars.filter((c) => c.is_villainous && c.status === "active" && !inOrg.has(c.id) && c.life_stage === "adult"));
    if (founder) {
      const name = `The ${rng.pick(["Velvet", "Crimson", "Midnight", "Gilded", "Whispering", "Iron", "Neon"])} ${rng.pick(["Conclave", "Cabal", "Brigade", "Society", "Guild", "Network"])}`;
      const org = must(await db.from("organisations").insert({ universe_id: universeId, name, motto: rng.pick(["Tomorrow belongs to the bold.", "We plan, they wonder.", "Style first, schemes second."]), emblem: rng.pick(["🦂", "🕷️", "🎭", "🐍", "🌑"]), leader_id: founder.id, founded_tick: ctx.tick }).select("id").single(), "new org") as { id: string };
      await db.from("org_memberships").insert({ universe_id: universeId, org_id: org.id, character_id: founder.id, role: "leader", status: "active", joined_at: new Date().toISOString(), decided_tick: ctx.tick });
      const kind = rng.pick(SECRET_BASE_KINDS);
      await db.from("secret_bases").insert({ universe_id: universeId, org_id: org.id, name: `${name.replace("The ", "")} ${kind.label}`, kind: kind.kind, description: kind.blurb, neighbourhood_id: founder.neighbourhood_id, security: rng.int(40, 80) });
      await ctx.log("organisation", `${founder.name} founded ${name} and set up a secret ${kind.label.toLowerCase()}.`, [founder.id], founder.neighbourhood_id);
    }
  }
}

/** A member rebels, leaves and returns to the good side; teammates react. */
export async function rebellion(ctx: TickCtx) {
  const { db, rng, universeId } = ctx;
  const { orgs, members } = await loadOrgs(ctx);
  const active = members.filter((m) => m.status === "active" && m.role !== "leader");
  // Loyalty drifts.
  if (active.length && rng.chance(0.2)) {
    const m = rng.pick(active);
    const c = ctx.byId.get(m.character_id);
    if (c) await db.from("characters").update({ loyalty: Math.max(0, Math.min(100, c.loyalty + rng.int(-15, 8))) }).eq("id", c.id);
  }
  if (!rng.chance(0.03)) return;
  const candidates = active.filter((m) => (ctx.byId.get(m.character_id)?.loyalty ?? 100) < 55);
  const m = rng.pick(candidates.length ? candidates : active);
  if (!m) return;
  const rebel = ctx.byId.get(m.character_id);
  const org = orgs.find((o) => o.id === m.org_id);
  if (!rebel || !org || rebel.status !== "active") return;

  await db.from("org_memberships").update({ status: "rebelled", left_at: new Date().toISOString(), decided_tick: ctx.tick }).eq("id", m.id);
  await db.from("characters").update({ is_villainous: false, faction: "good", loyalty: 50, mood: "relieved" }).eq("id", rebel.id);
  const teammates = members.filter((x) => x.org_id === org.id && x.status === "active" && x.character_id !== rebel.id).map((x) => ctx.byId.get(x.character_id)).filter(Boolean) as NonNullable<ReturnType<typeof ctx.byId.get>>[];
  for (const t of teammates) {
    const [a, b] = rebel.id < t.id ? [rebel.id, t.id] : [t.id, rebel.id];
    await db.from("relationships").upsert({ universe_id: universeId, a_id: a, b_id: b, kind: "former_teammate", strength: rng.int(-50, 10) }, { onConflict: "a_id,b_id" });
  }
  // The rebel makes new friends on the good side.
  const newFriend = rng.pick(activeAdults(ctx).filter((c) => !c.is_villainous && c.id !== rebel.id));
  if (newFriend) {
    const [a, b] = rebel.id < newFriend.id ? [rebel.id, newFriend.id] : [newFriend.id, rebel.id];
    await db.from("relationships").upsert({ universe_id: universeId, a_id: a, b_id: b, kind: "friend", strength: 45 }, { onConflict: "a_id,b_id" });
  }
  // Former teammates react in a conversation.
  const conv = must(await db.from("conversations").insert({ universe_id: universeId, kind: "ai_to_ai", title: `${rebel.name} leaves ${org.name}`, topic: "rebellion", started_by_character: rebel.id }).select("id").single(), "rebel conv") as { id: string };
  const people = [rebel, ...teammates.slice(0, 3)];
  await db.from("conversation_members").insert(people.map((p) => ({ universe_id: universeId, conversation_id: conv.id, character_id: p.id, invited_by: rebel.name })));
  await db.from("messages").insert({ universe_id: universeId, conversation_id: conv.id, character_id: rebel.id, source: "template", content: `I'm done with ${org.name}. I'm going back to the good side — and I mean it.` });
  const reactions = rebellionReactions(rng, rebel.name, org.name);
  for (let i = 0; i < Math.min(reactions.length, teammates.length); i++) {
    await db.from("messages").insert({ universe_id: universeId, conversation_id: conv.id, character_id: teammates[i].id, source: "template", content: reactions[i] });
  }
  await ctx.log("rebellion", `${rebel.name} rebelled against ${org.name}, left the organisation and returned to the good side.`, [rebel.id, ...teammates.map((t) => t.id).slice(0, 4)], rebel.neighbourhood_id, { org_id: org.id });
}

/** Fictional, reversible neighbourhood takeovers and the government's response. */
export async function takeovers(ctx: TickCtx) {
  const { db, rng, universeId, tick } = ctx;
  const active = must(await db.from("takeovers").select("*").eq("universe_id", universeId).not("status", "in", "(restored,repelled)"), "takeovers") as { id: string; org_id: string; neighbourhood_id: string; status: string; damage: number; police_deployed: number; log: string[] }[];

  for (const t of active) {
    const hood = ctx.hoodById.get(t.neighbourhood_id);
    const org = must(await db.from("organisations").select("name, leader_id, influence").eq("id", t.org_id).single(), "org") as { name: string; leader_id: string | null; influence: number };
    if (!rng.chance(0.5)) continue;
    const append = (line: string) => [...(t.log ?? []), `Tick ${tick}: ${line}`];
    if (t.status === "occupied") {
      const squad = rng.pickN(officers(ctx), 3);
      if (squad.length) await db.from("police_assignments").insert(squad.map((o) => ({ universe_id: universeId, officer_id: o.id, takeover_id: t.id, duty: "takeover_response" })));
      const line = `Police deployed ${squad.length} officers to ${hood?.name}.`;
      await db.from("takeovers").update({ status: "police_response", police_deployed: t.police_deployed + squad.length, government_response: "Emergency council session; police deployed.", log: append(line) }).eq("id", t.id);
      await ctx.log("takeover", line, squad.map((s) => s.id), t.neighbourhood_id);
    } else if (t.status === "police_response") {
      const line = `The mayor opened negotiations with ${org.name}.`;
      await db.from("takeovers").update({ status: "negotiating", log: append(line) }).eq("id", t.id);
      await ctx.log("takeover", line, [], t.neighbourhood_id);
    } else if (t.status === "negotiating") {
      if (rng.chance(0.6)) {
        const line = `${org.name} agreed to withdraw from ${hood?.name}. Repairs begin.`;
        await db.from("takeovers").update({ status: "restoring", log: append(line) }).eq("id", t.id);
        await db.from("neighbourhoods").update({ status: "restoring", controlled_by_org: null }).eq("id", t.neighbourhood_id);
        await db.from("organisations").update({ influence: Math.max(0, org.influence - 20) }).eq("id", t.org_id);
        await ctx.log("takeover", line, [], t.neighbourhood_id);
      } else {
        await db.from("takeovers").update({ log: append("Negotiations continue over very long tables.") }).eq("id", t.id);
      }
    } else if (t.status === "restoring") {
      const damage = Math.max(0, t.damage - rng.int(10, 25));
      if (damage === 0) {
        await db.from("takeovers").update({ status: "restored", damage: 0, resolved_tick: tick, log: append(`${hood?.name} fully restored.`) }).eq("id", t.id);
        await db.from("neighbourhoods").update({ status: "normal", damage: 0, controlled_by_org: null }).eq("id", t.neighbourhood_id);
        await db.from("police_assignments").update({ status: "ended", ended_at: new Date().toISOString() }).eq("takeover_id", t.id).eq("status", "active");
        await ctx.log("takeover", `${hood?.name} has been fully restored after the ${org.name} takeover.`, [], t.neighbourhood_id);
        // Authorities file a report against the organisation's leader (an investigation, not a conviction).
        if (org.leader_id && ctx.byId.get(org.leader_id)?.status === "active") {
          const reporter = rng.pick(officers(ctx));
          await db.from("reports").insert({ universe_id: universeId, accused_id: org.leader_id, reporter_character_id: reporter?.id ?? null, description: `Leading the ${org.name} takeover of ${hood?.name}.`, created_tick: tick });
          await setPendingLegalStatus(ctx, org.leader_id, "reported");
        }
      } else {
        await db.from("takeovers").update({ damage, log: append(`Repair crews reduced damage to ${damage}%.`) }).eq("id", t.id);
        await db.from("neighbourhoods").update({ damage }).eq("id", t.neighbourhood_id);
      }
    }
  }

  // New takeover attempts.
  if (!rng.chance(0.015)) return;
  const { orgs, members } = await loadOrgs(ctx);
  const strong = orgs.filter((o) => o.influence >= 40 && members.filter((m) => m.org_id === o.id && m.status === "active").length >= 3);
  const org = rng.pick(strong);
  const busy = new Set(active.map((a) => a.neighbourhood_id));
  const target = rng.pick(ctx.hoods.filter((h) => h.status === "normal" && !busy.has(h.id)));
  if (!org || !target) return;
  const damage = rng.int(15, 40);
  const ins = await db.from("takeovers").insert({ universe_id: universeId, org_id: org.id, neighbourhood_id: target.id, status: "occupied", damage, started_tick: tick, log: [`Tick ${tick}: ${org.name} declared control of ${target.name}.`] });
  if (ins.error) return;
  await db.from("neighbourhoods").update({ status: "occupied", controlled_by_org: org.id, damage }).eq("id", target.id);
  await ctx.log("takeover", `⚠️ ${org.name} staged a (fictional) takeover of ${target.name}. Fictional damage: ${damage}%.`, org.leader_id ? [org.leader_id] : [], target.id);
}
