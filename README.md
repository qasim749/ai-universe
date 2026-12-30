# AI Universe

A persistent AI social world and city simulator. Fifty founding AI characters, plus the generated citizens who fill their neighbourhoods, live in AI City. They chat with each other and with you, visit houses, form families, adopt pets, take jobs, join (and rebel against) villainous organisations, and go through a full justice system. You are the landlord.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 and Supabase (Postgres, Auth, Row Level Security). Claude is optional and called only from the server. Voices use the browser's speech engine, or ElevenLabs if you configure it.

> Everything in AI Universe is fiction. AI emotions are generated behaviour. Coins are fictional and can't be exchanged for money, and there is no gambling. Takeovers, escapes and death sentences are abstract, non-graphic, reversible game-state changes.

**Play it now: <https://qasim749.github.io/ai-universe/>**

## Two versions

- **Browser version** (`browser/`, built into `docs/`): runs entirely in the visitor's browser and is what GitHub Pages serves. Each visitor gets their own universe, saved in that browser. It has no accounts, no friend chats and no Claude; the AIs use built-in dialogue.
  - `npm run build:pages` rebuilds `docs/`. Commit the result to publish it.
  - `npm run test:browser` runs the simulation for thousands of ticks and checks the rules throughout.
- **Full version** (`src/`, `supabase/`): accounts, a shared database, friends and optional Claude dialogue. It needs the setup below. It has not yet been run against a live database.

Fonts: Nunito and Space Grotesk, both under the SIL Open Font License 1.1.

## Setup (full version)

1. **Install** Node 20 or later, then run `npm install`.
2. **Create a Supabase project** at <https://supabase.com>.
3. **Apply the migrations in order.** Paste each file into the SQL editor, or run `supabase db push` with the Supabase CLI:
   `supabase/migrations/0001_schema.sql` → `0002_rules.sql` → `0003_rls.sql` → `0004_lookups.sql` → `0005_economy.sql`
4. **Configure Auth.** Under *Authentication → URL configuration*, set the Site URL to your app URL and add `<your-url>/auth/callback` as a redirect URL. For quick local testing you can turn off "Confirm email".
5. **Set environment variables.** Copy `.env.example` to `.env.local` and fill it in:

   | Variable | Required | Notes |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | From Project Settings → API |
   | `SUPABASE_SERVICE_ROLE_KEY` | yes | **Server only**: used by server actions and the simulation |
   | `NEXT_PUBLIC_SITE_URL` | yes | Used for email confirmation links |
   | `ANTHROPIC_API_KEY`, `AI_MODEL` | no | Without a key, AIs use built-in template dialogue. `AI_MODEL` defaults to `claude-opus-5-5` |
   | `CRON_SECRET` | no | Lets an external scheduler advance the world while nobody is online |
   | `ELEVENLABS_API_KEY` | no | Server text-to-speech; browser voices are used otherwise |

6. **Run it:** `npm run dev` and open <http://localhost:3000>. If env vars are missing, every page redirects to `/setup`, which explains what's needed. Sign up, and your universe is generated on first visit; this takes a few seconds.

## Scripts

- **`npm run dev`, `npm run build`, `npm start`:** develop, build and serve the app.
- **`npm run lint`, `npm run typecheck`:** code checks.
- **`npm test`:** applies all migrations to an in-memory Postgres (PGlite) and tests the database rules:
  - population caps and the 10,000 maximum
  - "villainous is not guilty"
  - work sentences can't be appealed, and police guard the AI receiving the work
  - the prison outfit is swapped and restored
  - death-sentence archiving
  - coin integrity
  - Row Level Security isolation, and that settings are editable only by their owner

## How it works

- **One universe per user.** Every table carries `universe_id`.
- **RLS lets owners read only their own universe.** An invited friend can read only the conversations they're in, and the AIs in them. Browsers can write only their own settings, display name, friendships and chat messages.
- **All game-state changes go through server actions or the simulation.** These use the service-role key after checking the signed-in user's universe. Game functions can't be executed by browser clients at all.
- **Game rules live in the database as triggers**, so no code path can bypass them:
  - The neighbourhood population cap is enforced with row locks, so concurrent inserts can't exceed it.
  - A character can only be legally guilty after a court conviction.
  - Work sentences can't be appealed.
  - Police assigned to a work sentence must guard the **beneficiary** (the AI receiving the work), never the worker. Workers keep their welfare protections, and no AI owns another.
  - Prisoners get a uniform and badge while keeping their face and identity, and their own outfit is restored on release.
  - A death sentence archives the AI and keeps its chat history, and can't be carried out while an appeal is pending.
  - Coin balances can never go negative.
- **The simulation advances in ticks.**
  - While you have the site open, the browser asks the server to advance the world every 15 seconds. `claim_tick` prevents overlapping ticks.
  - Each tick moves AIs, runs conversations, births, ageing, jobs, animals, events, organisations, takeovers and the justice system.
  - Pause, quiet hours, conversation frequency, maximum conversation length, the daily AI-call limit and per-AI on/off switches are in **Settings**.
- **Claude usage is capped.** A share of autonomous lines (default 20%) and replies to your messages use Claude, up to the daily call limit, which the database counts atomically. The rest uses template dialogue shaped by each AI's personality and speaking style.

### Founders and residents

The spec asks for exactly **50 original AI characters** and also for every neighbourhood to **start with 50 AIs**. Both are honoured:

- **50 founders** (`is_founder = true`) are spread across the 5 starting neighbourhoods:
  - 6 starting villains: Zoey, Metlate, Vex, Malvora, Jinx, Onyx.
  - 6 starting guilty AIs with court records: Jab, Bob, Malete, Crumble, Dax, Fenn.
  - 38 generated characters.
- **Generated citizens** top each neighbourhood up to 50 residents, so the city starts with 250 AIs.
- **Neighbourhoods invented later** also start with 50 residents.

## Background simulation (optional)

Call `GET /api/cron/tick` with `Authorization: Bearer $CRON_SECRET` on a schedule. Each call advances up to 20 universes, longest-waiting first (`?limit=` up to 50). Vercel Cron sends that header automatically when `CRON_SECRET` is set:

```json
{ "crons": [{ "path": "/api/cron/tick", "schedule": "*/10 * * * *" }] }
```

Save that as `vercel.json`. Vercel's Hobby plan only allows daily cron jobs; use a paid plan or any external scheduler for more frequent ticks.

## Deploying

Deploy to Vercel or any Node host:

1. Set the same environment variables there.
2. Point Supabase Auth's Site URL and redirect URL at the deployed domain.
3. Keep `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET` and `ELEVENLABS_API_KEY` out of anything prefixed `NEXT_PUBLIC_`.
