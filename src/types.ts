export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack']

export type FoodSource = 'ai' | 'off' | 'db' | 'manual'

export interface Macros {
  kcal: number
  protein: number
  carbs: number
  fat: number
  /** grams; optional because older entries were saved without it */
  fiber?: number
}

export interface FoodEntry extends Macros {
  id: string
  /** Local date key, YYYY-MM-DD */
  date: string
  meal: Meal
  name: string
  amount?: string
  source: FoodSource
  createdAt: number
}

/** A food kept in "My foods"; the macros are for one portion. */
export interface SavedFood extends Macros {
  id: string
  name: string
  amount?: string
  /** Weight of that portion; unset when unknown, and then it can only be added as is. */
  grams?: number
  createdAt: number
}

export interface WeightEntry {
  date: string
  kg: number
}

/** Thoughts for the day: free text about one day (how hungry, how it went), at most one per date. */
export interface DayNote {
  date: string
  text: string
}

export type Sex = 'male' | 'female'
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very'
export type Goal = 'lose' | 'maintain' | 'gain'

type TdeeMode = 'formula' | 'measured'
/** Default minimum daily protein, grams per kg of body weight */
export const DEFAULT_PROTEIN_PER_KG = 1.6

/** Default minimum daily fiber (g): 14 g per 1,000 kcal of TDEE. */
export const defaultFiber = (kcal: number) => Math.round((14 * kcal) / 1000)

export interface Profile {
  sex: Sex
  birthYear: number
  heightCm: number
  activity: Activity
  goal: Goal
  /** kg per week. No longer used: it only set the old calorie target. Kept so stored profiles stay valid. */
  rate: number
  /** Minimum daily protein in g/kg; empty = DEFAULT_PROTEIN_PER_KG. */
  proteinPerKg?: number
  /** Minimum daily fiber in g; empty = defaultFiber(). Carbs and fat have no targets. */
  fiberMin?: number
  targetWeightKg?: number
  /** Which TDEE the app shows and uses (default: formula) */
  tdeeMode?: TdeeMode
  /** The old fixed calorie target. No longer used (there is no calorie target); kept so stored profiles stay valid. */
  customCalories?: number
}

/** The profile as shown to an AI: without `rate` and `customCalories`, which only set the old calorie target. */
export const shownProfile = ({ rate: _rate, customCalories: _custom, ...rest }: Profile) => rest

/** The goal weight to show; none when maintaining. The saved value is kept for switching back. */
export const goalWeight = (p: Profile | null) => (p && p.goal !== 'maintain' ? p.targetWeightKg : undefined)

export type Provider = 'anthropic' | 'openai' | 'gemini' | 'vercel' | 'free'
export type Lang = 'en' | 'he'
export type Theme = 'system' | 'light' | 'dark'

export interface Settings {
  lang: Lang
  theme: Theme
  provider: Provider
  keys: { anthropic: string; openai: string; gemini: string; vercel: string }
  models: { anthropic: string; openai: string; gemini: string; vercel: string }
}

export interface EstimatedItem extends Macros {
  name: string
  amount: string
  grams?: number
}

/** The whole diary: what the server stores per user and a backup file holds. */
export interface DataSnapshot {
  entries: FoodEntry[]
  weights: WeightEntry[]
  profile: Profile | null
  /** Left out when there are none; an import without it keeps the saved foods. */
  foods?: SavedFood[]
  /** Thoughts for the day. Left out by older backups; an import without it keeps the notes. */
  notes?: DayNote[]
}
