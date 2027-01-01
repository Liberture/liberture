import { subDays } from "date-fns"
import { z } from "zod"
import { activePlans, balanceQuantity, goalProgress, swapHistory, zeroStreaks } from "./balance"
import { formatDateOnly, parseDateOnly } from "./date-utils"
import { isHabitDueOnDate } from "./habit-utils"
import { isReadingHabit } from "./reading-passages"
import { formatMessage, plural } from "@/lib/i18n-format"
import type { HabitsDictionary, Locale } from "@/lib/translations"
import type { StorageData } from "./types"

export const DASHBOARD_SIZE = 6
export const widgetKinds = ["habit", "without", "reduce", "replace"] as const
export type WidgetKind = typeof widgetKinds[number]
const widget = z.strictObject({ kind: z.enum(widgetKinds), id: z.string().trim().min(1) })
export type Widget = z.infer<typeof widget>
export const widgetKey = (item: Widget) => item.kind + ":" + item.id
// null follows suggestions. An explicitly empty dashboard stays empty.
export const dashboardSchema = z.array(widget).max(DASHBOARD_SIZE)
  .refine(items => new Set(items.map(widgetKey)).size === items.length).nullable()

export type DashboardData = Pick<StorageData, "habits" | "completions" | "balance" | "profile" | "preferences" | "accessibility">

export function widgetChoices(data: DashboardData, today: string) {
  const habits = (data.habits ?? []).filter(h => !h.archived)
  const plans = activePlans(data.balance)
  return {
    habit: habits,
    without: plans,
    reduce: plans.filter(plan => goalProgress(plan, today)),
    replace: plans.filter(plan => plan.replacement),
  }
}

/** Start with focus habits, then mix in each plan and its optional swap. */
export function suggestedWidgets(data: DashboardData, today: string): Widget[] {
  const choices = widgetChoices(data, today)
  const focus = data.profile?.focusHabits ?? []
  const habits = [...choices.habit].sort((a, b) => {
    const rank = (id: string) => focus.includes(id) ? focus.indexOf(id) : focus.length
    return rank(a.id) - rank(b.id)
  })
  const items: Widget[] = []
  for (let i = 0; items.length < DASHBOARD_SIZE && (i < habits.length || i < choices.without.length); i++) {
    if (habits[i]) items.push({ kind: "habit", id: habits[i].id })
    const plan = choices.without[i]
    if (plan) {
      items.push({ kind: choices.reduce.includes(plan) ? "reduce" : "without", id: plan.id })
      if (plan.replacement) items.push({ kind: "replace", id: plan.id })
    }
  }
  return items.slice(0, DASHBOARD_SIZE)
}

export function dashboardSnapshot(data: DashboardData, date: string, today = date) {
  const saved = dashboardSchema.safeParse(data.preferences?.dashboard).data
  const items = saved ?? suggestedWidgets(data, today)
  const end = parseDateOnly(date)
  const dates = Array.from({ length: 7 }, (_, i) => formatDateOnly(subDays(end, 6 - i)))
  const plans = activePlans(data.balance)
  const slots = items.map(({ kind, id }, index) => {
    const position = index + 1
    const missing = { kind, id, position, available: false, checkedIn: false, due: false } as const
    const base = { id, position, available: true } as const
    if (kind === "habit") {
      const habit = data.habits?.find(h => h.id === id && !h.archived)
      if (!habit) return missing
      const rows = (data.completions ?? []).filter(c => c.habitId === id)
      const done = new Set(rows.filter(c => c.completed).map(c => c.date))
      const due = (day: string) => isHabitDueOnDate(habit, parseDateOnly(day), done, data.preferences?.weekStartsOn, end)
      const history = dates.map(day => done.has(day) ? true : due(day) ? false : null)
      const entry = rows.find(c => c.date === date)
      const fields = habit.dataEntry?.enabled ? habit.dataEntry.fields : undefined
      const completed = done.has(date)
      const recorded = fields?.some(field => entry?.data?.[field.id] !== undefined)
      return {
        ...base, kind, name: habit.name, history, due: due(date), completed, checkedIn: completed || !!recorded,
        input: isReadingHabit(habit.readingContent) ? "reading" : habit.dataEntry?.enabled ? "value" : "check",
        fields,
        values: entry?.data,
      } as const
    }
    const plan = plans.find(p => p.id === id)
    if (!plan) return missing
    const entry = plan.days[date]
    const common = { ...base, name: plan.name, due: true }
    if (kind === "replace") {
      const replacement = entry?.swap ?? plan.replacement
      if (!replacement) return missing
      return {
        ...common, kind, ...swapHistory(plan, dates, replacement), replacement: replacement.name, outcome: entry?.swap?.outcome,
        checkedIn: !!entry?.swap,
      } as const
    }
    const amount = entry?.amount
    const amounts = dates.map(key => plan.days[key]?.amount ?? null)
    const measured = { ...common, unit: plan.unit, amount, checkedIn: amount !== undefined }
    if (kind === "reduce") {
      const goal = goalProgress(plan, date)
      if (!goal) return missing
      const history = amounts.map((value, i) => {
        if (value === null || dates[i] < goal.start) return null
        const limit = dates[i] >= goal.weekStart ? goal.limit : goalProgress(plan, dates[i])?.limit
        return limit == null ? null : value <= limit
      })
      return { ...measured, kind, goal, history } as const
    }
    const history = amounts.map(value => value === null ? null : value === 0)
    return {
      ...measured, kind, history,
      daysWithout: data.accessibility?.compassionateMode ? undefined : zeroStreaks(plan.days, end).current,
    } as const
  })
  return {
    date, automatic: saved == null, slots,
    due: slots.filter(s => s.due).length,
    checkedIn: slots.filter(s => s.due && s.checkedIn).length,
  }
}

export type DashboardSlot = ReturnType<typeof dashboardSnapshot>["slots"][number]

export function describeWidget(slot: DashboardSlot, locale: Locale, app: HabitsDictionary["app"]) {
  const { dashboard: t, balance } = app
  if (!slot.available) return { title: t.unavailable, detail: t.reselect }
  const title = slot.kind === "replace" ? slot.name + " → " + slot.replacement : slot.name
  const count = slot.history.filter(Boolean).length
  if (slot.kind === "habit") {
    const field = slot.fields?.find(f => f.type === "number")
    const value = field && slot.values?.[field.id]
    const progress = field && typeof value === "number"
      ? [value.toLocaleString(locale), field.goalValue ? "/ " + field.goalValue.toLocaleString(locale) : "", field.unit || field.label].filter(Boolean).join(" ")
      : undefined
    return { title, detail: plural(t.completed, count), progress }
  }
  if (slot.kind === "replace") return {
    title, detail: slot.urges ? plural(t.swaps, slot.urges, { swapped: slot.swaps }) : t.noUrges,
  }
  const quantity = balanceQuantity(slot.unit, locale, balance)
  const total = slot.amount === undefined ? undefined : quantity(slot.amount)
  if (slot.kind === "reduce") {
    const { limit, within, daysPerWeek } = slot.goal
    const limitLabel = quantity(limit)
    const detail = slot.goal.met ? formatMessage(t.met, { limit: limitLabel, days: plural(balance.days, within) })
      : formatMessage(t.week, { limit: limitLabel, within, target: daysPerWeek })
    const next = slot.goal.possibleNextLimit < limit
      ? formatMessage(slot.goal.nextLimit < limit ? t.next : t.possible, { limit: quantity(slot.goal.possibleNextLimit) }) : undefined
    return { title, total, detail, next }
  }
  const detail = slot.daysWithout ? plural(t.without, slot.daysWithout)
    : slot.history.every(day => day === null) ? balance.voice.unmeasured : plural(t.zeroes, count)
  return { title, total, detail }
}
