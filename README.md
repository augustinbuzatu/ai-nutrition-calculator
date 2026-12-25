# AI Nutrition Calculator

[![CI](https://github.com/augustinbuzatu/ai-nutrition-calculator/actions/workflows/ci.yml/badge.svg)](https://github.com/augustinbuzatu/ai-nutrition-calculator/actions/workflows/ci.yml)

Log your meals in plain language, in English or Romanian, and get accurate calories and macros.

> _"I had 150 g of grilled chicken breast and 200 g of cooked rice"_
> _"am mâncat 3 crispy de la KFC"_

## How it works

LLMs are great at understanding language and bad at arithmetic, so this app splits the job:

1. **Parse**: an LLM turns free text into structured data (food, amount, unit), enforced with Structured Outputs and validated with Zod.
2. **Resolve**: nutrition values come from trusted sources: a local cache, the values restaurants publish on their own sites, USDA FoodData Central and Open Food Facts. The cache and the restaurant sites are wired in: a food from KFC or McDonald's gets the values the restaurant publishes. Other food is still estimated by the LLM, and step 3 checks it.
3. **Validate**: every value is checked against physical limits and the Atwater factors (4/4/9 kcal per gram of protein/carbs/fat).
4. **Calculate**: all math is done by deterministic, unit-tested TypeScript. The model never does arithmetic.

## Tech stack

- **Now:** Next.js 16 (App Router, Server Actions, React Compiler) · TypeScript · Tailwind CSS v4 · shadcn/ui · Zod · Supabase (PostgreSQL with Row Level Security, Auth with email and password) · Vercel AI SDK + Groq's free plan (`gpt-oss-120b` reads meals, `gpt-oss-20b` reads restaurant sites) · Vitest · PGlite · ESLint · Prettier · GitHub Actions
- **Planned:** Google sign-in · Vercel

## Getting started

On Windows, two steps:

1. Get the code: on GitHub, **Code → Download ZIP**, and unzip it. Or `git clone` it.
2. Double-click **`start.cmd`**. In VS Code, **Ctrl+Shift+B** does the same. It:
   - installs Node.js with winget, after asking, if it is missing or older than 22;
   - installs the dependencies, the first time and whenever they change;
   - the first time, asks for a free Groq API key, which stays on that computer in `.env.local`; press Enter to skip it, and meals are added by hand;
   - starts the app and opens [http://localhost:3000](http://localhost:3000).

   If Windows asks whether to run a file from the internet, choose to run it.

On macOS or Linux, install Node.js 22 or newer, then run `npm run app`.

There is no Supabase account to create: every copy uses the maintainer's Supabase project, whose public settings are committed in `.env`. The publishable key there only allows what row level security allows, and a test keeps secrets out of that file.

### For the maintainer

- **New migrations:** double-click `update-database.cmd`, or run `npm run db:push`. The first time it signs in to Supabase in the browser and asks for the database password. Then it links the project named in `.env` and applies `supabase/migrations/`.
- **The Supabase dashboard,** under Authentication → URL Configuration: the Site URL, and `http://localhost:3000/**` among the Redirect URLs, so confirmation emails come back to local copies.
- **The Groq console:** the API key (console.groq.com → API Keys, free, no card), and the free plan's limits under Settings → Limits.
- **Turning the AI on for someone:** after they sign up, open Table Editor → `ai_access` → Insert row. Paste their `user_id` (Authentication → Users) and, optionally, a `note` such as "Mama". Deleting the row turns it off.
- **The daily limits:** Table Editor → `ai_limits`, one row. Changes apply at once, with no deploy.
- **The demo account:** create a user under Authentication → Add user (auto-confirmed), give it an `ai_access` row, and put its email and password in `DEMO_EMAIL` and `DEMO_PASSWORD` on the server. The login page then shows "Try the demo".

## Scripts

| Command             | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `npm run app`       | What `start.cmd` runs: checks, installs, and starts the app         |
| `npm run dev`       | Starts the development server with hot reload                       |
| `npm run build`     | Creates the production build                                        |
| `npm run lint`      | Runs ESLint                                                         |
| `npm run typecheck` | Generates route types, then runs the TypeScript compiler            |
| `npm test`          | Runs the unit tests once (`npm run test:watch` reruns them on save) |
| `npm run format`    | Formats every file with Prettier (`format:check` only checks)       |
| `npm run db:push`   | Applies new migrations to the project in `.env` (maintainer)        |
| `npm run db:types`  | Regenerates the database types from the linked Supabase project     |
| `npm run eval`      | Grades the parser and the lookup against the real models (Groq key) |

CI runs `format:check`, `lint`, `typecheck`, `test` and `build` on every push and pull request.

## Database

The schema lives in `supabase/migrations/` as plain SQL, versioned with the code:

- `profiles`: one per user, created at sign-up; daily goals stay empty until onboarding.
- `foods`: nutrition facts as published (per 100 g, per 100 ml or per serving), either in the shared catalog or private to one user, searched by name with `search_foods` (see Foods cache).
- `food_entries`: the food diary, stored as snapshots so later catalog edits never rewrite history.

Row Level Security limits every query to the signed-in user's own rows. `supabase/tests/` runs the migrations in [PGlite](https://pglite.dev) (Postgres in WebAssembly) and checks those rules on every CI run, with no Docker or Supabase project needed.

`src/lib/supabase/database.types.ts` is generated from the schema (`npm run db:types`), so a typo in a table or column name fails the type check instead of failing at runtime.

## Authentication

Email and password sign-in with Supabase Auth, kept in cookies so Server Components can read the session:

- `src/proxy.ts` runs before every page: it refreshes the session and sends visitors who are not signed in to `/login`.
- Sign-in, sign-up and sign-out are Server Actions that validate their input with Zod on the server.
- New accounts confirm their email first; the link lands on `/auth/confirm`, which exchanges its one-time code for a session.

The proxy is a convenience, not the security boundary: the database checks every query with Row Level Security, whatever the app does.

## Who may use the AI

Anyone can sign up. Reading a meal is free on Groq's plan, but its daily quota is small, and a web lookup still costs money, so the database decides who may use the AI, and how much:

- **Only approved accounts.** The owner adds a row to `ai_access`. It is not a column in `profiles`, which users may update, so nobody can approve themselves; users cannot even read the table. Accounts without it get the manual form, with a note saying why.
- **Daily limits, counted before each call.** By default, 30 descriptions and 10 web lookups per user, and 200 and 20 for everyone together, in `ai_limits`. `use_ai()` takes one use, or says why not, in one statement per counter. Its `uses < limit` check locks the row, so two requests at once cannot both take the last use. The day follows Romania's time zone.
- **The log page shows what is left** ("29 descriptions left today"), and a card says when a lookup was skipped ("Today's lookups are used up, so kfc.ro was not searched and the values are estimated.").
- **When the limits cannot be checked, there is no AI.** A refusal, an unexpected answer or a database error all leave the manual form.

The worst a day can cost, at the default limits, is 20 lookups at up to 5 cents: about $1. The descriptions are free.

### The demo account

"Try the demo" on the login page signs into one shared account, approved like any other and held to the same limits. Its email and password stay on the server (`DEMO_EMAIL`, `DEMO_PASSWORD`), and the button signs in with them, so visitors never see them. The page says it is shared: other visitors see what is logged there.

### On a phone

The app installs on a phone's home screen and opens full screen. It has a web app manifest (`app/manifest.ts`), icons drawn by `scripts/make-icons.mjs`, and Apple's settings for iPhones. Browsers fetch the manifest without cookies, so the proxy lets it through without a session. On a phone, the dashboard explains how to install it, for iPhone or Android, until dismissed.

## Meal parser

`src/lib/parser/` turns a description such as _"150 g piept de pui și 2 ouă"_ into the fields of the manual meal form, one set per food, so the same rules check what the model says and what a person types.

- The model (`openai/gpt-oss-120b`, an open-weight model, on Groq's free plan, through the Vercel AI SDK) reads the text and gives, for each food, a name, an amount, a unit and typical values per 100 g, per 100 ml or per serving. It never multiplies: the calculator does.
- Structured Outputs in strict mode make the answer match a Zod schema. The schema has types only: limits and plausibility are checked food by food afterwards, so one odd value does not throw away the rest.
- The model gives only the unit; the basis (per 100 g, per 100 ml or per serving) follows from it, so the two can never disagree.
- The description is sent as the user's message, apart from the instructions, and the answer is capped at 4,000 tokens. Groq's terms rule out training on what the app sends, and it keeps nothing by default.
- The model reasons at medium effort. The model that read the meals before sometimes gave a whole serving the values per 100 g at low effort, and passed 18 to 20 of the 22 eval cases, against 21 or 22 at medium.
- The tests replace the model with the AI SDK's mock, and `fetch` with a fake Groq API, so they run offline and for free, and check the exact request the app sends.
- Switching providers is one line, since the AI SDK keeps the rest of the code the same: OpenAI, then Claude, then Groq.

On the log page, each food the parser finds becomes a card to check. A card shows the estimate folded, with what the model assumed ("Assumed cooked weight."), and opens by itself when something needs fixing. Foods can also be added by hand, and without an API key that is all the page offers. All the cards are saved together, in one `INSERT`, and each keeps the description it came from, to evaluate the parser later.

## Foods cache and restaurant lookups

`src/lib/foods/` is step 2: before a card shows the model's estimate, the `foods` table is searched for the same food, and the restaurant's site after that. The table holds nutrition facts as their source publishes them; rows without an owner form a shared catalog that only the server writes.

- **Fuzzy search with `pg_trgm`.** Names are compared by their three-letter pieces, after removing diacritics (`unaccent`), case and apostrophes. So "crispy strips kfc" finds "KFC Crispy Strips", and "ciorba de burta" finds "Ciorbă de burtă". A trigram index keeps the search fast as the cache grows, and `search_foods` runs as the caller, so RLS still decides which foods a user sees.
- **A strict bar for using a match.** A wrong match is worse than an estimate. A cached food replaces the model's values only when its name is at least 0.8 alike, has the same numbers ("Lapte 1,5%" is not "Lapte 3,5%"), and has values that fit the amount (per 100 g for grams, per serving for servings). On real names, "KFC Crispy Strip" and "KFC Crispy Strips" score 0.84, "Coca-Cola" and "Coca-Cola Zero" 0.62.
- **The card names the source** ("Values from kfc.ro."). If the cache cannot be searched, every food keeps its estimate.

### Looking food up on the restaurant's own site

When the description names a restaurant ("3 bucăți de pui de la KFC"), the parser marks it as the food's `place`. "O farfurie mare de pui" has none and stays an estimate. If the cache does not hold the food, and the app can read the restaurant's site (KFC and McDonald's Romania, in `places.ts`), it looks the food up, for free:

1. **The app lists the products** from the site's sitemap: about 130 product pages, without menus, buckets and boxes, whose foods the parser lists one by one.
2. **The model chooses the product's page** (`openai/gpt-oss-20b`, which has its own free quota). "KFC Original Recipe chicken" is `pui/kentucky`. Only a page from the list can be opened.
3. **The app opens the page** and keeps its text, cut to about 3,000 characters around the values: KFC's product pages are 1 MB of HTML.
4. **The model reads the values**, exactly as the page writes them, and code checks them. The values count only when:
   - the page is on the restaurant's site, over HTTPS;
   - the energy, protein and the weight of a piece appear in the text the model read;
   - the basis is the one the site publishes in: per 100 g or 100 ml at KFC, per serving at McDonald's;
   - a piece's weight is one piece's, and values per serving are for as many pieces as the serving eaten (McDonald's publishes 4, 6 or 9 McNuggets, never one);
   - they pass the same plausibility checks as the meal form.

   Each check comes from something that went wrong in testing. An earlier agent answered from search snippets with 170 kcal per 100 g for strips that KFC publishes at 252. The model once read a Big Mac's values, published per serving, as per 100 g, and once gave the weight of 3 strips as one strip's, which would have counted 3 strips as 9.

- **The app does the math.** KFC Romania publishes its chicken per 100 g and one piece as 75 g, so the app works out one piece: 186 kcal. The model never converts.
- **The values are kept in the cache**, as the user's own food, so the same food is not looked up again. Private, so a wrong value found for one user never reaches another.
- **Cost:** nothing. A lookup takes two requests and about 3,000 tokens of the lookup model's free plan (100 requests a day, 8,000 tokens a minute). If nothing is found, the card keeps the estimate and says why ("Not found on kfc.ro, so the values are estimated.").
- **Polite to the sites.** The app fetches only the sitemap and the product pages, which both sites' `robots.txt` allow, only when someone logs a meal, and says it is a program in its User-Agent. It reads McDonald's pages without www: www.mcdonalds.ro turns programs away.

**Why code drives and the model only decides.** This replaced a Claude agent that searched the web and opened pages itself, at 1.5 to 5 US cents a lookup. A free model on a free plan cannot browse in a loop: 8,000 tokens a minute is about two pages. So the code does what code can (listing the pages, fetching, cutting a page down to its values, checking), and the model answers only what needs language: which page is this food, and which numbers are its values. Each step is a function with its own tests, and a lookup is two small calls.

Other restaurants keep the model's estimate. One whose site lists its products in a sitemap and shows their values as text is a few lines in `places.ts`.

A known limit: the parser names the same food a little differently from one description to the next ("Pui KFC", "Pui KFC Original Recipe"), and below the 0.8 bar the cache misses it, so the app looks it up again. Matching on the official product name would fix that.

USDA FoodData Central and Open Food Facts will also fill the cache later. The parser eval calls the parser directly, so it still grades the model alone.

## Evals

Unit tests prove the code around the model works; they cannot tell whether the model reads meals well. `npm run eval` runs two evals against the real models (`npm run eval -- parser` or `npm run eval -- lookup` runs one).

The parser eval sends 25 descriptions to the real model and grades each answer the way the app would use it, through the meal form's rules and the calculator:

- **Structure:** the right number of foods, and the amount when the description states it (150 g stays 150 g, "2 ouă" is 2 servings).
- **Values:** what each food adds, in kcal and protein, within a range built from USDA FoodData Central values. The ranges are wide on purpose, to catch gross errors (kJ for kcal, raw rice read as cooked, a portion counted twice), not a few percent.
- **Hard cases:** Romanian dishes (mici, sarmale, ciorbă de burtă), decimal commas, household measures, restaurants and shops (whose names decide where to search), text that tries to give the model orders, and text with no food at all.

The report lists what the model found for each case, with what one serving is ("2 servings of “1 ou”"), then the score, the tokens and the time per call. `EVAL_MODEL=qwen/qwen3.8-27b npm run eval -- parser` compares another Groq model. The evals never run in CI: they use up the free daily quota, and their answers vary from run to run. On Groq's free plan they run one case at a time, within its tokens per minute. The grading code itself is unit-tested.

The lookup eval looks 8 foods up on the real sites, and compares what the app would keep with what the sites publish, number for number: KFC's strips and chicken (per 100 g, with one piece's weight), a Big Mac, medium fries, a McPuișor and 6 McNuggets (per serving), McNuggets eaten one by one (whose values per serving must not be used), and a pizza KFC does not sell. A failed case shows what the model answered at each step. It pauses half a minute between foods, within the 8,000 tokens a minute.

### Baseline

**The lookup:** `openai/gpt-oss-20b` at low effort, December 2026, 8 foods over 3 runs:

| Foods right (of 8)  | Cost per run | Tokens per call (average) | Time per call (average) |
| ------------------- | ------------ | ------------------------- | ----------------------- |
| 8 in 2 runs, 7 in 1 | free         | about 1,400 in, 100 out   | 0.3 s                   |

The one miss was the site's, not the model's: for KFC's chicken, half a minute after the strips, kfc.ro's sitemap listed no products, as it had once before. The app now keeps each site's product list for an hour, and the next run read all 8 again. A run takes 13 to 15 of the 100 requests a day, which is why the eval runs rarely.

It got there in steps. At medium effort, `gpt-oss-20b` sometimes wrote the JSON schema before its answer, which Groq then refused; at low effort it never did, and chose every page right. `qwen/qwen3.8-27b`, the plan's other text model, missed the values on 2 of 5 pages. The early runs also found the mistakes the checks now catch: a Big Mac read as per 100 g, 3 strips' weight given as one strip's, and the Big Mac menu chosen for a Big Mac.

**The parser:** `openai/gpt-oss-120b` on Groq's free plan, at medium effort, December 2026, 25 cases over 2 runs:

| Cases passed (of 25) | Cost per run | Tokens per call (average) | Time per call (average) |
| -------------------- | ------------ | ------------------------- | ----------------------- |
| 20 in both runs      | free         | about 1,200 in, 360 out   | 0.7 s                   |

It finds the right foods, amounts, units and places, and resists the text that tries to give it orders. What fails is the size of a portion it has to guess, always on the low side:

- **"O farfurie mare de pui"** at 250 to 300 kcal, and **ciorbă de burtă** at 150 kcal a bowl (both runs).
- **3 pieces of KFC chicken** at 360 kcal, where KFC Romania publishes 558 (both runs). In the app, the lookup on kfc.ro replaces that estimate.
- **Raw rice read as cooked**, a portion of sarmale at 250 kcal, and Zuzu milk at 60 kcal per 100 ml instead of 46 (1 run each).

The first run also failed the Big Mac for a reason the score alone would not show: the model wrote "Big Mac" with a non-breaking space, so the name matched nothing typed. The parser now turns every space in the model's text into a plain one.

One run uses 25 of the free plan's 100 requests a day for `gpt-oss-120b`, so the evals run rarely, and the app's own daily limit stays below 100.

Before Groq, Claude Haiku 5.5 at medium effort, November 2026, 25 cases over 6 runs:

| Cases passed (of 25)                    | Cost per run | Time per call (average) |
| --------------------------------------- | ------------ | ----------------------- |
| 25 in 3 runs, 24 in 2 runs, 23 in 1 run | about $0.007 | 2.1 s                   |

The parser also names the restaurant or shop a food comes from (`place`), which decides whether its site is read. It was right in every case of every run: KFC, McDonald's for a Big Mac, Mega Image, and none for a home-made plate or a can of Coke.

What still fails, now and then:

- **Chicken breast with the values of raw meat**, in "150 g chicken breast and 200 g cooked rice" (1 run of 6).
- **Values per 100 g given for a whole serving** (1 run of 6): two eggs at 310 kcal instead of about 155. At low effort this happens in most runs, which is why the parser runs at medium.
- **3 pieces of KFC chicken a little under the range** (1 run of 6): 390 kcal, where KFC Romania publishes 558. In the app, the lookup replaces that estimate with KFC's own values.
- **A serving label over the form's 50 characters** (1 run of 6), which the card then asks to shorten.

The KFC Crispy Strips case used to fail. Its range came from strips sold elsewhere, at up to 47 g each. When the lookup first read kfc.ro, it found that KFC Romania's strips weigh 30 g: 227 kcal and 17.8 g protein for three. The model's 21 g estimate had been closer than the eval, so the range now follows KFC Romania's published values.

**Where the `place` rule goes matters.** Haiku turned out to be sensitive to any new sentence in its instructions:

| Where the rule went                       | What it broke, on the old cases       |
| ----------------------------------------- | ------------------------------------- |
| a new line in the list of fields          | bread at 100 g per slice, 2 of 3 runs |
| a shorter line, same place                | the apple, 4 of 6 runs                |
| a last paragraph                          | raw rice read as cooked, 3 of 3 runs  |
| nowhere (control)                         | nothing, but places mostly missed     |
| **the field's description in the schema** | **nothing new, places all found**     |

The rule now lives in the JSON schema, next to the field it describes.

Telling the model that a serving's values are for the whole serving did not help. At medium effort, the score stayed the same (21.2 on average over 5 runs). At low effort, the mix-up moved from the apple to a portion of sarmale at 190 kcal, about the value of 100 g. The instructions stay as they were.

## Status

Work in progress: Phase 1 (MVP). What works today:

- Sign up and sign in with email and password.
- Onboarding: at first sign-in, users set their daily calorie and protein goals (and can change them later). The dashboard shows them.
- A goals calculator estimates both from age, height, weight and activity (Mifflin-St Jeor equation). It runs in the browser and saves nothing.
- The dashboard shows today's calories and protein against the goals, with progress bars, and lists today's meals. "Today" follows the user's time zone, not the server's.
- Meals can be described in plain language, in English or Romanian: each food becomes an editable card with the estimated values, and nothing is saved until the user confirms.
- Foods can also be added by hand from a label or a menu (values per 100 g, per 100 ml or per serving), with a live preview and plausibility checks, then edited or deleted.
- A foods cache with fuzzy search: when it holds the same food, its published values replace the model's estimate.
- Food from KFC or McDonald's gets the values the restaurant publishes, read from its own site for free, checked in code and kept in a cache; anything else is estimated.
- The AI only for accounts the owner approves, within daily limits per user and for everyone, counted in the database; a shared demo account for visitors.
- Installs on a phone's home screen; friendly pages for errors and missing pages.

Next: the deploy, so the app is online for everyone the owner approves.
