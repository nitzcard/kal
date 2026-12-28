import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { DataSnapshot, DayNote, FoodEntry, Profile, SavedFood, Settings } from './types'
import { api, ApiError, signOut as signOutRequest } from './lib/api'
import { isRecord } from './lib/guards'
import { createSaveQueue, type SaveRequest } from './lib/saveQueue'
import {
  BACKUP_APP,
  dayNoteSchema,
  dedupeEntries,
  dedupeNotes,
  dedupeWeights,
  foodEntrySchema,
  parseRows,
  profileSchema,
  savedFoodSchema,
  settingsPatchSchema,
  syncedSettingsSchema,
  weightEntrySchema,
} from './schema'

export const DEFAULT_MODELS = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-5-mini',
  gemini: 'gemini-2.5-flash',
  vercel: 'openai/gpt-5-mini',
} as const satisfies Settings['models']

/** Only settings are kept in the browser (the name is from when the whole diary lived here). */
export const STORAGE_KEY = 'calorie-diary-v1'
const STORAGE_VERSION = 2
/**
 * A diary saved in this browser before the server held it, waiting for its one-time upload. Set by the version 1 →
 * 2 migration below, removed once the server has it.
 */
export const LEGACY_DIARY_KEY = 'kal-legacy-diary'

export const defaultSettings = (): Settings => ({
  lang: 'he',
  theme: 'system',
  provider: 'free',
  keys: { anthropic: '', openai: '', gemini: '', vercel: '' },
  models: { ...DEFAULT_MODELS },
})

interface PersistedState {
  settings: Settings
}

/**
 * - `loading`: the diary hasn't arrived yet
 * - `ready`: the diary is loaded; edits show at once and are saved to the server in the background
 * - `signedOut`: no valid session; the sign-in form shows
 * - `unreachable` / `error`: the first load failed (no connection or no API here / the server failed)
 */
type DiaryStatus = 'loading' | 'ready' | 'signedOut' | 'unreachable' | 'error'

interface State extends PersistedState, DataSnapshot {
  foods: SavedFood[]
  notes: DayNote[]
  status: DiaryStatus
  /** The signed-in username. */
  user: string | null
  /** Counts failed saves, so the UI can say so. */
  saveErrors: number
  /** Fetch the diary from the server, replacing what's shown. */
  load: () => Promise<void>
  /** End this device's session and forget the diary shown. */
  signOut: () => Promise<boolean>
  addEntries: (e: FoodEntry[]) => void
  updateEntry: (id: string, patch: Partial<Omit<FoodEntry, 'id'>>) => void
  deleteEntry: (id: string) => void
  /** Add to My foods, or update the one with the same id. */
  saveFood: (f: SavedFood) => void
  deleteFood: (id: string) => void
  setWeight: (date: string, kg: number) => void
  deleteWeight: (date: string) => void
  /** Save a day's thoughts; empty text removes them. Call it when typing pauses, not on every key. */
  setNote: (date: string, text: string) => void
  setProfile: (p: Profile) => void
  setSettings: (patch: Partial<Settings>) => void
  importData: (d: DataSnapshot) => void
  resetData: () => void
}

const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date)

/**
 * Turn whatever is in storage (or comes from the server) into a valid diary and settings. Invalid rows are dropped
 * individually so a single corrupt record can't break the app or lose the rest.
 */
export function sanitizePersisted(
  persisted: unknown,
): PersistedState & DataSnapshot & { foods: SavedFood[]; notes: DayNote[] } {
  const p = isRecord(persisted) ? persisted : {}
  const base = defaultSettings()
  const s = settingsPatchSchema.safeParse(p.settings)
  const sp = s.success ? s.data : {}
  const profile = profileSchema.safeParse(p.profile)
  return {
    entries: dedupeEntries(parseRows(foodEntrySchema, p.entries).rows),
    weights: dedupeWeights(parseRows(weightEntrySchema, p.weights).rows).toSorted(byDate),
    profile: profile.success ? profile.data : null,
    foods: parseRows(savedFoodSchema, p.foods).rows,
    notes: dedupeNotes(parseRows(dayNoteSchema, p.notes).rows).toSorted(byDate),
    settings: {
      ...base,
      ...sp,
      keys: { ...base.keys, ...sp.keys },
      models: { ...base.models, ...sp.models },
    },
  }
}

/*
 * Saving: the diary is shown from memory and the server is the only copy. Each edit updates the screen at once and
 * queues its request (./lib/saveQueue: in order, kept through offline spells and app restarts). When a save fails
 * for good, the diary is reloaded from the server, so the screen never shows something that wasn't saved. A reload
 * asked for while saves are being sent waits for them, so it can't bring back a row that is about to be deleted.
 */
let reloadAfterSaves = false
/** Longest a sign-out waits for pending saves. */
const SIGN_OUT_WAIT_MS = 5_000
/** Saves ever started; a load that sees this change while in flight knows its answer may be stale. */
let savesStarted = 0
/** Loads ever started; only the latest one may apply its answer. */
let loads = 0

const saves = createSaveQueue({
  currentUser: () => useStore.getState().user,
  onFailed: (e) => {
    reloadAfterSaves = true
    useStore.setState((s) => ({
      saveErrors: s.saveErrors + 1,
      ...(e instanceof ApiError && e.failure === 'signedOut' ? { status: 'signedOut' as const } : {}),
    }))
  },
  onIdle: () => {
    if (reloadAfterSaves) void useStore.getState().load()
  },
})

function save(request: SaveRequest) {
  savesStarted++
  saves.add(request, useStore.getState().user)
}

/** Resolves once every save queued so far has been sent (or failed), or is held for an account not signed in. */
export const savesSettled = (): Promise<void> => saves.settled()

/** The preferences that live on the account too; API keys never leave the browser. */
const syncedSettings = ({ lang, theme, provider, models }: Settings) => ({ lang, theme, provider, models })

/** Upload a diary this browser kept before the server held it; it merges into whatever the account has. */
async function uploadLegacyDiary(): Promise<boolean> {
  const raw = localStorage.getItem(LEGACY_DIARY_KEY)
  if (raw == null) return false
  let d: DataSnapshot | null = null
  try {
    d = sanitizePersisted(JSON.parse(raw))
  } catch {
    // Unreadable: nothing to upload.
  }
  if (d && (d.entries.length > 0 || d.weights.length > 0 || d.profile)) {
    const { entries, weights, profile } = d
    await api('POST', '/api/import', { app: BACKUP_APP, entries, weights, profile, mode: 'merge' })
  }
  localStorage.removeItem(LEGACY_DIARY_KEY)
  return true
}

export const useStore = create<State>()(
  persist<State, [], [], PersistedState>(
    (set, get) => ({
      entries: [],
      weights: [],
      foods: [],
      notes: [],
      profile: null,
      settings: defaultSettings(),
      status: 'loading',
      user: null,
      saveErrors: 0,
      load: async () => {
        if (saves.busy()) {
          reloadAfterSaves = true
          return
        }
        reloadAfterSaves = false
        const load = ++loads
        const savesBefore = savesStarted
        try {
          if (await uploadLegacyDiary()) {
            if (load === loads) await get().load()
            return
          }
          const body: unknown = await (await api('GET', '/api/diary')).json()
          // A newer load is on its way and will answer instead.
          if (load !== loads) return
          // An edit made while this was loading is newer than what arrived: load again once it is saved (or now,
          // if it already is), so the screen never goes back to the older diary.
          if (savesStarted !== savesBefore) {
            if (saves.busy()) reloadAfterSaves = true
            else await get().load()
            return
          }
          const { entries, weights, profile, foods, notes } = sanitizePersisted(body)
          const user = isRecord(body) && typeof body.user === 'string' ? body.user : null
          if (user !== null && saves.hasPendingFor(user)) {
            // Edits this account made offline, possibly before the app was closed: send them, then load again.
            set({ user })
            reloadAfterSaves = true
            saves.resume()
            return
          }
          const remote = syncedSettingsSchema.safeParse(isRecord(body) ? body.settings : null)
          if (remote.success && Object.keys(remote.data).length > 0) {
            // The account's preferences win over this browser's; keys stay as they are here.
            const { settings } = get()
            set({
              settings: { ...settings, ...remote.data, models: { ...settings.models, ...remote.data.models } },
            })
          } else if (
            JSON.stringify(syncedSettings(get().settings)) !== JSON.stringify(syncedSettings(defaultSettings()))
          ) {
            // First time: keep this browser's changed preferences on the account.
            const mine = syncedSettings(get().settings)
            void api('PUT', '/api/settings', { settings: mine }).catch((e: unknown) =>
              console.warn('Saving preferences failed', e),
            )
          }
          set({ entries, weights, profile, foods, notes, user, status: 'ready' })
          // Drops any edits still waiting for another account.
          saves.resume()
        } catch (e) {
          if (load !== loads) return
          console.warn('Loading the diary failed', e)
          const failure = e instanceof ApiError ? e.failure : 'server'
          const status: DiaryStatus =
            failure === 'signedOut' ? 'signedOut' : failure === 'unreachable' ? 'unreachable' : 'error'
          // A failed refresh keeps the diary on screen; only a sign-out (or a failed first load) replaces it.
          if (get().status !== 'ready' || status === 'signedOut') set({ status })
        }
      },
      addEntries: (e) => {
        if (e.length === 0) return
        set((s) => ({ entries: [...s.entries, ...e] }))
        // The server caps one request at 200 entries.
        for (let i = 0; i < e.length; i += 200) {
          const entries = e.slice(i, i + 200)
          save({ method: 'POST', path: '/api/entries', body: { entries } })
        }
      },
      updateEntry: (id, patch) => {
        const old = get().entries.find((x) => x.id === id)
        if (!old) return
        const next = { ...old, ...patch, id }
        set((s) => ({ entries: s.entries.map((x) => (x.id === id ? next : x)) }))
        save({ method: 'POST', path: '/api/entries', body: { entries: [next] } })
      },
      deleteEntry: (id) => {
        set((s) => ({ entries: s.entries.filter((x) => x.id !== id) }))
        save({ method: 'DELETE', path: `/api/entries/${encodeURIComponent(id)}` })
      },
      saveFood: (food) => {
        set((s) => ({ foods: [food, ...s.foods.filter((f) => f.id !== food.id)] }))
        save({ method: 'POST', path: '/api/foods', body: { food } })
      },
      deleteFood: (id) => {
        set((s) => ({ foods: s.foods.filter((f) => f.id !== id) }))
        save({ method: 'DELETE', path: `/api/foods/${encodeURIComponent(id)}` })
      },
      setWeight: (date, kg) => {
        set((s) => ({ weights: [...s.weights.filter((w) => w.date !== date), { date, kg }].toSorted(byDate) }))
        save({ method: 'PUT', path: `/api/weights/${date}`, body: { kg } })
      },
      deleteWeight: (date) => {
        set((s) => ({ weights: s.weights.filter((w) => w.date !== date) }))
        save({ method: 'DELETE', path: `/api/weights/${date}` })
      },
      setNote: (date, raw) => {
        const text = raw.trim()
        if (text === (get().notes.find((n) => n.date === date)?.text ?? '')) return
        set((s) => ({
          notes: [...s.notes.filter((n) => n.date !== date), ...(text ? [{ date, text }] : [])].toSorted(byDate),
        }))
        save({ method: 'PUT', path: `/api/notes/${date}`, body: { text } })
      },
      setProfile: (profile) => {
        set({ profile })
        save({ method: 'PUT', path: '/api/profile', body: { profile } })
      },
      setSettings: (patch) => {
        const before = syncedSettings(get().settings)
        set((s) => ({ settings: { ...s.settings, ...patch } }))
        const mine = syncedSettings(get().settings)
        if (get().status === 'ready' && JSON.stringify(mine) !== JSON.stringify(before))
          save({ method: 'PUT', path: '/api/settings', body: { settings: mine } })
      },
      importData: (d) => {
        const weights = d.weights.toSorted(byDate)
        set({
          entries: d.entries,
          weights,
          profile: d.profile,
          ...(d.foods ? { foods: d.foods } : {}),
          ...(d.notes ? { notes: d.notes } : {}),
        })
        save({ method: 'POST', path: '/api/import', body: { app: BACKUP_APP, ...d, weights, mode: 'replace' } })
      },
      resetData: () => {
        set({ entries: [], weights: [], foods: [], notes: [], profile: null })
        save({
          method: 'POST',
          path: '/api/import',
          body: { entries: [], weights: [], foods: [], notes: [], profile: null, mode: 'replace' },
        })
      },
      signOut: async () => {
        // Let pending edits reach the server while the session still works (offline, they wait for this account).
        await Promise.race([saves.settled(), new Promise((resolve) => setTimeout(resolve, SIGN_OUT_WAIT_MS))])
        try {
          await signOutRequest()
        } catch (e) {
          if (!(e instanceof ApiError && e.failure === 'signedOut')) {
            console.warn('Signing out failed', e)
            return false
          }
        }
        // An earlier GET may still return the old account after logout.
        loads++
        reloadAfterSaves = false
        set({ entries: [], weights: [], foods: [], notes: [], profile: null, user: null, status: 'signedOut' })
        return true
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => localStorage),
      // Only settings stay in the browser: the diary is never written here.
      partialize: (s): PersistedState => ({ settings: s.settings }),
      // Add a case here whenever the persisted shape changes, and bump STORAGE_VERSION.
      migrate: (persisted, version) => {
        const p = sanitizePersisted(persisted)
        // Version 1 kept the whole diary here. Hand it to the one-time upload instead of dropping it.
        if (version < 2 && (p.entries.length > 0 || p.weights.length > 0 || p.profile)) {
          const { entries, weights, profile } = p
          const legacy = JSON.stringify({ entries, weights, profile })
          try {
            localStorage.setItem(LEGACY_DIARY_KEY, legacy)
          } catch {
            // No room for a second copy next to the old one (a diary near the storage quota). The old one is about
            // to be replaced with settings anyway, so make room by dropping it first; the data is in `legacy`.
            localStorage.removeItem(STORAGE_KEY)
            localStorage.setItem(LEGACY_DIARY_KEY, legacy)
          }
        }
        return { settings: p.settings }
      },
      merge: (persisted, current) => ({ ...current, settings: sanitizePersisted(persisted).settings }),
    },
  ),
)

// Keep settings in step across tabs.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) void useStore.persist.rehydrate()
  })
}
