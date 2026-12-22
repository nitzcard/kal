// Cloudflare Workers: the static app, plus a small API under /api/* that syncs the diary to D1 (SQLite).
// AI calls with the user's own keys go straight from the browser; those keys never reach the server. The free AI is
// Workers AI through this Worker (`/api/ai`, worker/ai.ts).
// Sign-in is email + password, with accounts added by the owner (`npm run user`, README → "Server and sign-in").
// Deploy: `npm run deploy` (or .github/workflows/deploy.yml on every push to main).
import { bindings, defineConfig, triggers } from 'cf/config'

/** The `kal` D1 database. `cf d1` takes only the id, so package.json and feedback-cleanup.yml name it too. */
export const DATABASE_ID = '96c6d758-2f01-4eba-906d-889e0b3be300'

export default defineConfig({
  worker: {
    name: 'kal',
    compatibilityDate: '2026-11-01',
    entrypoint: './worker/index.ts',
    assets: {
      notFoundHandling: 'single-page-application',
      // Only the API, the MCP server and the shared study links (for their link preview) run code; every other request is served straight from the static assets.
      runWorkerFirst: ['/api/*', '/mcp', '/mcp/*', '/research/*'],
    },
    // The secret GITHUB_TOKEN is set by hand (README) and not listed here: a deploy keeps it, and works without it.
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: 'kal', id: DATABASE_ID }),
      // The research refresh button starts this repository's Research workflow; it also needs the secret GITHUB_TOKEN.
      GITHUB_REPO: bindings.text('nitzcard/kal'),
      // The free AI (worker/ai.ts): the app's free provider and the research mend. No key: billed to the account's free daily allowance.
      AI: bindings.ai(),
    },
    // Every 15 minutes the Worker gives a card to a few studies stored without one (worker/mend.ts).
    triggers: [triggers.scheduled({ schedule: '*/15 * * * *' })],
    observability: { enabled: true },
  },
})
