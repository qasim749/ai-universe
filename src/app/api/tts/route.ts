import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({ characterId: z.string().uuid(), text: z.string().min(1).max(600) });
// A small set of stock cloud voices; each AI maps to one deterministically.
const STOCK = ["21m00Tcm4TlvDq8ikWAM", "AZnzlk1XvdvUeBnXmlld", "EXAVITQu4vr4xnSDxMaL", "ErXwobaYiN019PkySvjV", "MF3mGyEYCl7XYWbV9V6O", "TxGEqnHWrfWFTfGW9XjX", "VR6AewLTigWG4xSOukaG", "pNInz6obpgDQGcFmaJgB", "yoZ06aMxZJJ28mfd3POQ"];

/** Optional server-side TTS (key stays on the server). Falls back to browser speech when not configured. */
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const key = env.ttsKey();
  if (!key) return NextResponse.json({ error: "server TTS not configured" }, { status: 501 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  // RLS: the user must be able to see this character.
  const supabase = await createClient();
  const { data: c } = await supabase.from("characters").select("id, voice").eq("id", parsed.data.characterId).maybeSingle();
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
  const voice = c.voice as { providerVoiceId?: string; label: string; pitch: number; rate: number };
  const voiceId = voice.providerVoiceId ?? STOCK[[...c.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % STOCK.length];
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text: parsed.data.text, model_id: "eleven_multilingual_v2" }),
  });
  if (!res.ok) return NextResponse.json({ error: "tts failed" }, { status: 502 });
  return new NextResponse(res.body, { headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600" } });
}
