import { describe, expect, it } from "vitest"
import { addDays } from "date-fns"
import { balanceSchema, changeGoal, goalProgress, mergeBalance, restoreBalance, zeroStreaks, type BalancePlan } from "../balance"
import { formatDateOnly, parseDateOnly } from "../date-utils"

const start = "2026-03-05"
const date = (offset: number) => formatDateOnly(addDays(parseDateOnly(start), offset))
const goal = { limit: 10, daysPerWeek: 5, reduction: { by: 2, until: 7 } }
const stamp = "2026-03-05T10:00:00.000Z"
function example(amounts: (number | undefined)[] = []): BalancePlan {
  return {
    id: "0dddb818-7ee1-47d2-846b-4d4f989b2411", name: "Sugar", unit: "g", updatedAt: stamp,
    goals: { [start]: goal },
    days: Object.fromEntries(amounts.map((amount, index) => [date(index), { updatedAt: stamp, amount }])),
  }
}

describe("Personal weekly goals", () => {
  it("leaves earlier and legacy streak-only days alone", () => {
    expect(goalProgress(example(), date(-1))).toBeNull()
    expect(goalProgress({ ...example(), goals: undefined }, start)).toBeNull()
    expect(changeGoal(undefined, start, null)).toBeUndefined()
  })

  it("counts an exact limit, tolerates higher days and keeps zero streaks independent", () => {
    const plan = example([10, 11, 9, 8, 12, 0, 0])
    expect(goalProgress(plan, date(4))).toMatchObject({ within: 3, above: 2, remainingDays: 2, met: false, withinToday: false })
    expect(goalProgress(plan, date(6))).toMatchObject({
      weekStart: start, weekEnd: date(6), within: 5, measured: 7, met: true, limit: 10, nextLimit: 8,
    })
    expect(zeroStreaks(plan.days, parseDateOnly(date(6))).current).toBe(2)
    expect(goalProgress(plan, date(7))).toMatchObject({ weekStart: date(7), within: 0, limit: 8, withinToday: null })
  })

  it("holds a step for an incomplete week even with a replacement and enough qualifying days", () => {
    const plan = example([1, 2, 3, 4, 5, 6, undefined])
    plan.days[date(6)].swap = { name: "Fruit", outcome: "yes" }
    expect(goalProgress(plan, date(6))).toMatchObject({ met: true, within: 6, measured: 6, nextLimit: 10 })
    expect(goalProgress(plan, date(42))?.limit).toBe(10)
    plan.days[date(6)].amount = 20
    expect(goalProgress(plan, date(42))?.limit).toBe(8)
  })

  it("holds when the target is missed and never crosses the chosen floor", () => {
    const plan = example([...Array(7).fill(15), ...Array(21).fill(7)])
    expect([7, 14, 21, 28].map(i => goalProgress(plan, date(i))?.limit)).toEqual([10, 8, 7, 7])
    expect(changeGoal(plan, date(22), { limit: 7, daysPerWeek: 5 })).toBe(plan.goals)
  })

  it("rounds steps to hundredths and accepts a flexible zero limit", () => {
    const plan = example(Array(28).fill(0))
    plan.goals = { [start]: { limit: 0.3, daysPerWeek: 7, reduction: { by: 0.1, until: 0 } } }
    expect([7, 14, 21, 28].map(i => goalProgress(plan, date(i))?.limit)).toEqual([0.2, 0.1, 0, 0])
    plan.goals = { [start]: { limit: 0, daysPerWeek: 3 } }
    expect(goalProgress(plan, date(2))).toMatchObject({ met: true, nextLimit: 0 })
  })

  it("keeps the active week on unrelated edits, starts a new week for a new goal and can go back to days without", () => {
    const plan = example(Array(9).fill(0))
    expect(changeGoal(plan, date(8), { ...goal, limit: 8 })).toBe(plan.goals)
    plan.goals = changeGoal(plan, date(8), { limit: 3, daysPerWeek: 4 })
    plan.goals = changeGoal(plan, date(9), null)
    expect(goalProgress(plan, date(7))?.limit).toBe(8)
    expect(goalProgress(plan, date(8))).toMatchObject({ weekStart: date(8), limit: 3, within: 1 })
    expect(goalProgress(plan, date(9))).toBeNull()
    const saved = restoreBalance([], [plan], "2026-03-14T10:00:00.000Z")
    expect(balanceSchema.parse(mergeBalance([example()], saved))).toEqual(saved)
  })

  it("rejects malformed, negative, fractional-day or increasing goals in backups", () => {
    for (const patch of [
      { limit: -1 }, { limit: 0.001 }, { daysPerWeek: 0 }, { daysPerWeek: 8 }, { daysPerWeek: 2.5 },
      { reduction: { by: 0, until: 2 } }, { reduction: { by: 2, until: 10 } }, { reduction: { by: 1 } },
    ]) {
      expect(balanceSchema.safeParse([{ ...example(), goals: { [start]: { ...goal, ...patch } } }]).success).toBe(false)
    }
  })
})
