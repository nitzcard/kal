import { defaultFiber, type Activity, type FoodEntry, type Macros, type Profile, type WeightEntry } from '../types'
import { addDays, daysBetween, fromKey } from './date'
import { proteinMinPerKg } from './protein'

/** Energy in one kg of body-weight change (mixed fat / lean tissue). */
export const KCAL_PER_KG = 7700

const ACTIVITY_FACTORS: Record<Activity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very: 1.9,
}

/** Age in years at a date (a Date, or a YYYY-MM-DD key). Only the birth year is known. */
export function ageFromBirthYear(birthYear: number, at: Date | string = new Date()) {
  return (typeof at === 'string' ? Number(at.slice(0, 4)) : at.getFullYear()) - birthYear
}

/** Mifflin–St Jeor resting metabolic rate, with the age on `at` (default today). */
export function bmr(p: Profile, kg: number, at?: string) {
  const age = ageFromBirthYear(p.birthYear, at)
  return 10 * kg + 6.25 * p.heightCm - 5 * age + (p.sex === 'male' ? 5 : -161)
}

export const formulaTdee = (p: Profile, kg: number, at?: string) => bmr(p, kg, at) * ACTIVITY_FACTORS[p.activity]

function sortedWeights(weights: WeightEntry[]) {
  return weights.toSorted((a, b) => a.date.localeCompare(b.date))
}

/**
 * Exponentially smoothed weight trend. Smoothing is time-aware, so a gap of
 * several days between weigh-ins moves the trend further than one day would.
 */
export function weightTrend(weights: WeightEntry[]) {
  const sorted = sortedWeights(weights)
  const out: { date: string; kg: number; trend: number }[] = []
  let prev: WeightEntry | undefined
  let trend = 0
  for (const w of sorted) {
    if (!prev) trend = w.kg
    else {
      const gap = Math.max(1, daysBetween(prev.date, w.date))
      const alpha = 1 - Math.pow(0.9, gap)
      trend = trend + alpha * (w.kg - trend)
    }
    out.push({ ...w, trend })
    prev = w
  }
  return out
}

export function latestWeight(weights: WeightEntry[]) {
  return weightTrend(weights).at(-1)
}

export function totalsByDay(entries: FoodEntry[]) {
  const map = new Map<string, Macros>()
  for (const e of entries) {
    const t = map.get(e.date) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
    t.kcal += e.kcal
    t.protein += e.protein
    t.carbs += e.carbs
    t.fat += e.fat
    t.fiber = (t.fiber ?? 0) + (e.fiber ?? 0)
    map.set(e.date, t)
  }
  return map
}

function slopePerDay(points: { x: number; y: number }[]) {
  const n = points.length
  const mx = points.reduce((s, p) => s + p.x, 0) / n
  const my = points.reduce((s, p) => s + p.y, 0) / n
  let num = 0
  let den = 0
  for (const p of points) {
    num += (p.x - mx) * (p.y - my)
    den += (p.x - mx) ** 2
  }
  return den === 0 ? 0 : num / den
}

interface AdaptiveResult {
  /** TDEE measured purely from your intake and weight change */
  tdee: number
  avgIntake: number
  kgPerWeek: number
  loggedDays: number
  /** Logged days dropped as probably incomplete (far below your usual intake) */
  skippedDays: number
  weighIns: number
  /** Days between first and last weigh-in used */
  spanDays: number
  windowDays: number
  /** 0–1: how much this measurement is trusted over the formula */
  confidence: number
}

export const ADAPTIVE_WINDOW = 28
export const ADAPTIVE_MIN_LOGGED_DAYS = 10
export const ADAPTIVE_MIN_WEIGH_INS = 4
export const ADAPTIVE_MIN_SPAN = 14
/** The first week of tracking is mostly water/glycogen shifts, not fat. */
const WATER_WEEK = 7

/** Median of a non-empty list (returns 0 for an empty one). */
export const median = (xs: readonly number[]) => {
  const a = xs.toSorted((x, y) => x - y)
  const m = a.length >> 1
  if (!a.length) return 0
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2
}

/**
 * TDEE measured from real usage: average intake minus the energy stored or
 * released by the weight change over the same window.
 *   TDEE = avg intake − (weight slope [kg/day] × 7700)
 *
 * Guards against the usual sources of error:
 * - weight slope is a least-squares fit across all weigh-ins, not first vs last;
 * - weigh-ins from the first week of tracking are ignored (water weight);
 * - days logged at under half your median intake count as incomplete and are skipped;
 * - confidence (0–1) grows with logged days and weigh-in span; it is shown to the
 *   user, who decides whether their target uses this number (profile.tdeeMode).
 */
export function adaptiveTdee(
  entries: FoodEntry[],
  weights: WeightEntry[],
  endKey: string,
  windowDays = ADAPTIVE_WINDOW,
  daily = totalsByDay(entries),
): AdaptiveResult | null {
  const startKey = addDays(endKey, -(windowDays - 1))
  const days: number[] = []
  for (const [k, t] of daily) if (k >= startKey && k <= endKey && t.kcal > 0) days.push(t.kcal)
  if (days.length < ADAPTIVE_MIN_LOGGED_DAYS) return null
  const med = median(days)
  const complete = days.filter((k) => k >= med * 0.5)
  if (complete.length < ADAPTIVE_MIN_LOGGED_DAYS) return null

  const all = sortedWeights(weights)
  const firstWeighIn = all[0]
  if (!firstWeighIn) return null
  const waterEnd = addDays(firstWeighIn.date, WATER_WEEK)
  const windowStart = startKey > waterEnd ? startKey : waterEnd
  const ws = all.filter((w) => w.date >= windowStart && w.date <= endKey)
  const firstW = ws[0]
  const lastW = ws.at(-1)
  if (ws.length < ADAPTIVE_MIN_WEIGH_INS || !firstW || !lastW) return null
  const span = daysBetween(firstW.date, lastW.date)
  if (span < ADAPTIVE_MIN_SPAN) return null

  const base = fromKey(startKey).getTime()
  const slope = slopePerDay(ws.map((w) => ({ x: (fromKey(w.date).getTime() - base) / 86_400_000, y: w.kg })))
  const avgIntake = complete.reduce((a, b) => a + b, 0) / complete.length
  const confidence = Math.min(1, complete.length / 21) * Math.min(1, span / 21)
  return {
    tdee: avgIntake - slope * KCAL_PER_KG,
    avgIntake,
    kgPerWeek: slope * 7,
    loggedDays: complete.length,
    skippedDays: days.length - complete.length,
    weighIns: ws.length,
    spanDays: span,
    windowDays,
    confidence,
  }
}

export interface Targets {
  /** Daily calorie target */
  kcal: number
  /** Minimum daily protein (g) */
  protein: number
  /** Minimum daily protein in g per kg of body weight (src/lib/protein.ts) */
  proteinPerKg: number
  /** Trend body weight (kg) the targets use; undefined with no weigh-in */
  weightKg?: number
  /** Minimum daily fiber (g). Carbs and fat are tracked but have no target. */
  fiber: number
  tdee: number
  tdeeSource: 'adaptive' | 'formula' | 'default'
  formula?: number
  adaptive?: AdaptiveResult | null
  bmr?: number
  floored: boolean
}

export function computeTargets(
  profile: Profile | null,
  entries: FoodEntry[],
  weights: WeightEntry[],
  endKey: string,
  daily?: Map<string, Macros>,
): Targets {
  const w = latestWeight(weights.filter((x) => x.date <= endKey))?.trend ?? latestWeight(weights)?.trend
  const adaptive = adaptiveTdee(entries, weights, endKey, ADAPTIVE_WINDOW, daily)
  if (!profile || !w) {
    const tdee = 2000
    return {
      tdee,
      tdeeSource: 'default',
      adaptive,
      kcal: profile?.customCalories ?? Math.round(tdee),
      protein: w ? w * proteinMinPerKg(profile) : 0,
      proteinPerKg: proteinMinPerKg(profile),
      weightKg: w,
      fiber: profile?.fiberMin || defaultFiber(profile?.customCalories ?? Math.round(tdee)),
      floored: false,
    }
  }
  const formula = formulaTdee(profile, w, endKey)
  // The user decides whether the target uses the measured TDEE.
  const measured = profile.tdeeMode === 'measured' ? adaptive : null
  const useMeasured = !!measured
  const tdee = measured ? measured.tdee : formula
  const delta = (profile.rate * KCAL_PER_KG) / 7
  let kcal = profile.goal === 'lose' ? tdee - delta : profile.goal === 'gain' ? tdee + delta : tdee
  const floor = profile.sex === 'male' ? 1500 : 1200
  let floored = false
  if (kcal < floor) {
    kcal = floor
    floored = true
  }
  if (profile.customCalories) {
    kcal = profile.customCalories
    floored = false
  }
  kcal = Math.round(kcal)
  const protein = proteinMinPerKg(profile) * w
  const fiber = profile.fiberMin || defaultFiber(kcal)
  return {
    tdee,
    tdeeSource: useMeasured ? 'adaptive' : 'formula',
    formula,
    adaptive,
    bmr: bmr(profile, w, endKey),
    kcal,
    protein,
    proteinPerKg: proteinMinPerKg(profile),
    weightKg: w,
    fiber,
    floored,
  }
}
