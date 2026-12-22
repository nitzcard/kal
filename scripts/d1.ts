/** Runs SQL on the app's D1 database with Cloudflare's `cf` command line, for the scripts here. */
import { execFileSync } from 'node:child_process'
import { z } from 'zod/mini'
import { DATABASE_ID } from '../cloudflare.config.ts'

/** The SQL travels as one command-line argument, which Linux caps at 128 KB; D1 caps a statement at 100 KB. */
const MAX_BYTES = 90_000

const answer = z.array(
  z.object({ results: z.object({ columns: z.array(z.string()), rows: z.array(z.array(z.unknown())) }) }),
)

/** The rows of the last statement, each an object by column name. */
export function runSql(sql: string, local: boolean): Record<string, unknown>[] {
  const args = ['cf', 'd1', 'raw', DATABASE_ID, '--sql', sql, ...(local ? ['--local'] : [])]
  const out = execFileSync('npx', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  })
  const last = answer.parse(JSON.parse(out)).at(-1)?.results
  if (!last) return []
  return last.rows.map((row) => Object.fromEntries(last.columns.map((name, i) => [name, row[i]])))
}

/** Many statements, one per line, sent in as few calls as fit. */
export function runLines(sql: string, local: boolean) {
  for (const part of sqlParts(sql)) runSql(part, local)
}

export function sqlParts(sql: string, max = MAX_BYTES): string[] {
  const parts: string[] = []
  let part = ''
  for (const line of sql.split('\n').filter(Boolean)) {
    if (part && Buffer.byteLength(`${part}\n${line}`) > max) {
      parts.push(part)
      part = ''
    }
    part = part ? `${part}\n${line}` : line
  }
  if (part) parts.push(part)
  return parts
}
