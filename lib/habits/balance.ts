import { z } from "zod"
import { differenceInCalendarDays, subDays } from "date-fns"
import { formatDateOnly, parseDateOnly } from "./date-utils"

const name = z.string().trim().min(1).max(80)
const timestamp = z.iso.datetime()
const replacement = z.object({ name: z.string().trim().min(1), habitId: z.string().min(1).optional() })
const amount = z.number().nonnegative().max(999999).multipleOf(0.01)

// No amount means unknown, even when the person answered the swap question.
// An empty, timestamped day clears an entry across devices.
const day = z.object({
  updatedAt: timestamp,
  amount: amount.optional(),
  swap: replacement.extend({ outcome: z.enum(["yes", "no", "unneeded"]) }).optional(),
})
const plan = z.object({
  id: z.uuid(),
  updatedAt: timestamp,
  name,
  unit: z.string().trim().min(1).max(24),
  replacement: replacement.optional(),
  days: z.record(z.iso.date(), day),
})
const deleted = plan.pick({ id: true, updatedAt: true }).extend({ deleted: z.literal(true) })
export const balanceSchema = z.array(z.union([deleted, plan]))
  .refine(rows => new Set(rows.map(row => row.id)).size === rows.length)

export type Balance = z.infer<typeof balanceSchema>
export type BalancePlan = z.infer<typeof plan>
export type BalanceDay = z.infer<typeof day>
export type SwapOutcome = NonNullable<BalanceDay["swap"]>["outcome"]

export function activePlans(rows: Balance = []): BalancePlan[] {
  return rows.filter((row): row is BalancePlan => "days" in row)
}

export function parseAmount(value: string) {
  const text = value.trim().replace(",", ".")
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(text)) return undefined
  return amount.safeParse(Number(text)).data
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
