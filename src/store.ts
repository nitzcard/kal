import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { FoodEntry, Profile, Settings, WeightEntry } from './types'
import { requestPersistentStorage } from './lib/persistStorage'
import { isRecord } from './lib/guards'
import {
  dedupeEntries,
  dedupeWeights,
  foodEntrySchema,
  parseRows,
  profileSchema,
  settingsPatchSchema,
  weightEntrySchema,
} from './schema'

export const DEFAULT_MODELS = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-5-mini',
  gemini: 'gemini-2.5-flash',
} as const satisfies Settings['models']

export const STORAGE_KEY = 'calorie-diary-v1'
const STORAGE_VERSION = 1

export const defaultSettings = (): Settings => ({
  lang: typeof navigator !== 'undefined' && navigator.language?.startsWith('he') ? 'he' : 'en',
  theme: 'system',
  provider: 'free',
  keys: { anthropic: '', openai: '', gemini: '' },
  models: { ...DEFAULT_MODELS },
})

export interface DataSnapshot {
  entries: FoodEntry[]
  weights: WeightEntry[]
  profile: Profile | null
}

interface PersistedState extends DataSnapshot {
  settings: Settings
}

interface State extends PersistedState {
  addEntries: (e: FoodEntry[]) => void
  updateEntry: (id: string, patch: Partial<Omit<FoodEntry, 'id'>>) => void
  deleteEntry: (id: string) => void
  setWeight: (date: string, kg: number) => void
  deleteWeight: (date: string) => void
  setProfile: (p: Profile) => void
  setSettings: (patch: Partial<Settings>) => void
  importData: (d: DataSnapshot) => void
  resetData: () => void
}

/** randomUUID only exists in secure contexts (https/localhost); getRandomValues works everywhere. */
export const uid = (): string =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

const byDate = (a: WeightEntry, b: WeightEntry) => a.date.localeCompare(b.date)

/**
 * Turn whatever is in localStorage into a valid state. Invalid rows are dropped
 * individually so a single corrupt record can't break the app or lose the rest.
 */
export function sanitizePersisted(persisted: unknown): PersistedState {
  const p = isRecord(persisted) ? persisted : {}
  const base = defaultSettings()
  const s = settingsPatchSchema.safeParse(p.settings)
  const sp = s.success ? s.data : {}
  const profile = profileSchema.safeParse(p.profile)
  return {
    entries: dedupeEntries(parseRows(foodEntrySchema, p.entries).rows),
    weights: dedupeWeights(parseRows(weightEntrySchema, p.weights).rows).toSorted(byDate),
    profile: profile.success ? profile.data : null,
    settings: {
      ...base,
      ...sp,
      keys: { ...base.keys, ...sp.keys },
      models: { ...base.models, ...sp.models },
    },
  }
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      entries: [],
      weights: [],
      profile: null,
      settings: defaultSettings(),
      addEntries: (e) => {
        requestPersistentStorage()
        set((s) => ({ entries: [...s.entries, ...e] }))
      },
      updateEntry: (id, patch) =>
        set((s) => ({ entries: s.entries.map((x) => (x.id === id ? { ...x, ...patch, id } : x)) })),
      deleteEntry: (id) => set((s) => ({ entries: s.entries.filter((x) => x.id !== id) })),
      setWeight: (date, kg) => {
        requestPersistentStorage()
        set((s) => ({ weights: [...s.weights.filter((w) => w.date !== date), { date, kg }].toSorted(byDate) }))
      },
      deleteWeight: (date) => set((s) => ({ weights: s.weights.filter((w) => w.date !== date) })),
      setProfile: (profile) => set({ profile }),
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      importData: (d) => set({ entries: d.entries, weights: d.weights.toSorted(byDate), profile: d.profile }),
      resetData: () => set({ entries: [], weights: [], profile: null }),
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): PersistedState => ({
        entries: s.entries,
        weights: s.weights,
        profile: s.profile,
        settings: s.settings,
      }),
      // Add a case here whenever the persisted shape changes, and bump STORAGE_VERSION.
      migrate: (persisted) => sanitizePersisted(persisted),
      merge: (persisted, current) => ({ ...current, ...sanitizePersisted(persisted) }),
    },
  ),
)

// Keep tabs in sync: another tab writing the diary would otherwise be overwritten by this one.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) void useStore.persist.rehydrate()
  })
}
