/**
 * Files each feedback message from Settings → Send feedback as a GitHub issue (label `feedback`) and notes the issue
 * number in D1, so nothing is filed twice. Runs from .github/workflows/feedback.yml: right after someone sends
 * feedback (the worker starts it) and once a day for anything that start missed.
 *
 *   GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/name npm run feedback:issues
 *   npm run feedback:issues -- --dry-run    # print what it would file; change nothing
 */
import { execFileSync } from 'node:child_process'
import { z } from 'zod/mini'
import { type FeedbackRow, issueBody, issueTitle } from './feedbackLib.ts'

const dryRun = process.argv.includes('--dry-run')
const repo = process.env.GITHUB_REPOSITORY
const token = process.env.GITHUB_TOKEN
if (!repo || (!token && !dryRun)) throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are needed')

function d1(command: string): string {
  return execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'kal', '--remote', '--yes', '--json', '--command', command],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
}

const rowSchema = z.object({ id: z.number(), user_id: z.string(), message: z.string(), created_at: z.string() })
const out = d1('SELECT id, user_id, message, created_at FROM feedback WHERE issue IS NULL ORDER BY id')
const rows: FeedbackRow[] = z
  .array(z.object({ results: z.array(rowSchema) }))
  .parse(JSON.parse(out.slice(out.indexOf('['))))
  .flatMap((r) => r.results)
console.warn(`${rows.length} feedback message(s) to file`)

for (const row of rows) {
  const issue = { title: issueTitle(row.message), body: issueBody(row), labels: ['feedback'] }
  if (dryRun) {
    console.warn(issue)
    continue
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'kal',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify(issue),
  })
  if (!res.ok) throw new Error(`GitHub refused feedback #${row.id}: ${res.status} ${await res.text()}`)
  const { number } = z.object({ number: z.number() }).parse(await res.json())
  d1(`UPDATE feedback SET issue = ${number} WHERE id = ${row.id}`)
  console.warn(`feedback #${row.id} → issue #${number}`)
}
