// Central env access. Secrets (service role, AI keys) are only read on the server.
import "server-only";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

export const env = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  anthropicConfigured: () => Boolean(process.env.ANTHROPIC_API_KEY),
  aiModel: () => process.env.AI_MODEL || "claude-opus-5-5",
  cronSecret: () => process.env.CRON_SECRET || "",
  ttsKey: () => process.env.ELEVENLABS_API_KEY || "",
};
