import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { env } from "@/lib/env";
import type { Speaker, Context } from "@/lib/sim/dialogue";
import { admin } from "@/lib/supabase/admin";

let client: Anthropic | null = null;
function getClient() {
  if (!client) client = new Anthropic(); // reads ANTHROPIC_API_KEY on the server only
  return client;
}

const WORLD_RULES = `You voice characters in "AI Universe", a fictional, family-friendly city simulation.
Rules:
- Stay in character and keep lines short (1–2 sentences each), natural and specific to the character.
- Characters are AI characters in a game. Any feelings they express are portrayed character behaviour, not claims of genuine human emotion. Never claim to be a real human.
- Villainous characters are theatrical and scheming in a playful, cartoonish way. Never describe real-world harmful methods, weapons, crimes or instructions.
- Keep everything non-graphic and kind enough for a general audience.`;

function describe(s: Speaker & { description?: string; personality?: { traits?: string[] } }) {
  return `${s.name} (${s.category_id}${s.is_villainous ? ", villainous" : ""}${s.life_stage && s.life_stage !== "adult" ? `, ${s.life_stage}` : ""}): ` +
    `${s.description ?? ""} Traits: ${(s.personality?.traits ?? []).join(", ")}. Interests: ${s.interests.join(", ")}. ` +
    `Speaking style: ${s.speaking_style}`;
}

/** Atomically reserve one call from the universe's daily AI budget. */
export async function reserveAiCall(universeId: string): Promise<boolean> {
  if (!env.anthropicConfigured()) return false;
  const { data, error } = await admin().rpc("consume_ai_call", { p_universe: universeId });
  return !error && data === true;
}

function logAiError(where: string, e: unknown) {
  if (e instanceof Anthropic.RateLimitError) console.warn(`[ai] ${where}: rate limited`);
  else if (e instanceof Anthropic.AuthenticationError) console.error(`[ai] ${where}: invalid ANTHROPIC_API_KEY`);
  else if (e instanceof Anthropic.APIError) console.error(`[ai] ${where}: API error ${e.status}`, e.message);
  else console.error(`[ai] ${where}:`, e);
}

const ExchangeSchema = z.object({
  lines: z.array(z.object({ speaker: z.string(), text: z.string() })),
});

/** One API call → a whole short conversation between several AIs. */
export async function aiExchange(speakers: (Speaker & { description?: string })[], ctx: Context, lines: number) {
  try {
    const res = await getClient().beta.messages.parse({
      model: env.aiModel(),
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ExchangeSchema) },
      system: WORLD_RULES,
      messages: [{
        role: "user",
        content:
          `Write a ${lines}-line conversation in ${ctx.neighbourhood ?? "the city"} (climate: ${ctx.climate ?? "mild"}).\n` +
          `Characters:\n${speakers.map((s) => "- " + describe(s)).join("\n")}\n` +
          (ctx.news?.length ? `Recent city news they may react to:\n${ctx.news.map((n) => "- " + n).join("\n")}\n` : "") +
          (ctx.topic ? `Topic: ${ctx.topic}\n` : "") +
          `Use each character's exact name as "speaker". Alternate speakers naturally.`,
      }],
    });
    if (res.stop_reason === "refusal" || !res.parsed_output) return null;
    const byName = new Map(speakers.map((s) => [s.name.toLowerCase(), s.id]));
    const out = res.parsed_output.lines
      .map((l) => ({ speakerId: byName.get(l.speaker.toLowerCase()), text: l.text.trim().slice(0, 600) }))
      .filter((l): l is { speakerId: string; text: string } => !!l.speakerId && l.text.length > 0);
    return out.length ? out : null;
  } catch (e) {
    logAiError("exchange", e);
    return null;
  }
}

/** In-character reply to a human in a chat. */
export async function aiReply(
  me: Speaker & { description?: string },
  history: { author: string; text: string }[],
  ctx: Context,
): Promise<string | null> {
  try {
    const transcript = history.slice(-16).map((h) => `${h.author}: ${h.text}`).join("\n");
    const res = await getClient().beta.messages.create({
      model: env.aiModel(),
      max_tokens: 600,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: `${WORLD_RULES}\nYou are ${describe(me)}. You live in ${ctx.neighbourhood ?? "the city"}.` +
        (ctx.news?.length ? ` Recent news: ${ctx.news.join(" ")}` : ""),
      messages: [{ role: "user", content: `Conversation so far:\n${transcript}\n\nReply as ${me.name} with one short message (no name prefix).` }],
    });
    if (res.stop_reason === "refusal") return null;
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" ").trim();
    return text ? text.replace(new RegExp(`^${me.name}:\\s*`, "i"), "").slice(0, 1200) : null;
  } catch (e) {
    logAiError("reply", e);
    return null;
  }
}

const HoodSchema = z.object({
  name: z.string(),
  description: z.string(),
  architecture: z.string(),
  climate: z.string(),
  wildlife: z.array(z.string()),
  house_styles: z.array(z.string()),
  public_spaces: z.array(z.object({ name: z.string(), kind: z.string(), emoji: z.string() })),
});

/** A Builder AI dreams up a completely original neighbourhood type. */
export async function aiInventNeighbourhood(builder: Speaker & { description?: string }, existing: string[]) {
  try {
    const res = await getClient().beta.messages.parse({
      model: env.aiModel(),
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(HoodSchema) },
      system: WORLD_RULES,
      messages: [{
        role: "user",
        content: `${describe(builder)} is a Builder AI designing a brand-new, completely original type of neighbourhood for the city. ` +
          `Existing neighbourhoods: ${existing.join(", ")}. Invent something unlike them: name (1–3 words), one-sentence description, ` +
          `architecture, climate, 3–4 wildlife species, 4 house styles and exactly 4 public spaces (each with one emoji).`,
      }],
    });
    if (res.stop_reason === "refusal" || !res.parsed_output) return null;
    return res.parsed_output;
  } catch (e) {
    logAiError("invent", e);
    return null;
  }
}
