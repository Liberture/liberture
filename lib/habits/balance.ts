import { z } from "zod"
import { addDays, differenceInCalendarDays, subDays } from "date-fns"
import { formatDateOnly, parseDateOnly } from "./date-utils"
import type { HabitsDictionary, Locale } from "@/lib/translations"

const name = z.string().trim().min(1).max(80)
const timestamp = z.iso.datetime()
const replacement = z.object({ name: z.string().trim().min(1), habitId: z.string().min(1).optional() })
export const balanceAmount = z.number().nonnegative().max(999999).multipleOf(0.01)
export const balanceGoal = z.strictObject({
  limit: balanceAmount,
  daysPerWeek: z.number().int().min(1).max(7),
  reduction: z.strictObject({ by: balanceAmount.positive(), until: balanceAmount }).optional(),
}).refine(({ limit, reduction }) => !reduction || reduction.until < limit)
export type BalanceGoal = z.infer<typeof balanceGoal>

// No amount means unknown, even when the person answered the swap question.
// An empty, timestamped day clears an entry across devices.
const day = z.object({
  updatedAt: timestamp,
  amount: balanceAmount.optional(),
  swap: replacement.extend({ outcome: z.enum(["yes", "no", "unneeded"]) }).optional(),
})
const plan = z.object({
  id: z.uuid(),
  updatedAt: timestamp,
  name,
  unit: z.string().trim().min(1).max(24),
  replacement: replacement.optional(),
  // Local date of each goal change. Null switches back to counting days without.
  goals: z.record(z.iso.date(), balanceGoal.nullable()).optional(),
  days: z.record(z.iso.date(), day),
})
const deleted = plan.pick({ id: true, updatedAt: true }).extend({ deleted: z.literal(true) })
export const balanceSchema = z.array(z.union([deleted, plan]))
  .refine(rows => new Set(rows.map(row => row.id)).size === rows.length)

export type Balance = z.infer<typeof balanceSchema>
export type BalancePlan = z.infer<typeof plan>
export type BalanceDay = z.infer<typeof day>
export type SwapOutcome = NonNullable<BalanceDay["swap"]>["outcome"]

export function balanceQuantity(unit: string, locale: Locale, t: HabitsDictionary["app"]["balance"]) {
  const numbers = new Intl.NumberFormat(locale === "es" ? "es-AR" : "en", { maximumFractionDigits: 2 })
  return (amount: number) => {
    const label = amount === 1 && unit === t.presets.alcohol.unit ? t.drink
      : amount === 1 && unit === t.presets.smoking.unit ? t.cigarette : unit
    return `${numbers.format(amount)}\u00a0${label}`
  }
}

export function activePlans(rows: Balance = []): BalancePlan[] {
  return rows.filter((row): row is BalancePlan => "days" in row)
}

export function parseAmount(value: string) {
  const text = value.trim().replace(",", ".")
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(text)) return undefined
  return balanceAmount.safeParse(Number(text)).data
}

// Personal weeks run from the day the user sets the goal. Empty weeks never
// advance it. Replaying measured weeks also handles corrections and backfills.
export function goalProgress(plan: BalancePlan, date: string) {
  const start = Object.keys(plan.goals ?? {}).filter(key => key <= date).sort().at(-1)
  const goal = start && plan.goals?.[start]
  if (!start || !goal) return null
  const anchor = parseDateOnly(start)
  const weekOf = (key: string) => Math.floor(differenceInCalendarDays(parseDateOnly(key), anchor) / 7)
  const week = weekOf(date)
  const first = addDays(anchor, week * 7)
  const weeks = new Map<number, number[]>()
  for (const [key, day] of Object.entries(plan.days)) {
    if (day.amount === undefined || key < start || key > date) continue
    const index = weekOf(key)
    const amounts = weeks.get(index) ?? []
    amounts.push(day.amount)
    weeks.set(index, amounts)
  }
  const { daysPerWeek, reduction } = goal
  let limit = goal.limit
  const withinLimit = (values: number[]) => values.filter(value => value <= limit).length
  const lower = () => reduction
    ? Math.max(reduction.until, Math.round((limit - reduction.by) * 100) / 100)
    : limit
  if (reduction) {
    for (const index of [...weeks.keys()].sort((a, b) => a - b)) {
      const values = weeks.get(index)!
      if (index < week && values.length === 7 && withinLimit(values) >= daysPerWeek) limit = lower()
    }
  }
  const measured = weeks.get(week) ?? []
  const within = withinLimit(measured)
  const met = within >= daysPerWeek
  const above = measured.length - within
  const amount = plan.days[date]?.amount
  return {
    start, weekStart: formatDateOnly(first), weekEnd: formatDateOnly(addDays(first, 6)),
    limit, daysPerWeek, reduction, within, measured: measured.length, above,
    met, remainingDays: Math.max(0, daysPerWeek - within),
    withinToday: amount === undefined ? null : amount <= limit,
    nextLimit: met && measured.length === 7 ? lower() : limit,
    possibleNextLimit: above + daysPerWeek <= 7 ? lower() : limit,
  }
}

// Editing a name or replacement alone must never restart a week.
export function changeGoal(plan: BalancePlan | undefined, date: string, goal: BalanceGoal | null) {
  const current = plan && goalProgress(plan, date)
  const step = current?.limit === current?.reduction?.until ? undefined : current?.reduction
  if (!current && !goal) return plan?.goals
  if (current && goal && current.limit === goal.limit && current.daysPerWeek === goal.daysPerWeek &&
    step?.by === goal.reduction?.by && step?.until === goal.reduction?.until) {
    return plan?.goals
  }
  return { ...plan?.goals, [date]: goal }
}

// An explicit starting run belongs only to a new plan. Never fill gaps in an
// existing history, and never infer a replacement from a zero.
export const MAX_START_DAYS = 3650

export function startingDays(today: Date, count: number, updatedAt: string): BalancePlan["days"] {
  const days: BalancePlan["days"] = {}
  if (!Number.isInteger(count) || count < 0 || count > MAX_START_DAYS) return days
  for (let i = 0; i < count; i++) days[formatDateOnly(subDays(today, i))] = { updatedAt, amount: 0 }
  return days
}

// A settings edit and a daily log are independent writes. Never restamp plan
// settings when logging a day or stale settings could overwrite a newer plan.
export function mergeBalance(incoming: Balance = [], stored: Balance = []): Balance {
  const rows = new Map(stored.map(row => [row.id, row]))
  for (const row of incoming) {
    const current = rows.get(row.id)
    if (!current) {
      rows.set(row.id, row)
      continue
    }
    const newer = row.updatedAt > current.updatedAt ? row : current
    if ("deleted" in row || "deleted" in current) {
      rows.set(row.id, newer)
      continue
    }
    const days = { ...current.days }
    for (const [date, entry] of Object.entries(row.days)) {
      if (!days[date] || entry.updatedAt > days[date].updatedAt) days[date] = entry
    }
    rows.set(row.id, { ...newer, days })
  }
  return [...rows.values()]
}

// A confirmed backup restore (or its undo) is an explicit replacement. Mark
// omitted records as cleared so the next smart save doesn't bring them back.
export function restoreBalance(previous: Balance = [], backup: Balance, updatedAt: string): Balance {
  const remaining = new Map(previous.map(row => [row.id, row]))
  const restored: Balance = backup.map(row => {
    const old = remaining.get(row.id)
    remaining.delete(row.id)
    if ("deleted" in row) return { ...row, updatedAt }
    const days: BalancePlan["days"] = {}
    if (old && "days" in old) for (const date of Object.keys(old.days)) days[date] = { updatedAt }
    for (const [date, entry] of Object.entries(row.days)) days[date] = { ...entry, updatedAt }
    return { ...row, updatedAt, days }
  })
  for (const id of remaining.keys()) restored.push({ id, deleted: true, updatedAt })
  return restored
}

export function zeroStreaks(days: BalancePlan["days"], today: Date) {
  const todayKey = formatDateOnly(today)
  const through = days[todayKey]?.amount === undefined ? subDays(today, 1) : today
  const zeroes = Object.keys(days).filter(date => date <= todayKey && days[date].amount === 0).sort()
  let best = 0
  let run = 0
  let last: Date | undefined
  for (const date of zeroes) {
    const current = parseDateOnly(date)
    run = last && differenceInCalendarDays(current, last) === 1 ? run + 1 : 1
    best = Math.max(best, run)
    last = current
  }
  const current = last && differenceInCalendarDays(through, last) === 0 ? run : 0
  return { current, best, through }
}

// Only count attempts with the named replacement. Prior choices keep their own history.
export function swapHistory(plan: BalancePlan, dates: string[], replacement: NonNullable<BalancePlan["replacement"]>) {
  const history = dates.map(key => {
    const swap = plan.days[key]?.swap
    return !swap || swap.outcome === "unneeded" || swap.name !== replacement.name || swap.habitId !== replacement.habitId
      ? null : swap.outcome === "yes"
  })
  return { history, swaps: history.filter(Boolean).length, urges: history.filter(v => v !== null).length }
}

export function balancePeriod(days: BalancePlan["days"], end: Date, length: number) {
  const dates = Array.from({ length }, (_, i) => formatDateOnly(subDays(end, length - 1 - i)))
  let total = 0, logged = 0, zeroes = 0, peak = 0, swaps = 0, opportunities = 0
  let previous = 0, previousLogged = 0
  const measured = { yes: { count: 0, total: 0 }, no: { count: 0, total: 0 } }
  for (const [i, date] of dates.entries()) {
    const entry = days[date]
    if (entry?.amount !== undefined) {
      logged++
      total += entry.amount
      if (entry.amount === 0) zeroes++
      peak = Math.max(peak, entry.amount)
      const answer = entry.swap?.outcome
      if (answer === "yes" || answer === "no") {
        measured[answer].count++
        measured[answer].total += entry.amount
      }
    }
    if (entry?.swap?.outcome === "yes") swaps++
    if (entry?.swap && entry.swap.outcome !== "unneeded") opportunities++

    const before = days[formatDateOnly(subDays(end, length + i))]?.amount
    if (before !== undefined) {
      previousLogged++
      previous += before
    }
  }
  // Comparing partial windows can make a missed check-in look like progress.
  const change = logged === length && previousLogged === length
    ? Math.round((total - previous) * 100) / 100
    : undefined
  // Only compare measured days with an explicit opportunity. A single day
  // in either group is too little to present as a pattern.
  const averages = measured.yes.count >= 2 && measured.no.count >= 2
    ? { withSwap: measured.yes.total / measured.yes.count, withoutSwap: measured.no.total / measured.no.count }
    : undefined
  return { dates, total, logged, zeroes, peak, swaps, opportunities, change, averages }
}
