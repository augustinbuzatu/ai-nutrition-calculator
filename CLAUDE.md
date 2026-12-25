@AGENTS.md

# AI Nutrition Calculator

Augustin's personal and portfolio project (Cybernetics student, ASE Bucharest; works on Windows). A mobile-first web app: describe meals in plain language, in English or Romanian, and get calories and macros. The LLM will only turn text into structured data; all math is deterministic, unit-tested TypeScript.

## Working together

- Talk to Augustin in Romanian. Code, comments, commits, PRs and the README are in English. The UI is in English; the meal input will also accept Romanian.
- Act as a senior full-stack developer and mentor: write the code step by step and explain the decisions. Mark notes with 🎯 (worth remembering), ⚠️ (pitfall) and 💼 (interview angle).
- Propose major changes before making them. "Treci la următorul PR/merge" means: implement the next roadmap task and open a PR. The PR is the approval gate.
- One PR per task, from the branch the session assigns, into `main`. Augustin merges, preferably with "Rebase and merge". Reset the branch onto `origin/main` before each new task.
- Commits: Conventional Commits, small and topical, with `Augustin <augustinbuzatu@gmail.com>` as the only author and no trailers. PR descriptions end after the testing section, with no footer.
- Never schedule check-ins (`send_later`, triggers) or subscribe to PR activity: they cost money. Augustin says when he has merged.
- Never ask for keys, tokens or passwords in the chat. The `sb_secret_` key and `GROQ_API_KEY` never go into code, `NEXT_PUBLIC_` variables, the chat or GitHub. `.env.local` is gitignored. `.env` is committed and holds only the shared Supabase project's public URL and publishable key (project `ngwijmxzhulvcijtoyzx`): both are public by design, unlike every other key.

## Stack

Next.js 16 (App Router, Server Components, Server Actions, React Compiler) · React 19 · TypeScript (strict) · Tailwind CSS v4 (configured in CSS) · shadcn/ui (base-nova, Base UI primitives) · Zod 4 · Supabase (Postgres with RLS, Auth with email and password, `@supabase/ssr`) · Vercel AI SDK 7 + Groq's free plan (`openai/gpt-oss-120b` reads meals, `openai/gpt-oss-20b` reads restaurant sites) · Vitest · PGlite · ESLint 9 · Prettier · GitHub Actions.

## Commands

`node scripts/make-icons.mjs` redraws the app icons (`public/`, `src/app/icon.png`, `apple-icon.png`) · `start.cmd` (Windows, double-click) or `npm run app`: checks Node.js, installs what is missing, asks once for the Groq key, starts the app · `update-database.cmd` or `npm run db:push`: applies new migrations to the shared project · `npm ci` · `npm run dev` · `npm run build` · `npm run lint` · `npm run typecheck` (runs `next typegen` first) · `npm test` · `npm run format` / `format:check` · `npm run db:types` (regenerates `src/lib/supabase/database.types.ts` from the linked project) · `npm run eval` (grades the parser and the lookup against the real models; needs `GROQ_API_KEY`; `npm run eval -- lookup` runs one).

CI runs `format:check`, `lint`, `typecheck`, `test` and `build`. Run all five before pushing; `build` must pass without `.env.local`.

## Where things are

- `start.cmd` → `scripts/run.ps1` (Node.js via winget, for Windows PowerShell 5.1) → `scripts/start.mjs` (port, `npm ci` when the lockfile changed, Supabase settings, AI key, `next dev`, browser). `update-database.cmd` → `scripts/update-database.mjs`. Their pure checks are in `scripts/setup.mjs`, tested in `npm test`, including a test that keeps secrets out of `.env`.
- `.env`: committed, the shared Supabase project's public settings. `.env.local` (gitignored, from `.env.example`): the Groq key, and overrides such as a local Supabase.
- `src/proxy.ts`: Next 16's name for middleware. Refreshes the Supabase session and sends signed-out visitors to `/login` (rules in `src/lib/auth/routes.ts`).
- `src/lib/supabase/`: `createClient()` for the server, env config, generated database types.
- `src/lib/auth/`: Server Actions (sign in, sign up, sign out), credential validation and error messages, `getCurrentUser()` / `requireUser()`.
- `src/lib/profile.ts`: `getProfile()` (goals and time zone), cached per request.
- `src/lib/goals/`: limits (mirror the DB constraints), Zod schema, `getGoals()`, `saveGoals()`, and `estimate.ts` (Mifflin-St Jeor calculator, browser only).
- `src/lib/diary/`: `todayIn()` (today's date in the user's time zone), progress status for the stat tiles, `getTodaysDiary()`.
- `src/lib/meals/`: the meal form's rules (`form.ts`, shared by the browser preview and the server), `submission.ts` (reads the log page's cards on the server, with Zod), `getMeal()`, and the `addMeals` / `updateMeal` / `deleteMeal` Server Actions.
- `src/lib/parser/`: `parseMealDescription()` turns a description into the meal form's fields, one set per food, with Groq, and the restaurant or shop each comes from (`place`, described on the schema field); the model's instructions are in `instructions.ts`, the models in `model.ts` (Groq, one model for the parser and another for the lookup, each with its own free quota). `describeMeal` is its Server Action, and `isParserConfigured()` checks for the Groq key.
- `evals/`: the parser's eval set (`cases.ts`, with USDA-based ranges), the grader (`grade.ts`, unit-tested in `npm test`) and the runner (`parser.eval.ts`); the lookup's eval (`lookup.eval.ts`, foods with the values their sites publish); `usage.ts` records tokens and time for both reports. Their own Vitest config.
- `src/components/log-meal-form.tsx` and `meal-card.tsx`: the log page, where a description becomes one editable card per food.
- `src/lib/foods/`: step 2 of reading a meal. `queries.ts` searches the cache (`search_foods`) and saves to it; `cache.ts` decides, purely, which match is the same food (`SAME_FOOD_SIMILARITY`, same numbers) and applies its values, working out one piece from values per 100 g; `lookup.ts` is the lookup (the model chooses a product page from the site's list, the app opens it, the model reads the values); `pages.ts` fetches pages, turns sitemaps and HTML into paths and text, and keeps each site's product list for an hour; `published.ts` checks the answer in code; `places.ts` lists the sites the app can read (KFC, McDonald's) and how they publish. `resolveMeals()` runs cache, then lookup for foods from those places, for `describeMeal`, keeping estimates when a step fails.
- `src/lib/ai/`: who may use the AI. `access.ts` asks the database (`getAiAllowance()`, `takeAiUse()`); `limits.ts` maps its answers to results and messages. The rules live in the `ai_access` migration: `ai_access` (approved accounts), `ai_limits` (one row), `ai_usage`, and the `use_ai` and `ai_allowance` functions.
- `src/lib/auth/demo.ts`: the shared demo account (`DEMO_EMAIL`, `DEMO_PASSWORD`, server only); `signInAsDemo` is in `actions.ts`.
- `src/app/manifest.ts`, `src/components/install-hint.tsx`: installing on a phone. `src/app/not-found.tsx`, `error.tsx`, `global-error.tsx`: the error pages.
- `src/lib/input.ts`: `parseNumberInput()` (strict numbers, decimal comma) and `isKeyOf()`.
- `src/components/form-field.tsx`: `FormField` and `describedBy()`, used by every form.
- `src/lib/nutrition/`: food schemas, nutrient scaling and summing (`calculate.ts`), plausibility checks (`check.ts`: physical limits, Atwater 4/4/9).
- `src/app/`: `/` dashboard (today's totals and meals; redirects to `/goals` until both goals are set), `/goals`, `/login`, `/signup`, `/auth/confirm` (PKCE code exchange), `/log` (describe a meal or add foods by hand, then save them together), `/meals/[id]` (edit or delete one).
- `supabase/migrations/`: schema as SQL. `supabase/tests/`: RLS and constraint tests in PGlite.

## Conventions

- Domain logic is pure functions with unit tests. Prefer result types (`{ ok: true, … } | { ok: false, … }`) over exceptions. Round only for display.
- Server Actions are public endpoints: call `requireUser()` and validate on the server, with Zod or with the plain parsers a form shares with the browser (`src/lib/meals/form.ts`). Data functions check auth themselves; the proxy is a convenience and RLS is the security boundary.
- Every table has RLS, grants follow least privilege, and policies use `(select auth.uid())`. App limits mirror DB check constraints, and a PGlite test ties the two together.
- Data functions return only the fields pages need, with app names, not column names.
- Forms use `useActionState` with a Server Action. Fields that must survive an error are controlled: React resets forms after submit, and Base UI warns when `defaultValue` changes. When an action's result feeds local state (the log page's cards), call it from an event handler inside `startTransition` instead.
- Number fields use `type="text"` with `inputMode` and strict parsing, never `z.coerce.number()`.
- Keep Zod out of client components; client-side checks are plain functions.
- Every model call takes a use first, even on the free plan, whose daily requests are the limit: `takeAiUse("description")` before the parser, `takeAiUse("lookup")` before the lookup. A refusal or a failed check means no call (fail closed). Check what costs nothing (`descriptionProblem()`, a place the app cannot read) before taking a use.
- The LLM only reads text and recalls typical values, never does math. Its answer is untrusted input: a strict schema with types only, then the meal form's rules, food by food.
- The lookup reads pages the app does not control. The app fetches them itself, and opens only a path from the site's own list. Values count only after code checks them (`checkPublishedFood`): the page is on the place's official site, the energy, protein and serving size appear in the text the model read, the basis is the one the site publishes in, servings count the right pieces, and the values are plausible. Never loosen these for a better score. Code does what code can (fetching, cutting, checking); the model only chooses and reads.
- Tests never call a real model: use `MockLanguageModelV4` from `ai/test`, or stub `fetch` to check the request sent to the provider. Only `npm run eval` calls a real model, on request, never in CI.
- After changing the parser's instructions, schema or model, run `npm run eval` and compare with the last report.
- Comments explain why, briefly. Prettier formats everything, with LF line endings.
- Mobile-first, phone-width column (`max-w-md`). Check 360 px and dark mode.

## Pitfalls already hit

- Read `node_modules/next/dist/docs/` before using a Next.js API. `LayoutProps` and `PageProps` are global types created by `next typegen`.
- `createClient()` calls `cookies()` before reading env vars, so pages are dynamic and the build needs no Supabase keys.
- On the server, use `getClaims()` (it verifies the JWT), never `getSession()`.
- `z.email().trim()` validates before trimming: use `z.string().trim().pipe(z.email())`.
- Supabase (bcrypt) limits passwords to 72 bytes, not 72 characters.
- `"toString" in {}` is true: use `Object.hasOwn` to check keys.
- Functions named `useX` are treated as hooks by React and the React Compiler.
- Stay on ESLint 9: `eslint-plugin-react` breaks on ESLint 10.
- In Playwright, `[role=alert]` also matches Next's route announcer, and `button[type=submit]` matches the header's Sign out button: scope selectors to `main`. `text=` matches any substring, case-insensitively: use `getByRole` for buttons.
- `pkill -f "next dev"` also kills the shell running it: stop processes by PID.
- The server runs in UTC: compute "today" with `todayIn(timeZone)`, never from `new Date().toISOString()`.
- `formatNumber` shows at most 3 decimals, which already hides floating-point noise; round to display precision with `roundNutrients` after summing.
- "1,200" in a decimal field could be 1200 or 1.2: `parseNumberInput` returns `"ambiguous"` and the form asks.
- Keep a number and its unit together with a non-breaking space (`\u00a0`), or "7.2" and "g" can wrap apart.
- AI SDK 7 differs from older examples: `system` is now `instructions`, and structured output is `generateText` with `output: Output.object(...)`. Read `node_modules/ai/docs/` and `node_modules/@ai-sdk/openai/docs/`.
- Strict Structured Outputs (Groq, OpenAI) need every field: use `.nullable()`, never `.optional()`. On Groq, strict mode does not guarantee the answer: Groq checks it after the model writes it, and refuses one that breaks the schema (`json_validate_failed`).
- Groq's free plan, per model and organization: 10 requests per minute, 100 per day, 8,000 tokens per minute and 200,000 per day (December 2026). A description takes about 1,600 tokens, so 100 requests a day is the real limit: an eval run uses 25 of them, the app's daily limit for everyone stays below 100, and lookups should run on another model (`openai/gpt-oss-20b` has its own quota). The eval config runs one case at a time. Set Groq's effort in `providerOptions.groq.reasoningEffort`.
- gpt-oss writes non-breaking spaces in names ("Big\u00a0Mac"), which match nothing typed: `plainSpaces()` in the parser turns them into plain spaces.
- At medium effort, `gpt-oss-20b` sometimes writes the JSON schema before its answer, and Groq refuses it. The lookup runs at low effort, which chose and read everything right. `qwen/qwen3.8-27b`, the plan's other text model, missed values on 2 of 5 pages. Groq's free plan on this key has only these and `gpt-oss-120b` (December 2026).
- Told how much was eaten ("3 × 1 strip"), the lookup model gave 3 strips' weight as one piece's: the lookup gives it only what one serving is, and `pieceCount()` refuses a piece's weight that counts several.
- `www.mcdonalds.ro` turns programs away (Akamai, 403, whatever the User-Agent); `mcdonalds.ro` serves the same pages. The sitemap lists www: `places.ts` fetches from `origin`.
- kfc.ro has answered its sitemap, now and then for a few minutes, with a page that lists no products (status 200): `listProducts()` keeps each site's last good list for an hour, and the lookup reports "could not be read right now" when there is none.
- Groq answers a rate limit with `retry-after`, which the AI SDK waits for, up to its retries and the call's `timeout`. A lookup takes about 3,000 tokens, so 8,000 a minute is two or three lookups: the lookup eval pauses between foods.
- Keys for this environment go under Environment variables (caret after the session title, then Edit cloud environment). A new variable shows up in new sessions, or once the session's VM restarts.
- Keep the `ai` and `@ai-sdk/*` packages on matching releases: a provider built on a newer `@ai-sdk/provider` fails the type check.
- Under a coding agent, Vitest's default reporter hides what passing tests log: the eval config sets `reporters: ["default"]`, or a run where every case passes prints no report.
- Extensions live in the `extensions` schema. Functions with `search_path = ''` must qualify them: `extensions.similarity`, `operator(extensions.%)`, `extensions.gin_trgm_ops`. PGlite loads extensions on request: add a new one to `createTestDatabase()` in `supabase/tests/database.ts`.
- Trigram `word_similarity` scores "Coca-Cola" against "Coca-Cola Zero" as 1.0. Use `similarity`, a high bar and equal numbers before trusting a fuzzy match (`src/lib/foods/cache.ts`).
- Generated types make every column a function returns non-null. Type RPC rows with their real nullability (`SearchRow` in `src/lib/foods/cache.ts`).
- `foods.search_text` is a stored generated column: changing `food_search_text()` needs the column dropped and added again.
- Models are sensitive to any new sentence in the parser's instructions: a `place` rule there broke bread, the apple or raw rice, depending on where it went. The same rule as the schema field's `.describe()` broke nothing. Prefer field descriptions for new fields, and measure over several eval runs.
- A model that does not read the page invents values: the old web-search agent answered from search snippets with 170 kcal for strips published at 252. The checks require every reported number in the text the model was given.
- Restaurants publish per country: KFC Romania's strips weigh 30 g, elsewhere up to 47 g. Eval ranges for chains come from the Romanian site, with the source in a comment.
- Browsers fetch the web app manifest without cookies: `/manifest.webmanifest` is public in `src/lib/auth/routes.ts`, or the proxy would send it to `/login` and phones could not install the app.
- A flag users must not set never goes in `profiles`, which they may update: it gets its own table with no user grants, read through a `security definer` function (`ai_access`).
- Windows PowerShell 5.1 reads a `.ps1` without a BOM in the system code page: keep `scripts/run.ps1` ASCII-only. `.cmd` and `.ps1` files are CRLF (`.gitattributes`); everything else LF.
- On Windows, Node cannot spawn `npm` (a `.cmd`) without `shell: true`. Run Next and the Supabase CLI with `process.execPath` and their JS entry files instead: no shell, same on every system.
- `readline/promises` `question()` loses piped lines that arrive before it is called: read answers through the interface's async iterator (`scripts/start.mjs`).
- For a serving, the model sometimes gives the values of 100 g, mostly at low effort. Telling it that a serving's values are for the whole serving only moved the mix-up to other foods (README, Baseline). Judge instruction changes over several eval runs, at the effort the app uses.

## Verifying changes

- Unit tests, then mutation testing: break the code on purpose, confirm a test fails, restore it.
- End-to-end on a local Supabase (Docker works in the cloud container):
  1. Start `dockerd` in the background.
  2. `npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,realtime,storage-api`
  3. Write `.env.local` from `npx supabase status -o env` (local keys only): it overrides the shared project in `.env`. Delete it when done.
  4. Run `next dev` and drive the flows with Playwright (`/opt/node22/lib/node_modules/playwright`). Confirmation emails arrive in Mailpit at `http://127.0.0.1:54324`.
     With `GROQ_API_KEY` set, the AI flow runs on real Groq, for free: mind the 100 requests a day per model. To test the cache, add catalog rows as the server would, through `docker exec -i supabase_db_ai-nutrition-calculator psql -U postgres`: rows without `created_by` form the shared catalog.
     To test the AI flow without a key, run a small fake of Groq's Chat Completions API (canned answers by keyword) and add `GROQ_API_KEY=gsk_fake` and `GROQ_BASE_URL=http://127.0.0.1:4010/v1` to `.env.local`: `groqProvider()` reads `GROQ_BASE_URL`.
  5. Run `npx supabase stop` when done.
- Take screenshots at 360 and 390 px, in light and dark mode.

## Roadmap

- Done:
  - Stage 0, setup and CI.
  - Stage 1, nutrition math.
  - Stage 2, schema with RLS and email sign-in.
  - Task 3.1, onboarding with daily goals.
  - Task 3.2, goals calculator.
  - Task 3.3, dashboard progress and today's meal list from real entries.
  - Task 3.4, add, edit and delete meals manually (works without AI).
  - Task 4.1, the meal parser: AI SDK + OpenAI with a strict schema.
  - Task 4.2, the log page: a description becomes editable cards, saved together.
  - Task 4.3, the eval set: 22 descriptions graded through the app's own rules (`npm run eval`).
  - Task 4.4, the eval baseline in the README: Claude Haiku 5.5 passes 21 or 22 of 22.
  - Task 5.1, a cache in `foods` with fuzzy search (`pg_trgm`).
  - Final build, PR 1: the web-search agent. A food whose description names a restaurant or shop gets that place's published values, checked in code and kept in the cache as the user's own food. 25 eval cases; the baseline is in the README.
  - Final build, PR 2: launch readiness. The AI only for approved accounts (`ai_access`), daily limits per user and for everyone (`ai_limits`, defaults 30/10 and 200/20), a shared demo account, installing on a phone, error pages.
  - Final build, PR 1.1: setup in two steps on Windows (download, double-click `start.cmd`), and one Supabase project for every copy (Augustin's choice: one project, Windows only, Node installed by winget after asking).
- Website (Augustin's plan, December 2026): a free website and nothing else, for him, his family and recruiters (a few requests a day). No Claude or OpenAI, no approval, no Windows setup.
  - PR A, done: Groq's free plan reads the meals (`openai/gpt-oss-120b`); OpenAI is gone; Claude stays only for the web-search agent until PR A2. Gemini's free tier was ruled out: Google's terms allow only paid services for apps used in the EEA. Baseline: 20 of 25 in both runs, with portions guessed low (README).
  - PR A2, done: free lookups on KFC's and McDonald's own sites. The app lists the product pages from the sitemap, `gpt-oss-20b` chooses the page, the app opens it, `gpt-oss-20b` reads the values, and code checks them. Claude and `@ai-sdk/anthropic` are gone. Baseline: 8 of 8 lookup cases in 2 of 3 runs, the miss kfc.ro's (README). Groq's own web search was $5 per 1,000 searches and is not confirmed free.
  - PR B (next): Google sign-in only (no email and password: Supabase's free email limits are very low), "Try the demo" kept, no `ai_access` approval, 10 descriptions per user per day and 100 for everyone.
  - PR C: deploy on Vercel (Hobby), the live link in the repository's About and README, a weekly GitHub Action that keeps the free Supabase project from pausing, remove the Windows setup, and a checklist for what only Augustin can do (Vercel, the Google OAuth client, Supabase auth settings, keys).
- Later, as updates: Open Food Facts for branded products (it answers, with values per 100 g, but "Zuzu" is a brand, not a place: the parser needs a `brand` field and its own eval runs); more restaurants in `places.ts`, where a site has a sitemap and values as text; matching cached foods on the official product name (the parser names a food differently from one description to the next); USDA FoodData Central; source badges; Phase 2 (charts and history, barcode scanning, a Python FastAPI service for predictions).
