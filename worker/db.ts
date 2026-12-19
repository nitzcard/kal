/**
 * The diary in D1, one user at a time. Rows arrive already validated (src/schema.ts) and are checked again on the
 * way out, so one bad row can never break loading the diary.
 */
import { z } from 'zod/mini'
import type { DataSnapshot, DayNote, FoodEntry, Profile, SavedFood } from '../src/types'
import {
  dayNoteSchema,
  foodEntrySchema,
  parseRows,
  profileSchema,
  researchPaperSchema,
  savedFoodSchema,
  syncedSettingsSchema,
} from '../src/schema'

/** Rows per INSERT: they travel as one JSON parameter, which D1 caps at 2 MB. */
const CHUNK = 1000

const entryRow = z.object({ data: z.string() })
const weightRow = z.object({ date: z.string(), kg: z.number() })

function parseJson<T>(schema: z.ZodMiniType<T>, json: string): T | null {
  try {
    const r = schema.safeParse(JSON.parse(json))
    return r.success ? r.data : null
  } catch {
    return null
  }
}

export async function loadDiary(
  db: D1Database,
  user: string,
): Promise<DataSnapshot & { settings?: z.infer<typeof syncedSettingsSchema> }> {
  const [entries, weights, profile, foods, settings, notes] = await db.batch([
    db.prepare("SELECT data FROM entries WHERE user_id = ?1 ORDER BY date, data ->> '$.createdAt'").bind(user),
    db.prepare('SELECT date, kg FROM weights WHERE user_id = ?1 ORDER BY date').bind(user),
    db.prepare('SELECT data FROM profiles WHERE user_id = ?1').bind(user),
    db.prepare("SELECT data FROM foods WHERE user_id = ?1 ORDER BY data ->> '$.createdAt' DESC").bind(user),
    db.prepare('SELECT data FROM settings WHERE user_id = ?1').bind(user),
    db.prepare('SELECT date, text FROM notes WHERE user_id = ?1 ORDER BY date').bind(user),
  ])
  const saved = parseRows(entryRow, foods?.results)
    .rows.map((r) => parseJson(savedFoodSchema, r.data))
    .filter((f) => f !== null)
  const savedSettings = parseRows(entryRow, settings?.results).rows.map((r) =>
    parseJson(syncedSettingsSchema, r.data),
  )[0]
  const dayNotes = parseRows(dayNoteSchema, notes?.results).rows
  return {
    ...(saved.length > 0 ? { foods: saved } : {}),
    ...(dayNotes.length > 0 ? { notes: dayNotes } : {}),
    entries: parseRows(entryRow, entries?.results)
      .rows.map((r) => parseJson(foodEntrySchema, r.data))
      .filter((e) => e !== null),
    weights: parseRows(weightRow, weights?.results).rows,
    profile: parseRows(entryRow, profile?.results).rows.map((r) => parseJson(profileSchema, r.data))[0] ?? null,
    ...(savedSettings ? { settings: savedSettings } : {}),
  }
}

export async function putSettings(db: D1Database, user: string, settings: z.infer<typeof syncedSettingsSchema>) {
  await db
    .prepare(
      'INSERT INTO settings (user_id, data) VALUES (?1, ?2) ON CONFLICT (user_id) DO UPDATE SET data = excluded.data',
    )
    .bind(user, JSON.stringify(settings))
    .run()
}

function chunks<T>(rows: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < rows.length; i += CHUNK) out.push(rows.slice(i, i + CHUNK))
  return out
}

const upsertEntries = (db: D1Database, user: string, entries: FoodEntry[]) =>
  chunks(entries).map((rows) =>
    db
      .prepare(
        `INSERT INTO entries (user_id, id, date, data)
         SELECT ?1, j.value ->> 'id', j.value ->> 'date', j.value FROM json_each(?2) AS j WHERE true
         ON CONFLICT (user_id, id) DO UPDATE SET date = excluded.date, data = excluded.data`,
      )
      .bind(user, JSON.stringify(rows)),
  )

const upsertFoods = (db: D1Database, user: string, foods: SavedFood[]) =>
  chunks(foods).map((rows) =>
    db
      .prepare(
        `INSERT INTO foods (user_id, id, data)
         SELECT ?1, j.value ->> 'id', j.value FROM json_each(?2) AS j WHERE true
         ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data`,
      )
      .bind(user, JSON.stringify(rows)),
  )

const upsertWeights = (db: D1Database, user: string, weights: { date: string; kg: number }[]) =>
  chunks(weights).map((rows) =>
    db
      .prepare(
        `INSERT INTO weights (user_id, date, kg)
         SELECT ?1, j.value ->> 'date', j.value ->> 'kg' FROM json_each(?2) AS j WHERE true
         ON CONFLICT (user_id, date) DO UPDATE SET kg = excluded.kg`,
      )
      .bind(user, JSON.stringify(rows)),
  )

const upsertNotes = (db: D1Database, user: string, notes: DayNote[]) =>
  chunks(notes).map((rows) =>
    db
      .prepare(
        `INSERT INTO notes (user_id, date, text)
         SELECT ?1, j.value ->> 'date', j.value ->> 'text' FROM json_each(?2) AS j WHERE true
         ON CONFLICT (user_id, date) DO UPDATE SET text = excluded.text`,
      )
      .bind(user, JSON.stringify(rows)),
  )

const upsertProfile = (db: D1Database, user: string, profile: Profile) =>
  db
    .prepare(
      'INSERT INTO profiles (user_id, data) VALUES (?1, ?2) ON CONFLICT (user_id) DO UPDATE SET data = excluded.data',
    )
    .bind(user, JSON.stringify(profile))

export async function putEntries(db: D1Database, user: string, entries: FoodEntry[]) {
  if (entries.length > 0) await db.batch(upsertEntries(db, user, entries))
}

export async function deleteEntry(db: D1Database, user: string, id: string) {
  await db.prepare('DELETE FROM entries WHERE user_id = ?1 AND id = ?2').bind(user, id).run()
}

export async function putFood(db: D1Database, user: string, food: SavedFood) {
  await db.batch(upsertFoods(db, user, [food]))
}

export async function deleteFood(db: D1Database, user: string, id: string) {
  await db.prepare('DELETE FROM foods WHERE user_id = ?1 AND id = ?2').bind(user, id).run()
}

export async function putWeight(db: D1Database, user: string, date: string, kg: number) {
  await db.batch(upsertWeights(db, user, [{ date, kg }]))
}

export async function deleteWeight(db: D1Database, user: string, date: string) {
  await db.prepare('DELETE FROM weights WHERE user_id = ?1 AND date = ?2').bind(user, date).run()
}

/** Save a day's thoughts; empty text deletes them. */
export async function putNote(db: D1Database, user: string, date: string, text: string) {
  const trimmed = text.trim()
  if (trimmed === '') await db.prepare('DELETE FROM notes WHERE user_id = ?1 AND date = ?2').bind(user, date).run()
  else await db.batch(upsertNotes(db, user, [{ date, text: trimmed }]))
}

export async function putProfile(db: D1Database, user: string, profile: Profile) {
  await upsertProfile(db, user, profile).run()
}

/**
 * Write a whole diary in one transaction. `replace` makes the stored diary exactly `d` (backup import, reset);
 * `merge` adds it to what's stored and keeps a stored profile (the one-time upload of a browser's old local diary).
 */
export async function importDiary(db: D1Database, user: string, d: DataSnapshot, mode: 'replace' | 'merge') {
  const stmts: D1PreparedStatement[] = []
  if (mode === 'replace') {
    for (const table of ['entries', 'weights', 'profiles']) {
      stmts.push(db.prepare(`DELETE FROM ${table} WHERE user_id = ?1`).bind(user))
    }
    if (d.foods) stmts.push(db.prepare('DELETE FROM foods WHERE user_id = ?1').bind(user))
    if (d.notes) stmts.push(db.prepare('DELETE FROM notes WHERE user_id = ?1').bind(user))
  }
  stmts.push(
    ...upsertEntries(db, user, d.entries),
    ...upsertWeights(db, user, d.weights),
    ...upsertFoods(db, user, d.foods ?? []),
    ...upsertNotes(db, user, d.notes ?? []),
  )
  if (d.profile) {
    stmts.push(
      mode === 'replace'
        ? upsertProfile(db, user, d.profile)
        : db
            .prepare('INSERT INTO profiles (user_id, data) VALUES (?1, ?2) ON CONFLICT (user_id) DO NOTHING')
            .bind(user, JSON.stringify(d.profile)),
    )
  }
  await db.batch(stmts)
}

/** Most studies the Research page gets at once: the newest first. */
const RESEARCH_LIMIT = 300

/** The newest studies from the daily research job; shared by every account. */
export async function loadResearch(db: D1Database) {
  const { results } = await db
    .prepare('SELECT data FROM research ORDER BY added DESC, pmid DESC LIMIT ?1')
    .bind(RESEARCH_LIMIT)
    .all()
  return parseRows(entryRow, results)
    .rows.map((r) => parseJson(researchPaperSchema, r.data))
    .filter((p) => p !== null)
}

/** One study by its PubMed id, or null when it is not stored (or was deleted after a year). */
export async function loadResearchPaper(db: D1Database, pmid: string) {
  const row = await db.prepare('SELECT data FROM research WHERE pmid = ?1').bind(pmid).first()
  const r = entryRow.safeParse(row)
  return r.success ? parseJson(researchPaperSchema, r.data.data) : null
}

/** A job that has not reported for this long is taken as stopped, so a crashed one never leaves the bar stuck. */
const JOB_STALE_MS = 20 * 60_000

const runRow = z.object({
  fetched_at: z.nullable(z.string()),
  requested_at: z.nullable(z.string()),
  stage: z.nullable(z.string()),
  percent: z.nullable(z.number()),
  progress_at: z.nullable(z.string()),
  mend_at: z.nullable(z.string()),
  mend_note: z.nullable(z.string()),
})

/**
 * When the research job last finished and when a refresh was last requested (ISO timestamps), if ever, and
 * `running`: where the job is now, or null when none is running.
 */
export async function loadResearchRun(db: D1Database, now = Date.now()) {
  const row = await db
    .prepare(
      'SELECT fetched_at, requested_at, stage, percent, progress_at, mend_at, mend_note FROM research_run WHERE id = 1',
    )
    .first()
  const r = runRow.safeParse(row)
  if (!r.success) return { fetchedAt: null, requestedAt: null, running: null, mend: null }
  const { fetched_at, requested_at, stage, percent, progress_at, mend_at, mend_note } = r.data
  const live = stage && stage !== 'done' && progress_at && now - Date.parse(progress_at) < JOB_STALE_MS
  return {
    fetchedAt: fetched_at,
    requestedAt: requested_at,
    running: live ? { stage, percent: percent ?? 0 } : null,
    mend: mend_at ? { at: mend_at, note: mend_note ?? '' } : null,
  }
}

export async function markResearchRequested(db: D1Database, at: string) {
  await db
    .prepare(
      "INSERT INTO research_run (id, requested_at, stage, percent, progress_at) VALUES (1, ?1, 'queued', 0, ?1) ON CONFLICT (id) DO UPDATE SET requested_at = excluded.requested_at, stage = 'queued', percent = 0, progress_at = excluded.progress_at",
    )
    .bind(at)
    .run()
}

export async function addShot(db: D1Database, key: string, type: string, data: string) {
  await db
    .prepare('INSERT INTO feedback_shots (key, type, data, created_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(key, type, data, new Date().toISOString())
    .run()
}

export async function deleteShot(db: D1Database, key: string) {
  await db.prepare('DELETE FROM feedback_shots WHERE key = ?1').bind(key).run()
}

export async function loadShot(db: D1Database, key: string) {
  return db
    .prepare('SELECT type, data FROM feedback_shots WHERE key = ?1')
    .bind(key)
    .first<{ type: string; data: string }>()
}
