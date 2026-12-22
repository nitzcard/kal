# Addresses

The app uses plain paths (no `#`). `src/lib/route.ts` reads and writes them; `src/App.tsx` listens for `popstate`.

| Address                                    | Page                                                 |
| ------------------------------------------ | ---------------------------------------------------- |
| `/`                                        | Diary                                                |
| `/stats`, `/research`, `/ask`, `/settings` | The other tabs                                       |
| `/weight`                                  | Old Weight page: replaced by `/stats` (Progress)     |
| `/research/<pmid>`                         | One study (opens signed out)                         |
| `/research/guide`                          | How to read a study (opens signed out)               |
| `/docs`, `/docs/<name>`                    | Hidden docs viewer (`/docs/SOURCES`, `/docs/README`) |

```mermaid
flowchart LR
  A[Request for any path] --> B{Worker route?}
  B -- "/api, /mcp, /research/n" --> C[Worker code]
  B -- file in the built assets --> D[Static file]
  B -- anything else --> E["index.html (not_found_handling: single-page-application)"]
  E --> F[App reads location.pathname]
```

- **Why it used to be `#/…`:** the hash never reaches the server, so a static host needs no rule for it. Kal's Worker already serves the app for unknown paths (`cloudflare.config.ts`), so the hash was not needed; paths also give clean links and previews.
- **Old links:** `/#/settings`, `#/research/42`, `#/docs/SOURCES.md` are rewritten in place to the path (`upgradeOldHash`), so bookmarks keep working.
- **Sign-in, MCP and research links** never used the hash: `/mcp/<token>` and `/research/<pmid>` are handled by the Worker first.
