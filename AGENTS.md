# Kal

Mobile-first calorie and macro diary with weight tracking. Hebrew (RTL) and English. See `README.md`.

## Answering

- Answer the owner very short: a few lines, no long reports. What changed, test result, anything blocked.
- Explanations of how a feature works go in `README.md`, not in chat.

## Commands

- Dev: `npm run dev` (:5173) · Typecheck: `npm run typecheck` · Lint: `npm run lint` (zero warnings) · Format: `npm run fmt`
- Tests: `npm test` · E2E (Playwright, real browser): `npm run e2e` · Everything: `npm run check`
- `npm run check` and pre-push don't run e2e (CI does). Run `npm run e2e` yourself after a UI change, before pushing

Don't run `npm run check` yourself before committing: the commit gate (`.claude/hooks/gate-commands.txt`) already runs it and blocks the commit if it fails, and the edit hook checks each file as you go. Run it by hand only to reproduce a failure the gate or hook reported. In the report, say the gate passed (or paste what failed). If a test fails, fix the code, not the test.

Nothing red reaches `main`. Run `npm install` first in a fresh clone: it installs the git hooks (pre-commit lints staged files, pre-push runs the full `npm run check`). Never push with `--no-verify`, and that includes merge commits, which skip the commit gate but not pre-push.

## Layout and UI

- `src/pages/`: one file per screen, its parts in a lowercase folder of the same name (`src/pages/addFood/`); `src/components/`: shared parts; `src/lib/`: logic; `worker/`: the Cloudflare Worker and D1; `migrations/`: database changes
- UI strings live in `src/lib/i18n.ts`, in both languages
- Docs live in `docs/` (only `README.md` and `CLAUDE.md` stay at the root). Always keep the docs current: when behaviour changes, or a doc turns out to be wrong, update `README.md` and any other affected `.md` in the same task
- It is a phone screen used with one thumb: keep rows compact, don't add hint text or spacing the screen can do without
- Vertical space is very important, most of all while the keyboard is open or an input is focused: keep layouts compact, never squeeze results or key data, and prefer dense controls (chips, icons) over full-width rows
- One-handed use: popups (sheets, calendars) open from the bottom of the screen, where the thumb reaches, never as a bubble near the top. Use `Sheet`, or the `pop-bottom` class on a `Popover`. Exceptions: a select opens right at its button (the list drops under it, or above when there is no room), and the (i) explanation is a modal in the middle of the screen (`InfoTip`)
- Native app, not a web page: keep placement and behaviour consistent across screens, the same on phone and desktop (e.g. toasts always in one anchored spot, dismissed on navigation)
- Everything a person presses, picks or types into is react-aria-components, through the wrappers in `src/components/`

## Git

- Always commit and push straight to `main` when a task is done (`git push origin HEAD:main`): the owner has authorised this. No pull requests unless asked. Pushing to `main` also deploys.
- Several Claude sessions often share this working tree and its staging area, so commit only your own files: `git commit -m "…" -- <paths>`. For a `git mv`, list both the old and the new path.
- Never `git commit -a`, `git add -A` or `git add .`: they sweep up other sessions' half-done work. Check `git diff --stat -- <paths>` first.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Imports

Import `defineConfig` from `vite-plus` in `vite.config.ts`. Import test APIs from `vite-plus/test`, for example `import { describe, expect, it } from 'vite-plus/test'`, not from `vitest`. A single `vite-plus` install provides them.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

## Claude hooks (`.claude/`)

- After every edit: `vp check --fix` (format + lint) on that file and only the tests related to it. Silent when green; fix whatever it reports.
- Before `git commit` / `gh pr create`: the gate in `.claude/hooks/gate-commands.txt` must pass. It finds the repo from the command's folder, so it works when the session starts above the clone.
- Git hooks (`.vite-hooks/`, installed by `npm install`): pre-commit runs `vp staged`, pre-push runs `npm run check`.
- Blocked: generated output (`dist/`, `coverage/`, lockfile), `.env*`, and hard-coded credentials.
- Bug-fix task? `touch .claude/fix-mode` stops edits to test files (fix the code, not the test); `rm` it afterwards.
- `verifier` subagent (`.claude/agents/verifier.md`): ask it to check finished work in a fresh context.

## Project updates

- Keep `AGENTS.md` at the root alongside `README.md` and `CLAUDE.md`. Keep `CLAUDE.md` as a reference to `AGENTS.md`.
- Commit and push finished bug fixes.
