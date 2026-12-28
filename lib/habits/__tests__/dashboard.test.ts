import { describe, expect, it } from "vitest"
import { dashboardSchema, dashboardSnapshot, suggestedWidgets, type DashboardData, type Widget } from "../dashboard"
import { dashboardReport } from "../api/dashboard-summary"
import { freshStorageData } from "../default-data"
import { stampChangedFields, mergeFieldStamped } from "../habit-sync"
import type { BalancePlan } from "../balance"
import type { Habit, UserPreferences } from "../types"

const date = "2026-08-09"
const updatedAt = date + "T12:00:00Z"
const habit = (id: string): Habit => ({ name: id, id, createdAt: "2026-01-01T00:00:00Z", schedule: { type: "daily" }, time: "08:00", color: "blue" })
const plan: BalancePlan = {
  id: "s", name: "Sugar", unit: "g", updatedAt, replacement: { name: "Fruit" },
  goals: { "2026-08-03": { limit: 10, daysPerWeek: 5, reduction: { by: 2, until: 2 } } },
  days: {
    "2026-08-04": { updatedAt, amount: 20, swap: { name: "Water", outcome: "yes" } },
    "2026-08-05": { updatedAt, amount: 5, swap: { name: "Fruit", outcome: "yes" } },
    "2026-08-06": { updatedAt, amount: 0, swap: { name: "Fruit", outcome: "no" } },
    "2026-08-07": { updatedAt, swap: { name: "Fruit", outcome: "unneeded" } },
    "2026-08-08": { updatedAt, amount: 0 },
  },
}
const data: DashboardData = { habits: [habit("walk")], completions: [], balance: [plan] }
const widgets: Widget[] = [{ kind: "without", id: "s" }, { kind: "reduce", id: "s" }, { kind: "replace", id: "s" }]

describe("daily dashboard", () => {
  it("bounds the view, not the account, and respects explicit empty and automatic layouts", () => {
    const all = Array.from({ length: 9 }, (_, i) => habit(String(i)))
    const many = { ...data, habits: all, profile: { focusHabits: ["8"] } }
    const selected = suggestedWidgets(many, date)
    expect(selected).toHaveLength(6)
    expect(selected[0]).toEqual({ kind: "habit", id: "8" })
    expect(many.habits).toHaveLength(9)
    expect(dashboardSnapshot({ ...many, preferences: { dashboard: [] } }, date).slots).toEqual([])
    expect(dashboardSnapshot({ ...many, preferences: { dashboard: null } }, date).slots).toHaveLength(6)
    expect(dashboardSchema.safeParse([...selected, { kind: "habit", id: "7" }]).success).toBe(false)
    expect(dashboardSchema.safeParse([widgets[1], widgets[1]]).success).toBe(false)
    expect(dashboardSchema.safeParse(widgets).success).toBe(true)
  })

  it("keeps missing days distinct from zero and counts only urges for the displayed replacement", () => {
    const view = dashboardSnapshot({ ...data, preferences: { dashboard: widgets } }, date)
    expect(view.checkedIn).toBe(0)
    expect(view.slots[0]).toMatchObject({ daysWithout: 1, history: [null, false, false, true, null, true, null] })
    expect(view.slots[1]).toMatchObject({ goal: { limit: 10, within: 3, measured: 4 } })
    expect(view.slots[2]).toMatchObject({ swaps: 1, urges: 2, history: [null, null, true, false, null, null, null] })
    const old = dashboardSnapshot({ ...data, preferences: { dashboard: widgets } }, "2026-08-04", date)
    expect(old.slots[2]).toMatchObject({ replacement: "Water", swaps: 1, urges: 1 })
  })

  it("shares the selected order and honest denominators with the assistant in both languages", () => {
    for (const language of ["es", "en"] as const) {
      const view = dashboardReport({ ...freshStorageData(), ...data, preferences: { language, dashboard: widgets } }, date)
      expect(view.slots[2]).toMatchObject({
        position: 3, title: "Sugar → Fruit", detail: language === "es" ? "1 de 2 días con antojo" : "1 of 2 days with an urge",
      })
    }
  })

  it("excludes off-days and stale sources without shifting positions or silently replacing them", () => {
    const walk: Habit = { ...habit("walk"), schedule: { type: "specific_days", days: [1] } }
    const view = dashboardSnapshot({
      ...data, habits: [walk, { ...habit("read"), archived: true }],
      preferences: { dashboard: [{ kind: "habit", id: "walk" }, { kind: "habit", id: "read" }, { kind: "replace", id: "gone" }, widgets[0]] },
    }, date)
    expect(view.due).toBe(1)
    expect(view.slots.map(s => s.available)).toEqual([true, false, false, true])
    expect(view.slots[3].position).toBe(4)
  })

  it("keeps a newer dashboard when a stale browser changes a different preference", () => {
    const start: UserPreferences = { dashboard: [] }
    const server = stampChangedFields(start, { dashboard: widgets }, updatedAt)
    const tab = stampChangedFields(start, { ...start, language: "es" }, "2026-08-10T00:00:00Z")
    expect(mergeFieldStamped(tab, server, "2026-08-01T00:00:00Z")).toMatchObject({ dashboard: widgets, language: "es" })
  })
})
