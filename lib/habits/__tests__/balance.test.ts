import { describe, expect, it } from "vitest"
import {
  activePlans, balancePeriod, balanceSchema, mergeBalance, parseAmount, restoreBalance, startingDays, zeroStreaks,
  type BalanceDay, type BalancePlan, type SwapOutcome,
} from "@/lib/habits/balance"
import { formatDateOnly, parseDateOnly } from "@/lib/habits/date-utils"

const first = "2026-03-01T10:00:00.000Z"
const second = "2026-03-02T10:00:00.000Z"
const third = "2026-03-03T10:00:00.000Z"
const today = parseDateOnly("2026-03-09")
const replacement = { name: "Take a walk", habitId: "walk" }
const plan: BalancePlan = {
  id: "0dddb818-7ee1-47d2-846b-4d4f989b2411",
  name: "Sugar", unit: "g", updatedAt: first, replacement, days: {},
}
const day = (amount?: number, outcome?: SwapOutcome): BalanceDay => ({
  updatedAt: first, amount, swap: outcome && { ...replacement, outcome },
})

describe("Balance check-ins", () => {
  it("accepts explicit zero and decimal comma or point without turning blanks or invalid input into zero", () => {
    expect(parseAmount("0")).toBe(0)
    expect(parseAmount("1,25")).toBe(1.25)
    expect(parseAmount(".5")).toBe(0.5)
    for (const input of ["", " ", "-1", "NaN", "Infinity", "1e2", "0.001", "1000000", "2,3.4"]) {
      expect(parseAmount(input)).toBeUndefined()
    }
  })

  it("backfills only a user-confirmed run through the local day, with no assumed swaps", () => {
    const days = startingDays(today, 30, first)
    expect(Object.keys(days)).toHaveLength(30)
    expect(zeroStreaks(days, today).current).toBe(30)
    expect(balancePeriod(days, today, 30)).toMatchObject({ logged: 30, opportunities: 0, swaps: 0 })
    for (const count of [-1, 0, 2.5, 999999]) expect(startingDays(today, count, first)).toEqual({})
  })

  it("compares amounts on swap and non-swap days only with repeated, measured opportunities", () => {
    const days = {
      "2026-03-03": day(1, "yes"), "2026-03-04": day(0, "yes"), "2026-03-05": day(100, "unneeded"),
      "2026-03-06": day(40), "2026-03-07": day(4, "no"), "2026-03-08": day(undefined, "no"),
    }
    expect(balancePeriod(days, today, 7).averages).toBeUndefined()
    expect(balancePeriod({ ...days, "2026-03-09": day(8, "no") }, today, 7).averages)
      .toEqual({ withSwap: 0.5, withoutSwap: 6 })
  })

  it("counts only consecutive, explicitly logged zeroes including a run across a DST change", () => {
    const days = {
      "2026-03-04": day(0), "2026-03-05": day(0), "2026-03-06": day(undefined, "yes"),
      "2026-03-07": day(0), "2026-03-08": day(0), "2026-03-10": day(0),
    }
    expect(zeroStreaks(days, today)).toMatchObject({ current: 2, best: 2 })
    expect(formatDateOnly(zeroStreaks(days, today).through)).toBe("2026-03-08")
    expect(zeroStreaks({ ...days, "2026-03-09": day(0) }, today)).toMatchObject({ current: 3, best: 3 })
    expect(zeroStreaks({ ...days, "2026-03-09": day(0.1) }, today)).toMatchObject({ current: 0, best: 2 })
    expect(zeroStreaks({ ...days, "2026-03-08": day() }, today)).toMatchObject({ current: 0, best: 2 })
    expect(zeroStreaks({}, today)).toMatchObject({ current: 0, best: 0 })
  })

  it("credits swaps with or without consumption and excludes missing answers and no-urge days", () => {
    const period = balancePeriod({
      "2026-03-02": day(30, "yes"), "2026-03-03": day(0, "unneeded"), "2026-03-04": day(2.5, "yes"),
      "2026-03-05": day(0), "2026-03-06": day(undefined, "yes"), "2026-03-07": day(1, "no"),
      "2026-03-08": day(), "2026-03-10": day(20),
    }, today, 7)
    expect(period).toMatchObject({ logged: 4, zeroes: 2, total: 3.5, swaps: 2, opportunities: 3, peak: 2.5 })
    expect(period.dates[0]).toBe("2026-03-03")
    expect(period.dates.at(-1)).toBe("2026-03-09")
    expect(period.change).toBeUndefined()
  })

  it("compares adjacent complete periods only, including an all-zero baseline", () => {
    const days = {
      "2026-03-06": day(0), "2026-03-07": day(0), "2026-03-08": day(0.1), "2026-03-09": day(0.2),
    }
    expect(balancePeriod(days, today, 2).change).toBe(0.3)
    expect(balancePeriod({ ...days, "2026-03-07": day(3) }, today, 2).change).toBe(-2.7)
    expect(balancePeriod({ ...days, "2026-03-07": day() }, today, 2).change).toBeUndefined()
    expect(balancePeriod({ ...days, "2026-03-08": day() }, today, 2).change).toBeUndefined()
  })
})

describe("Balance storage", () => {
  it("validates dates, swap answers, quantities, and unique plan IDs in backups", () => {
    expect(balanceSchema.safeParse([plan, plan]).success).toBe(false)
    expect(balanceSchema.safeParse([{ ...plan, days: { "2026-02-30": day(0) } }]).success).toBe(false)
    for (const invalid of [day(-1), day(NaN), { ...day(0), swap: { name: "Walk", outcome: "maybe" } }]) {
      expect(balanceSchema.safeParse([{ ...plan, days: { "2026-03-08": invalid } }]).success).toBe(false)
    }
    const entry = day(1, "no")
    const backup = [{ ...plan, days: { "2026-03-08": entry } }]
    expect(balanceSchema.parse(JSON.parse(JSON.stringify(backup)))).toEqual(backup)
  })

  it("preserves prior swaps after a replacement change and merges independent days from stale tabs", () => {
    const one = { ...plan, days: { "2026-03-05": day(1, "yes") } }
    const two = { ...plan, updatedAt: second, replacement: { name: "Fruit" }, days: { "2026-03-06": day(0) } }
    const merged = mergeBalance([one], [two])
    expect(merged).toEqual([{ ...two, days: { ...one.days, ...two.days } }])
    expect(mergeBalance([two], [one])).toEqual(merged)
    expect(mergeBalance(undefined, merged)).toEqual(merged)
  })

  it("keeps cleared dates and deleted plans cleared when an older device saves", () => {
    const original = { ...plan, days: { "2026-03-05": day(1, "yes") } }
    const cleared = { ...plan, days: { "2026-03-05": { updatedAt: second } } }
    const deleted = { id: plan.id, deleted: true, updatedAt: third } as const
    expect(mergeBalance([original], [cleared])).toEqual([cleared])
    expect(mergeBalance([cleared], [original])).toEqual([cleared])
    expect(mergeBalance([original], [deleted])).toEqual([deleted])
    expect(activePlans(mergeBalance([deleted], [original]))).toEqual([])
  })

  it("restores a backup and supports undo even after smart sync", () => {
    const before = [{ ...plan, days: { "2026-03-05": day(4) } }]
    const backup = [{ ...plan, days: { "2026-03-06": day(0) } }]
    const restored = mergeBalance(restoreBalance(before, backup, second), before)
    expect(balancePeriod(activePlans(restored)[0].days, today, 7)).toMatchObject({ logged: 1, total: 0 })
    const undone = mergeBalance(restoreBalance(restored, before, third), restored)
    expect(balancePeriod(activePlans(undone)[0].days, today, 7)).toMatchObject({ logged: 1, total: 4 })
    expect(activePlans(mergeBalance(restoreBalance(before, [], second), before))).toEqual([])
  })
})
