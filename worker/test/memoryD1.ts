/**
 * Just enough of D1's API over Node's built-in SQLite to run the Worker's real SQL in unit tests: `prepare`, `bind`,
 * `run` / `all` / `first` and an all-or-nothing `batch`, against a database built from the real migrations.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

class Statement {
  readonly db: DatabaseSync
  readonly sql: string
  readonly params: SQLInputValue[]
  constructor(db: DatabaseSync, sql: string, params: SQLInputValue[] = []) {
    this.db = db
    this.sql = sql
    this.params = params
  }
  bind(...params: SQLInputValue[]) {
    return new Statement(this.db, this.sql, params)
  }
  async run() {
    return this.exec()
  }
  async all() {
    return this.exec()
  }
  async first() {
    return this.exec().results[0] ?? null
  }
  exec() {
    const stmt = this.db.prepare(this.sql)
    if (stmt.columns().length > 0) return { success: true, results: stmt.all(...this.params), meta: { changes: 0 } }
    const { changes } = stmt.run(...this.params)
    return { success: true, results: [], meta: { changes: Number(changes) } }
  }
}

export function memoryD1(): { d1: D1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:')
  const dir = join(import.meta.dirname, '../../migrations')
  for (const f of readdirSync(dir).toSorted()) sqlite.exec(readFileSync(join(dir, f), 'utf8'))
  const d1 = {
    prepare: (sql: string) => new Statement(sqlite, sql),
    async batch(stmts: Statement[]) {
      sqlite.exec('BEGIN')
      try {
        const out = stmts.map((s) => s.exec())
        sqlite.exec('COMMIT')
        return out
      } catch (e) {
        sqlite.exec('ROLLBACK')
        throw e
      }
    },
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a test double covering only what worker/db.ts calls
  return { d1: d1 as unknown as D1Database, sqlite }
}
