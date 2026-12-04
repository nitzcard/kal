# Kal · קל

_kal_ — Hebrew for “light / easy”, and it sounds like “cal”. Icon source: `brand/icon.svg`.

A mobile-first calorie & macro diary with weight tracking and a TDEE that learns from your own data. English and Hebrew (RTL). All data stays in your browser.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/ — host anywhere (Netlify, Vercel, GitHub Pages…)
npm run check    # format + lint + typecheck + tests + build — the same gate CI runs (staged files are also formatted/linted on commit)
```

## Quality gates

- **TypeScript** in strict mode plus `noUncheckedIndexedAccess`, `noImplicitReturns` and `noImplicitOverride`.
- **Runtime validation** (`src/schema.ts`, zod): everything that crosses a trust boundary (localStorage on load, backup files, AI responses) is parsed. Bad rows are dropped one at a time, so one corrupt record never breaks the app or wipes the rest. Forms validate with the same schemas, so they can't save what would be dropped on reload.
- **Tests** (Vitest + Testing Library, `*.test.ts(x)` next to the code): TDEE math, date handling across DST, AI/Open Food Facts parsing, backup import, store sanitizing, and an app smoke test. `npm run test:watch` while developing, `npm run coverage` for a report.
- **Toolchain**: [Vite+](https://viteplus.dev) (`vp`) — dev/build, Vitest, oxlint and oxfmt, all configured in `vite.config.ts`. `npm run fmt` to format.
- **Lint** (oxlint via `vp lint`, `--deny-warnings`): correctness rules plus hooks deps, no `any`, no in-place `sort`/`reverse`, no import cycles.
- **Resilience**: error boundaries (root + per tab), timeouts on every network call, abortable searches, and a cross-tab storage sync.
- **Accessibility**: interactive primitives (`src/components/` — Sheet, Segmented/Tabs, Chips, Switch, fields) are built on [React Aria Components](https://react-spectrum.adobe.com/react-aria/), so focus management, keyboard/RTL navigation and ARIA wiring come from a tested library. Forms show errors next to the field (`aria-invalid` + `aria-describedby`) and focus the first invalid one.
- **Styling**: `src/index.css` holds tokens, base element styles and page layout; each reusable component keeps its own CSS module next to it.
- **CI**: `.github/workflows/ci.yml` runs the same gate on every push and PR.

When the persisted shape changes, bump `STORAGE_VERSION` in `src/store.ts` and add a `migrate` step.

## Features

- **Diary** — per-day meals (breakfast / lunch / dinner / snacks), calories ring, protein/carbs/fat bars, copy a meal from yesterday, tap an entry to edit.
- **Add food**
  - **Describe** — free-text (and photo) → AI splits it into items with portions + macros, editable before adding.
  - **Search** — built-in database of ~75 common foods (incl. Israeli staples), plus Open Food Facts (products & barcodes, Israeli subdomain for Hebrew).
  - **Recent** and **Manual** entry.
- **Weight** — weigh-ins, smoothed trend (time-aware EMA), 7 / 30 / all-time change, chart with goal line.
- **Progress** — all-time history with 7D/30D/90D/1Y/All ranges: daily calories vs target, weight, measured TDEE over time, averages, streak, tappable day log.
- **TDEE**
  - Formula: Mifflin–St Jeor × activity factor.
  - Measured (adaptive): `avg intake − weight slope × 7700 kcal/kg` over the last 28 days, once there are ≥10 logged days and ≥3 weigh-ins spanning ≥7 days. Used automatically when available.
  - Target = TDEE ± goal rate (kg/week × 7700 / 7), floored at 1200/1500 kcal; or a fixed target you set. Protein by g/kg, fat by %, carbs fill the rest.
- Light/dark/system theme, installable (web manifest), export/import JSON backup.

## AI providers (Settings → AI food estimation)

| Provider            | Key   | Photos | Notes                                                                                                                                               |
| ------------------- | ----- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Free (Pollinations) | none  | no     | ~1 estimate / 45 s per IP, less accurate                                                                                                            |
| Claude (Anthropic)  | yours | yes    | default `claude-opus-5-5`; Sonnet 5.5 / Haiku 5.5 selectable (Haiku is far cheaper). Uses structured JSON output and server-side refusal fallbacks. |
| OpenAI              | yours | yes    | model name editable (default `gpt-5-mini`)                                                                                                          |
| Google Gemini       | yours | yes    | model name editable (default `gemini-2.5-flash`)                                                                                                    |

Keys are stored in `localStorage` and sent straight from the browser to the provider — there is no backend. That's fine for a personal app; don't deploy it with a key baked in.

## Code map

- `src/lib/tdee.ts` — BMR, trend, adaptive TDEE, targets
- `src/lib/ai.ts` — provider calls + prompt + JSON schema
- `src/lib/off.ts` / `src/lib/foods.ts` — Open Food Facts + built-in DB
- `src/lib/i18n.ts` — English/Hebrew strings
- `src/schema.ts` — zod schemas for stored data, backups and parsing helpers
- `src/store.ts` — zustand store persisted to localStorage (`calorie-diary-v1`), sanitized on load; the first save asks the browser for persistent storage (`src/lib/persistStorage.ts`)
- `src/pages/*` — Diary, AddFood, Weight, Stats, Settings
