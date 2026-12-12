# Kal · קל

_kal_ — Hebrew for “light / easy”, and it sounds like “cal”. Icon source: `brand/icon.svg`.

A mobile-first calorie & macro diary with weight tracking and a TDEE that learns from your own data. Hebrew (RTL, the default) and English. The diary is saved to your account on the server (Cloudflare D1), so it's the same on every device; the browser keeps only settings.

```bash
npm install
npm run db:migrate:local                       # once, and after adding a migration: set up the local D1 database
npm run user -- add you --local                # optional: or press Create account on the sign-in screen
npm run dev      # http://localhost:5173 — the app and the API (Worker + local D1) together
npm run build    # app in dist/client, Worker in dist/kal
npm run deploy   # apply D1 migrations, then deploy to Cloudflare Workers (pushing to main deploys too)
npm run user -- add dana   # reset a password or add an account by hand (see "Managing accounts")
npm run check    # format + lint + typecheck + tests + build — the same gate CI runs (staged files are also formatted/linted on commit, and `git push` runs the whole check first)
npm run e2e      # end-to-end tests in a real browser (first time: npx playwright install chromium)
```

## Quality gates

- **TypeScript** in strict mode plus `noUncheckedIndexedAccess`, `noImplicitReturns` and `noImplicitOverride`.
- **Runtime validation** (`src/schema.ts`, zod): everything that crosses a trust boundary (API requests on the server, the diary as it arrives in the app, backup files, AI responses) is parsed. Bad rows are dropped one at a time, so one corrupt record never breaks the app or wipes the rest. Forms validate with the same schemas, so they can't save what would be dropped on reload.
- **Tests** (Vitest + Testing Library, `*.test.ts(x)` next to the code): TDEE math, date handling across DST, AI/Open Food Facts parsing, backup import, store sanitizing, and an app smoke test. `npm run test:watch` while developing, `npm run coverage` for a report.
- **End-to-end tests** (Playwright, `e2e/*.spec.ts`, `playwright.config.ts`): the built app and Worker under `vp preview` on port 5174 (built first, since `vp dev` compiling each file on demand was twice as slow), with a fresh local D1 each run (`.wrangler/e2e`, chosen by `KAL_STATE_DIR` in `vite.config.ts`), so `npm run dev`'s data is untouched. Every test signs up a new account (from its own made-up address, since the server allows only 5 sign-ups per address). The internet is cut off and the outside services are mocked in `e2e/fixtures.ts` (Ministry of Health search, Open Food Facts, the free AI). They cover sign up / sign out / sign in, adding food by search and by Describe, editing and removing the added rows, writing the Thoughts for the day, the barcode button, copying a food and a day, every screen filling the area above the phone keyboard (`e2e/keyboard.spec.ts`), the menu (Settings last, the + button clear of it) and Ask AI, each on desktop Chrome, iPhone SE, iPhone 17 and Galaxy S25+ (phones are emulated in Chromium). Labels come from `src/lib/i18n.ts` (Hebrew). CI runs them in their own job; `git push` does not (about a minute), so run `npm run e2e` before pushing a UI change. A failed CI run uploads the Playwright report.
- **Toolchain**: [Vite+](https://viteplus.dev) (`vp`) — dev/build, Vitest, oxlint and oxfmt, all configured in `vite.config.ts`. `npm run fmt` to format.
- **Lint** (oxlint via `vp lint`, `--deny-warnings`): correctness rules plus hooks deps, no `any`, no in-place `sort`/`reverse`, no import cycles.
- **Resilience**: error boundaries (root + per tab), timeouts on every network call, abortable searches, saves that run in order, wait out offline spells (kept through app restarts) and reload from the server when refused, and settings kept in step across tabs.
- **Accessibility**: everything a person presses, picks or types into is [React Aria Components](https://react-spectrum.adobe.com/react-aria/), through the wrappers in `src/components/` (Button, fields, Select, DatePicker, Checkbox, Segmented/Tabs, Chips, Switch, Sheet, ConfirmDialog, Disclosure, Toast), so touch, mouse, keyboard and RTL behave the same everywhere; on a phone sheets and the calendar open from the bottom, within thumb reach, while a select opens right at its button, and the add button and the sheet close button stay on the right, for the right thumb, in both languages; (i) explanations open as a modal in the middle of the screen; lint forbids the raw elements. Forms show errors next to the field and focus the first invalid one, changing page focuses its title, and each chart has a data table. `src/a11y.pages.test.tsx` runs [axe](https://github.com/dequelabs/axe-core) on every screen in both languages (not colour contrast, which needs a real browser; and no scan replaces a keyboard and screen-reader pass).
- **Styling**: `src/index.css` holds tokens, base element styles and page layout; each reusable component keeps its own CSS module next to it.
- **Version**: the bottom of Settings shows when the running code was committed (`__BUILT_AT__`, set in `vite.config.ts`; the build time when there is no git history). `vp dev` reads it once at start, so restart it to see a newer commit.
- **CI**: `.github/workflows/ci.yml` runs the same gate on every push and PR.

When the shape of the settings kept in the browser changes, bump `STORAGE_VERSION` in `src/store.ts` and add a `migrate` step. Database changes go in a new file in `migrations/`.

## Server and sign-in

The diary lives only in D1 (SQLite); the app holds it in memory while open and never writes it to the browser.

- **API** (`worker/index.ts`): a Cloudflare Worker serving `/api/*`; everything else is the static app. `GET /api/diary` loads the whole diary; adds, edits and deletes are small requests that the app sends in order in the background, showing the change at once. With no connection a save stays first in line and is sent again once back online; the line is kept in localStorage (`kal-pending-saves`, tagged with the account) so edits made offline survive closing the app and are sent on the next start, before the diary loads. If the server refuses a save, the app reloads the diary from the server and says so. It also reloads when it comes back to the foreground, so edits from another device show up.
- **Database** (`migrations/`, `worker/db.ts`): `entries`, `weights`, `profiles`, `foods`, `notes` (Thoughts for the day) and `settings`, every row keyed by the username; `users`, `sessions` and `login_failures` for sign-in; `mcp_tokens` for AI-app access; `feedback` for the notes people send.
- **Sign-in** (`worker/auth.ts`, `worker/password.ts`): username + password. Anyone can create an account: the sign-in screen has a **Create account** button under the main button that switches it to a username + password form (`POST /api/register`). A taken username is refused (never overwritten); a new account is signed in straight away. The owner can still reset passwords and remove accounts with `npm run user` (see [Managing accounts](#managing-accounts)).
  - Passwords are hashed with PBKDF2-SHA256 (100,000 iterations, a random salt each): by the Worker on sign-up, or on your machine with `npm run user`.
  - Signing in sets an HttpOnly, Secure, SameSite cookie with a random token, valid 180 days; the database keeps only its SHA-256. Signing out ends that device's session.
  - After 10 wrong passwords for a username within 15 minutes, that username is locked for the rest of the window. Unknown usernames take as long to reject as wrong passwords, so they can't be told apart. Per address (Cloudflare's `CF-Connecting-IP`), 5 new accounts in 15 minutes stop further sign-ups from it (429; the marks share the `login_failures` table under a `signup:` key). Sign-in has no per-address limit.
  - `public/_headers` puts `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy, HSTS, a permissions policy and a CSP limited to `frame-ancestors`, `base-uri`, `object-src` and `form-action` on every static file. A full script/connect CSP is not set: the app calls several AI and food APIs straight from the browser.
  - Writes coming from another website's page are refused (Origin check), on top of the SameSite cookie.
- **Moving from the old version**: a diary saved in a browser by the earlier local-only version is uploaded once on the first sign-in (merged into the account), then removed from the browser.
- Preferences (language, theme, AI provider and models) are kept in the browser and also on the account (`settings` table, `PUT /api/settings`), so a new device gets them on sign-in; the account's copy wins, and the first sign-in uploads this browser's. AI keys stay in the browser and never reach the server.

### Database changes

The `kal` D1 database already exists (`wrangler.jsonc`). The GitHub deploy applies new files in `migrations/` to the live database **before** it deploys the code, so the two never get out of step. This needs the `CLOUDFLARE_API_TOKEN` to have the **D1 Edit** permission (add it once under Cloudflare → My Profile → API Tokens). From your machine, `npm run db:migrate` does the same (needs `npx wrangler login` once), and `npm run deploy` does it too.

## Asking about your data

**Ask in the app** — the **✨ What could be improved?** button under the macros in the Diary's calories card (a soft violet→pink tinted fill with twinkling sparkles; still when the system asks for reduced motion; the Progress button keeps a flowing rainbow border) and the **✨ Insights** button next to the Progress title open a bottom-sheet chat. It asks straight away "how did I eat this day, and what could be improved?" (Diary) or "what patterns do you see in this period?" (Progress, for the range picked there), then takes follow-up questions. The answer comes from the AI provider chosen in Settings, with the same key; the free provider works too. With each question the app sends a compact summary of the diary (`src/lib/insights.ts`): for a day, every food by meal, the totals against the targets, the profile and goal, and the 7 days before; for a period, the daily totals against the target (weekly averages beyond 120 logged days), averages, calories by meal, days over target, the weight trend and the foods that gave the most calories. Nothing from the chat is saved; it ends when the sheet closes. The instructions to the model are in `askSystemPrompt` (`src/lib/ai/chat.ts`).

**Ask AI page** — **✨ Ask AI** in the navigation (the side bar on wide screens, the bottom bar on a phone, just before Settings, which is always the last item and sits at the bottom of the side bar) opens its own page, `#/ask` (`src/pages/Ask.tsx`). The chat fills the screen: messages run down from the title and the question box stays at the bottom, resting on the bottom bar on a phone, where the thumb reaches it. While the phone's keyboard is open the bottom bar (and the Diary's + button) step aside and the question box rests right on the keyboard: the viewport tag's `interactive-widget=resizes-content` makes Android shrink the page to the area above the keyboard, and the chat (also in the bottom-sheet chat) scrolls back to the newest line whenever the screen changes size, so the box never covers it. Every screen and sheet then fills exactly the area above the keyboard (`src/lib/keyboard.ts` sets `--vvh`/`--vv-top` for the page, react-aria's `--visual-viewport-height` sizes sheets, since iOS doesn't shrink the page), a sheet may grow to all of it, and the home-bar gap and the room kept for the bottom bar go, so nothing but a few pixels sits under the last row. The send button keeps the keyboard open. If an answer hasn't started after 8 seconds the chat says it is taking longer than usual (the free AI is often busy); a busy free service (429 or 5xx), a timeout, or no connection (the browser's bare "Failed to fetch") each get a plain message instead. It asks nothing by itself: ask anything about your diary, weight and progress, food and training in general, or **tell it to log or change something** ("I had two eggs and toast for breakfast", "move that to dinner", "delete yesterday's snack", "set my goal to maintain"). The model is not handed the diary: it has tools (`src/lib/tools/`, the same ones MCP offers) and looks up just the days, periods, foods or weigh-ins a question needs (and, for "what does research say" questions, the studies on the Research page: `find_studies` filters them by words, topic and design, `get_study` reads one in full with its PubMed link), then changes the diary through the app's own store (`src/lib/appAgent.ts`), so changes are validated and sync like anything typed by hand. The chat shows a small "Looked at your diary" or "Changed your diary" note each time a tool ran. It is told to say what it changed, and to ask before deleting or changing the profile or goal. Answers stream in as they are written, with every provider (a server that ignores streaming still works; the answer just appears at once), and text written before a tool call gives way to the note. Tool calls work with Anthropic, OpenAI and Gemini (at most 8 rounds per answer); the free provider can't call tools reliably, so with it the page sends today's day report plus a 90-day summary with each question instead, and can't change anything. The gear next to the title (**AI key and provider**) opens a bottom sheet with the same provider / API key / model fields as Settings → AI (`src/components/AiSettings.tsx`), with a shortcut to Settings. Nothing is saved: the chat starts over each time the page is opened.

**Ask from Claude or another AI app (MCP)** — **Settings → MCP server** makes a private address, `https://<your-app>/mcp/<token>`, shown once (copy it then). Add it in the AI app as a custom connector (in Claude: Settings → Connectors → Add custom connector, address only, no sign-in). The address belongs to one account: it can only ever see and change that person's diary. It is read-only unless you switch on **Allow changing the diary** before creating it; then the app also gets the change tools below. The switch is stored per address (`mcp_tokens.can_write`), so a new address starts from whatever the switch says; the AI app is told to ask before changing anything you didn't ask for. Making a new address turns the old one off, and **Turn off** ends access. The server keeps only a SHA-256 of the token (`mcp_tokens` table); the address also works as `/mcp` with `Authorization: Bearer <token>`.

**How to add it to Claude** (copy-paste). Settings → MCP server shows these same steps, with your address already filled in (the command comes from `src/lib/mcpSetup.ts`; `mcpSetup.test.ts` checks it matches the one below).

1. In Kal: **Settings → MCP server** → tick **Allow changing the diary** first only if Claude should also log food and weight → **Create connection address**.
2. Claude web or desktop: **Settings → Connectors → Add custom connector**. Name: `Kal`. Paste the address (copy icon inside the address box). Then enable Kal in the chat's tools menu.
3. Claude Code or another terminal harness: paste in the terminal (copy icon inside the command box):

```bash
claude mcp add --transport http kal PASTE_ADDRESS_HERE
```

Check it with `claude mcp list`. Keep it out of the repo (no `--scope project`): the address is a secret.

4. Test by asking Claude: `What did I eat today?`

- Server: `worker/mcp.ts`, the MCP Streamable HTTP transport without sessions or streaming (POST only; JSON answers).
- Tools are defined once in `src/lib/tools/` and shared with the in-app chat; each returns a slice, never the whole diary, and every food in a result carries its `id` so it can be edited. Each validates its arguments, and what it writes, with the app's own schemas.
  - Read (always): `get_day(date?)` (with that day's `thoughtsForTheDay`), `get_period(from?, to?, days?)` (at most 3650 days; `from` after `to` is refused; `thoughtsForTheDay` lists every note in the period, oldest first, so an AI app can read a whole cut or bulk's notes at once), `find_foods(query, limit?)`, `get_weights(from?, to?)`, `get_profile()`
  - Research (always): `find_studies(query?, topic?, design?, limit?)` and `get_study(pmid)` read the studies on the Research page (the daily research job, the same for every account; newest 300), with PubMed links. The MCP server reads them from D1, the in-app chat from `GET /api/research`. No outside site is fetched.
  - Change (only when allowed): `add_food(date, meal, name, amount?, kcal, protein, carbs, fat, fiber?)` (macros for the whole portion), `update_food(id, …fields)` (also moves it to another day or meal), `delete_food(id)`, `log_weight(date, kg)` (replaces that day's weigh-in), `delete_weight(date)`, `set_day_thoughts(date, text)` (replaces that day's Thoughts for the day; empty text removes them), `update_profile(…fields)` (needs a profile already set up in the app). Tools are annotated read-only / destructive / idempotent for the AI app's own confirmation prompts. My foods, settings and backups are not exposed.
- A tool called without a date takes today in Israel (`HOME_TIME_ZONE` in `src/lib/date.ts`), not the UTC date, which is still yesterday there after midnight. The in-app chat sends the phone's own today.

## Feedback

**Settings → Send feedback** opens a bottom sheet to write a request or note (up to 2000 characters). It goes to `POST /api/feedback` and is stored with the username and time in the `feedback` table. Read the latest 50 with `npm run feedback` (needs `npx wrangler login`; add `--local`-style changes by editing the script if you want the dev database).

## Docs inside the app

A hidden page lists every Markdown file of the project and reads them in place: open `#/docs` (for example `https://<your-app>/#/docs`), and links between files work. No tab leads there. The files are bundled with the app at build time (`src/lib/docs.ts`), so it always shows the docs of the running version.

## Managing accounts

People create their own account on the sign-in screen (**Create account**). The commands below are for the owner: resetting a forgotten password, adding an account by hand, listing or removing accounts. Run these from the project folder on your machine. They change the live database, so you need to be logged in to Cloudflare once with `npx wrangler login`.

**Reset a password** (or add someone):

```bash
npm run user -- add dana
```

Usernames are 4–32 characters: lowercase letters, digits, `.`, `_` and `-` (capitals are turned into lowercase, also when signing in and signing up); passwords at least 4 characters, the same rules as the sign-up form. It asks for the password twice; nothing is shown while you type. Use at least 4 characters. Then tell them the username and password, and they sign in on the site. Running `add` for a username that already exists sets a new password and signs that account out everywhere, so this is also how to reset a forgotten password.

**See who has an account:**

```bash
npm run user -- list
```

**Remove someone:**

```bash
npm run user -- remove dana
```

This signs them out and stops them signing in. Their diary stays in the database; adding the same username again gives it back.

Add `--local` to any of these to work on the local development database (`npm run dev`) instead of the live one.

## Features

- **Diary** — per-day meals (breakfast / lunch / dinner / snacks), calories ring (eaten in the middle; remaining or over, and the target, beside it; on narrow phones the ring shrinks so they stay side by side and the macros keep the card's full width), protein (teal) and fiber bars, carbs and fat totals, the whole meal title row (name, calories, +) is one big button that adds to that meal, tap an entry to edit (the trash button there deletes it).
  - **Thoughts for the day** (מחשבות היום) — a free-text box under the meals for notes about the day (how hungry you felt, how you coped), so you can later tell when to end a cut or a bulk. One note per day, up to 10,000 characters; the box grows with the text. It saves itself when typing pauses (0.8 s), when the box loses focus, when the app goes to the background and when the day changes, through the same save queue as food (`PUT /api/notes/<date>`, empty text deletes; works offline). Stored in the `notes` table, included in backups, and readable over MCP and by the in-app chat (`get_day`, `get_period`), so you can ask an AI to analyse the notes of a whole period (`src/pages/diary/DayThoughts.tsx`).
  - **Copy a food or a day** — tapping a food opens its Edit entry sheet, whose copy button (next to delete) copies that one food; **Copy day** under the meals copies every food of the day. A bottom sheet asks for the day (today first; no future days) and, for one food, which meal it goes into (the same one first); a whole day keeps each food in its own meal. The copies are new entries with the same portions and macros, added below what that day already has (`src/lib/copy.ts`); the toast says how many were copied and where, with Undo.
- **Add food**
  - **Default amount** — the weight you logged for that food last time; otherwise, for a packaged food of up to 500 g, the regular package, the middle one when there are several (cottage cheese: 250 g; from Open Food Facts' package size or Tzameret's tub / package / can portion); otherwise a typical serving.
  - On a phone the sheet fills the whole screen whatever the tab (every sheet closes by swiping its top bar down), so it doesn't jump in size, and its content sits high, clear of the keyboard. The tabs, each with an icon on one line, are Search (opens first), Describe and Manual.
  - **History** — with the search box empty, Search lists what you logged before (one row per food, with the portion you logged last; foods eaten in the chosen meal first, then the most often and most recently eaten), and typing filters it; those results come above all others. One tap logs the food again with the same portion; the trash button hides it from the history (with Undo; kept on this device only, and it returns if you log that food again). Only the results scroll; the meal, tabs and search box stay put. The (i) under the results explains where results come from and their order.
  - **Several items at once** — the Added bar lists what was added to the open meal since the sheet opened, one compact row per entry (name, amount, kcal); tapping a row opens it in an Edit entry sheet (name, amount, meal, macros, delete), and its × removes it. The − button on a food's own row in any result list removes one copy. Result lists in Add food are a little denser than the diary. Switching the meal chip shows only that meal's additions. Every history row has a pencil button: with a weight anywhere in its amount ("250 g", "30 גרם, כרוטב") it opens the gram picker (starting on the last weight), otherwise a picker for how many of that portion; tapping the row itself re-adds the same portion. Hover highlights the whole row, icons included. A food added more than once shows ×N ("Egg ×3"). Everything is saved as it is added; **Finish** (סיום) at the bottom of the sheet closes it. While the phone's keyboard is open the meal chips and Finish step aside and the added rows shrink, so the results get the room. The gram picker shows protein, carbs, fat and fiber as emoji (💪 🌾 🥑 🌿), like the diary rows. Each added row shows a pencil, since a tap on the row opens it for editing. The sheet takes the full screen on a phone and almost all of it on desktop, so more results fit. Picking a portion then raising the grams keeps it as a count ("2 bag (280 g)").
  - **Describe** — free-text (and photo) → AI splits it into items with portions + macros, editable before adding. Nutrition values pasted into the text (e.g. copied from a nutrition site) are used and scaled to the portion. The bookmark on a result saves it to My foods, with or without adding it to the diary. The camera icon beside Estimate attaches a photo; the (i) after it names the provider and explains where your text goes, the provider's limits and how to describe portions.
  - **My foods** — saved results, listed in Search below your history and filtered as you type. One with a known weight opens the gram picker; the trash button removes it (with Undo). Saving under an existing name updates it. Included in backups.
  - **Search** — built-in database of ~75 common foods (incl. Israeli staples); Tzameret, the Israeli Ministry of Health food database (~4,600 foods, per 100 g, Hebrew and English names), read live from the free data.gov.il API whenever typing pauses; and Open Food Facts (products & barcodes): searched automatically on every typing pause (Enter runs it at once), with a spinner in its own group while it loads. There is no search button; results are grouped by source (history, My foods, built-in, Tzameret, Open Food Facts). Picking an Open Food Facts product shows its barcode beside the brand. **Scan:** while the search field is empty, a barcode button beside it opens the back camera in a bottom sheet; the first EAN/UPC code read fills the field and is looked up in Open Food Facts at once, like a typed barcode. It uses the browser's own `BarcodeDetector` where it reads EAN-13 (Chrome on Android), otherwise the ZXing WebAssembly reader (`barcode-detector` ponyfill, iOS Safari and Firefox), loaded only then and served from this site, not a CDN (`src/lib/barcode.ts`). The button is hidden where the browser has no camera API (plain-http pages); a blocked or missing camera shows a short note. Picking a Tzameret food offers its named portions (1 tbsp, 1 pita, a medium serving…) as chips beside grams, starting on the first; the unit names are Tzameret's Hebrew ones, translated in `src/lib/tzameret.ts`. A food logged by portion reads like "1 tbsp (38 g)". Built-in foods eaten by count or spoon (egg, pita, banana, bread slice, olive oil…) offer that unit the same way, weighing their typical serving (`src/lib/foods.ts`); apple, banana, orange, tomato, cucumber and egg also list Tzameret's small / medium / large sizes (`TZ_CODES`), including when opened from history with the pencil. If the Ministry of Health database doesn't respond, a short note says so. The (i) sits beside the search field. The install banner shows on touch devices only (desktop: Settings). Search matches the start of words as you type ("ביסלי בר" finds "ביסלי ברביקיו"): Tzameret matches every word as a prefix, Open Food Facts the last one (checked against the live APIs in Dec 2026; Tzameret falls back to whole words if the prefix query is refused). Tzameret results are re-ranked so plain foods named after the search come first, and a few everyday names and spellings are mapped to Tzameret's own (hummus → humus, גמבה → פלפל אדום, זוקיני → קישוא, עגבנייה → עגבניה). Tzameret's index splits words at a geresh, so the query does too ("צ'יפס" → צ + יפס). A source that finds nothing shows no section; when no source finds anything, one "No results" line shows. Open Food Facts' free-text search does not cover the brand, so each word is also looked up in the brand field and kept only when every word is in the name or brand ("מקרל השף המהיר" finds "מקרל בשמן צמחי" by "השף המהיר המקורי"). The app only reads from Open Food Facts; it never adds products to it. The sheet stays open after adding: the input clears for the next food and the bar confirms what was added. Where the numbers come from: [SOURCES.md](SOURCES.md).
  - **By link** — paste a product or nutrition page link into Search (a shop, a food site, Open Food Facts): the server fetches the page (`POST /api/page`, signed in, public addresses only, every redirect checked too, up to 5, 10 s, 3 MB) and reads its values (`src/lib/pageFood.ts`: schema.org JSON-LD first, else Hebrew/English label text), shown as one result under "From the link" that opens the gram picker. Values per serving with a known weight are scaled to 100 g; without one the row opens a servings picker (½, 1, 1½… or any number). An Open Food Facts product link goes to its API. When no values are found, **Estimate from the page** opens Describe with the page text. Which Israeli sites can be read: [SOURCES.md](SOURCES.md#israeli-sites-what-can-be-read).
  - **Manual** entry.
- **Weight** — weigh-ins, smoothed trend (time-aware EMA), 7 / 30 / all-time change, chart with goal line.
- **Progress** — all-time history with 7D/30D/90D/1Y/All ranges: daily calories vs target, weight, measured TDEE over time, averages, streak, tappable day log.
- **Insights** — ask the AI about a day or a period, in the app or from an AI app over MCP; see [Asking about your data](#asking-about-your-data).
- **Research** — new nutrition, gym and physiotherapy studies, newest first, with a search box (title, summary, conclusion, journal; in the app language) and chips to filter by topic and by study type. Each card shows the design (meta-analysis, systematic review or randomized trial), topic, date, the English title, a plain title, a short description, the conclusion and a quality rating (low / medium / high, with the reason) in the app's language (studies stored before this have the older 2–3 line summary, or the abstract's own conclusion in English), how many studies / people it covers, the journal, a link to PubMed, and a full-width **Copy link** button at the bottom of the card that copies the link to that card in Kal (`/research/<pmid>`: opens without signing in and shows only that study, with an **All studies** link). The Worker serves that path itself, with the study's title and conclusion (Hebrew, or English when the visitor's language is English) in Open Graph tags, so chat apps show a preview; the app then moves to `#/research/<pmid>`. Under the title: when the job last finished. The (i) next to the title lists the sources checked, explains how studies are chosen, and has a **Fetch now** button. Signed out, this tab is the only one besides sign-in that opens (the others are greyed in the menu), and the **Fetch now** button is hidden. See "Daily research job" below.
- **TDEE**
  - Formula: Mifflin–St Jeor × activity factor, with the age in the year of the day shown (only the birth year is known), so past days keep the target they had.
  - Measured (adaptive): `avg intake − weight slope × 7700 kcal/kg` over the last 28 days, once there are ≥10 logged days and ≥4 weigh-ins spanning ≥14 days. The first week after your first weigh-in is ignored (water weight), and days logged under half your median intake are skipped. Your target uses it only if you choose Measured; until there is enough data it uses the formula.
  - Skipped weigh-ins: no weight is filled in for those days. The trend uses real weigh-ins only (after a gap the next one counts for more), and the target keeps using the latest trend weight.
  - Target = TDEE ± goal rate (kg/week × 7700 / 7), floored at 1200/1500 kcal; or a fixed target you set. Protein (g/kg) and fiber have daily minimums (default fiber: 14 g per 1,000 kcal of the calorie target); carbs and fat are tracked without a target.
- Light/dark/system theme. A theme picked in Settings is declared with `color-scheme: only …` (and the browser bar colour follows it), so a browser's own "dark mode for websites" (Samsung Internet, Chrome) doesn't darken a light page. Installable (web manifest + service worker; Settings has an "Install app" button that opens the browser's install prompt, or on iOS says to use Share → Add to Home Screen, and is hidden once installed; the Diary also shows a dismissible install banner where the browser offers install, or on iOS), export/import JSON backup.
- Offline: `public/sw.js` caches the app shell and built files, so the app opens without a connection and installs cleanly. Pages load network-first (a deploy shows up on the next open), assets cache-first; `/api` and other sites are never cached. A missing built file (removed by a newer deploy) is never cached as HTML, and a page that can't load a chunk after a deploy reloads itself once. Data syncs once you're back online.
- Load speed: the first download is only the diary (about 200 KB gzipped JS). Every other page, the Add food sheet, the AI chat and the hidden docs viewer are separate chunks (`src/App.tsx`, `src/lib/lazyParts.ts`) that load on first use, and all but the docs viewer are fetched in the background a second after the app starts. The AI SDK, the barcode reader and the charts load only where used. React Aria's built-in labels are cut to Hebrew and English at build time (`@react-aria/optimize-locales-plugin` in `vite.config.ts`). The Rubik font is served from `public/fonts/` (Hebrew, Latin and Latin Extended subsets), so the first paint waits on no other site. `public/_headers` lets browsers keep `/assets/*` and `/fonts/*` for a year: the built files carry a content hash and the font files a version in their names, so change the name when replacing a font.
- Swipe a day left/right in the diary: the page follows your finger and an arrow badge shows where it leads (dimmed when there is no later day). Touches starting at the screen edge are ignored so the browser's own back swipe still works.

## AI providers (Settings → AI: food estimates and insights)

The same provider and key answer the Insights chat.

| Provider            | Key   | Photos | Notes                                                                                                                                               |
| ------------------- | ----- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Free (Pollinations) | none  | no     | ~1 estimate / 45 s per IP, less accurate                                                                                                            |
| Claude (Anthropic)  | yours | yes    | default `claude-opus-5-5`; Sonnet 5.5 / Haiku 5.5 selectable (Haiku is far cheaper). Uses structured JSON output and server-side refusal fallbacks. |
| OpenAI              | yours | yes    | model name editable (default `gpt-5-mini`)                                                                                                          |
| Google Gemini       | yours | yes    | model name editable (default `gemini-2.5-flash`)                                                                                                    |

Keys are stored in `localStorage` (they never go to the Kal server) and sent straight from the browser to the provider. That's fine for a personal app; don't deploy it with a key baked in.

## Daily research job

Topics: nutrition, gym, and physio, which covers physiotherapy, sports injuries, rehabilitation, return to sport, muscle soreness and recovery.

`.github/workflows/cleanup.yml` deletes workflow runs older than 14 days every Sunday, so the Actions tab and logs don't pile up. Migration `0008` cleared the studies stored in the old format; the next fetch refills them.

`.github/workflows/research.yml` runs `scripts/research.ts` every day at 03:17 UTC (or by hand from the Actions tab, with how many days to look back). It uses no paid AI and no keys beyond the Cloudflare secrets `deploy.yml` already has.

1. **Find:** asks PubMed (NCBI E-utilities, free) for studies whose MeSH headings were added in the last 3 days, once per topic: nutrition, gym (training), physio. It searches by indexing date (`datetype=mhda`), so each study's topic, design and "Humans" tag are already known. The overlap with yesterday's run is skipped (already stored).
2. **Filter, without AI** (`scripts/researchLib.ts`):
   - Kept: meta-analyses, systematic reviews and randomized controlled trials, in humans, with an English abstract.
   - Dropped: retracted or retraction notices, comments, editorials, letters, errata, preprints and study protocols.
   - Trials with fewer than 30 people are dropped, using the head count read from the abstract. A trial whose abstract gives no count is kept. Meta-analyses and reviews that pool fewer than 3 studies are dropped the same way.
   - Dropped by title: animal or lab studies (rats, mice, rodents, animal models, preclinical, in vitro: the "Humans" tag alone lets a review of animal studies through), pilot and feasibility trials, secondary and post-hoc analyses, and protocols / design papers.
   - Each day keeps the strongest 8 per topic: meta-analyses first, then reviews, then trials, larger ones first.
3. **Summarize:** sends each study's title and abstract (public text, nothing about you) to the free Pollinations AI (`text.pollinations.ai`, the same service as the app's free food estimate). It asks for a simple title, a 2-sentence description, the conclusion, and a low / medium / high quality rating with a one-line reason (judged from the design, number of people or studies, and how clear the result is), in English and Hebrew. Requests are spaced 16 s apart and retried when the service is busy. If it fails, the study is stored without a card and the page shows the English title and the abstract's conclusion instead. A study the AI rates **low** is not stored at all, and each run also deletes any stored study rated low (migrations `0012` and `0013` pruned the ones stored before these rules).
4. **Store:** inserts the studies into the `research` table in D1 with `wrangler d1 execute`. Studies older than a year are deleted. `GET /api/research` returns the newest 300 to anyone, signed in or not.

While a job runs, the Research page shows a progress bar card above the list with its stage (waiting, searching PubMed, writing summaries) and percent; tapping it opens the job's runs page on GitHub, where the log is. The the studies appear as each one is stored. The job reports into `research_run` (`stage`, `percent`, `progress_at`); a job silent for 20 minutes counts as stopped. **Fetch now** (in the (i)) is disabled meanwhile.

**Fetch now** (in the (i)): `POST /api/research/refresh` asks GitHub to run the workflow with 14 days back, at most once per 15 minutes; the job takes about 20 minutes (14 days back). It needs a one-time setup: a GitHub fine-grained token for this repository with _Actions: read and write_, saved with `npx wrangler secret put GITHUB_TOKEN` (the repository name is `GITHUB_REPO` in `wrangler.jsonc`). Without it the button says so. The job writes the finish time into the one-row `research_run` table, even on a day with nothing new.

The studies live only in D1: nothing the job finds is written to the repository (its SQL goes to a temp file), so the repo doesn't grow with the research. `.gitignore` also ignores stray `.sql` files outside `migrations/`.

Run it yourself with `npm run research -- --dry-run` (print only), `--local` (local database) or `--days 14` (look further back, e.g. to fill the page the first time).

## Code map

- `src/lib/tdee.ts` — BMR, trend, adaptive TDEE, targets
- `src/lib/ai/` — AI provider calls: `estimate.ts` (food estimates: prompt, JSON schema, parsing), `chat.ts` (the Ask chat with a tool-calling loop for Anthropic, OpenAI and Gemini), `core.ts` (errors, timeouts, response shapes)
- `src/lib/tools/` — the agent's tools: `core.ts` (context, `Ops`, the `tool()` builder), `read.ts`, `write.ts`, `research.ts`, listed in `index.ts`; shared by MCP and the in-app chat; `src/lib/appAgent.ts` runs them on the app's store
- `src/lib/off.ts` / `src/lib/tzameret.ts` / `src/lib/foods.ts` — Open Food Facts, Tzameret (data.gov.il) + built-in DB
- `src/lib/i18n.ts` — English/Hebrew strings
- `src/schema.ts` — zod schemas for stored data, backups and parsing helpers
- `src/store.ts` — zustand store: the diary, loaded from and saved to the API (`src/lib/api.ts`); only settings persist in localStorage (`calorie-diary-v1`)
- `src/lib/saveQueue.ts` — the store's save line: in order, retried offline, kept in localStorage per account
- `src/lib/apiContract.ts` — the shapes the API answers with; the Worker builds them with `satisfies`, the app checks them with schemas
- `src/components/DiaryGate.tsx` — loading / sign-in / retry screens until the diary has loaded
- `worker/` — the API: routes (`index.ts`), sign-in and sessions (`auth.ts`, `password.ts`), D1 queries (`db.ts`), reading pasted food links safely (`page.ts`), response helpers (`http.ts`); tests run the real SQL on Node's built-in SQLite (`worker/test/memoryD1.ts`)
- `migrations/` — D1 schema
- `e2e/` — Playwright end-to-end tests; `e2e/fixtures.ts` holds the mocks and the signed-in page
- `src/pages/*` — Diary, AddFood, Weight, Stats, Research, Settings
- `src/pages/diary/` — the Diary's parts: day summary, meal card, the swipe-between-days hook
- `src/pages/settings/` — the Settings page's parts: profile form, data (export/import/erase), feedback
- `src/pages/addFood/` — the Add food sheet's parts: Search and Describe tabs, result rows, portion pickers, pasted links, history; pure helpers in `food.ts`
- `scripts/research.ts` / `scripts/researchLib.ts` — the daily research job (network and storing / pure filtering, parsing and SQL, unit-tested)
