export const metadata = { title: "Setup" };

export default function Setup() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="h1">Set up AI Universe</h1>
      <p className="mt-2 text-muted">{configured ? "Supabase is configured — head to the home page." : "This deployment isn't connected to Supabase yet."}</p>
      <ol className="mt-6 list-decimal space-y-3 pl-5 text-sm">
        <li>Create a Supabase project and run the SQL files in <code>supabase/migrations</code> in order (or <code>supabase db push</code>).</li>
        <li>Copy <code>.env.example</code> to <code>.env.local</code> and fill in the Supabase URL, anon key and service-role key.</li>
        <li>Optionally add <code>ANTHROPIC_API_KEY</code> for AI-written dialogue and <code>ELEVENLABS_API_KEY</code> for cloud voices. Without them, the city runs on built-in dialogue and browser speech.</li>
        <li>Restart the server and sign up — your universe is created automatically.</li>
      </ol>
    </main>
  );
}
