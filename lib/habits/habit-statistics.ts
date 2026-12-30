import { formatDateOnly } from "./date-utils"
import { calculateSuccessCounts, inferTimeOfDay, isHabitActiveOnDate, isHabitDueOnDate, type WeekStart } from "./habit-utils"
import type { DataEntryField, Habit, HabitCompletion } from "./types"

export interface NumericFieldStats {
  field: DataEntryField
  points: { date: string; value: number; logged: boolean }[]
  average: number
  total: number
  min: number
  max: number
  zeroDays: number
  missingDays: number
}

function numericValue(raw: number | string | undefined): number | undefined {
  const value = typeof raw === "string" && raw.trim() ? Number(raw) : raw
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

export function numericFieldStats(field: DataEntryField, points: NumericFieldStats["points"]): NumericFieldStats {
  const values = points.map(point => point.value)
  const total = values.reduce((sum, value) => sum + value, 0)
  return {
    field,
    points,
    average: total / points.length,
    total,
    min: Math.min(...values),
    max: Math.max(...values),
    zeroDays: values.filter(value => value === 0).length,
    missingDays: points.filter(point => !point.logged).length,
  }
}

/** No scheduled work is different from a scheduled day with no check-in. */
export function habitRate(habit: Habit, completions: HabitCompletion[], length: number, end: Date, weekStartsOn: WeekStart) {
  const { done, expected } = calculateSuccessCounts(habit, completions, length, end, weekStartsOn)
  return expected ? Math.round(100 * done / expected) : null
}

export function averageHabitRate(rows: { rate: number | null }[]) {
  const rates = rows.flatMap(row => row.rate ?? [])
  return rates.length ? Math.round(rates.reduce((sum, rate) => sum + rate, 0) / rates.length) : null
}

export function habitRateRows(habits: Habit[], completions: HabitCompletion[], days: Date[], weekStartsOn: WeekStart) {
  const end = days[days.length - 1]
  return habits
    .filter(habit => days.some(day => isHabitActiveOnDate(habit, day, end)))
    .map(habit => ({ habit, rate: habitRate(habit, completions, days.length, end, weekStartsOn) }))
}

/** A day with scheduled work and no check-ins contributes zero to the daily
 * average. A day without any scheduled habits or check-ins is a rest day. */
export function habitOverview(habits: Habit[], completions: HabitCompletion[], days: Date[], weekStartsOn: WeekStart) {
  const rows = habitRateRows(habits, completions, days, weekStartsOn)
  const end = days[days.length - 1]
  const slots = {
    morning: { done: 0, scheduled: 0 },
    afternoon: { done: 0, scheduled: 0 },
    evening: { done: 0, scheduled: 0 },
    anytime: { done: 0, scheduled: 0 },
  }
  const daily = days.map(day => ({ date: formatDateOnly(day), value: 0, scheduled: 0, logged: true }))
  for (const { habit } of rows) {
    const done = new Set(completions.filter(c => c.habitId === habit.id && c.completed).map(c => c.date))
    const slot = slots[habit.timeOfDay ?? inferTimeOfDay(habit.time)]
    days.forEach((day, index) => {
      const point = daily[index]
      const completed = done.has(point.date)
      if (completed && isHabitActiveOnDate(habit, day, end)) point.value++
      if (!isHabitDueOnDate(habit, day, done, weekStartsOn, end)) return
      point.scheduled++
      slot.scheduled++
      if (completed) slot.done++
    })
  }
  return {
    rows,
    slots,
    points: daily.filter(day => day.scheduled || day.value),
    total: daily.reduce((sum, point) => sum + point.value, 0),
    averageRate: averageHabitRate(rows),
  }
}

/** Average on a clock face so 23:55 and 00:05 average to midnight. */
function completionTime(entries: HabitCompletion[], scheduled: string) {
  const minutes = entries
    .flatMap(entry => entry.completedAt ? [new Date(entry.completedAt)] : [])
    .map(date => date.getHours() * 60 + date.getMinutes())
    .filter(Number.isFinite)
  if (!minutes.length) return
  const angles = minutes.map(value => value * Math.PI / 720)
  const sin = angles.reduce((sum, angle) => sum + Math.sin(angle), 0)
  const cos = angles.reduce((sum, angle) => sum + Math.cos(angle), 0)
  const average = (Math.round(Math.atan2(sin, cos) * 720 / Math.PI) + 1440) % 1440
  const [hour, minute] = scheduled?.split(":").map(Number) ?? []
  const offset = average - (hour * 60 + minute)
  const difference = offset > 720 ? offset - 1440 : offset < -720 ? offset + 1440 : offset
  return { average, difference: Number.isFinite(difference) ? difference : undefined }
}

/** A checkmark and a logged amount are independent. Only the statistics view
 * fills missing amounts with zero; it never creates a check-in for those days. */
export function habitPeriodData(
  habit: Habit,
  completions: HabitCompletion[],
  days: Date[],
  weekStartsOn: WeekStart,
  today: Date,
) {
  // Keep the whole week available even when the range starts midweek.
  const byDate = new Map<string, HabitCompletion>()
  for (const entry of completions) {
    if (entry.habitId === habit.id) byDate.set(entry.date, entry)
  }
  const completedDates = new Set<string>()
  for (const entry of byDate.values()) {
    if (entry.completed) completedDates.add(entry.date)
  }

  const due = days
    .filter(day => day <= today && isHabitDueOnDate(habit, day, completedDates, weekStartsOn, today))
  const dates = due.map(formatDateOnly)
  const entries = dates.flatMap(date => byDate.get(date) ?? [])
  const completed = entries.filter(entry => entry.completed)
  const weekdays = Array.from({ length: 7 }, (_, i) => ({ day: (i + weekStartsOn) % 7, scheduled: 0, done: 0 }))
  due.forEach((day, index) => {
    const bucket = weekdays[(day.getDay() + 7 - weekStartsOn) % 7]
    bucket.scheduled++
    if (completedDates.has(dates[index])) bucket.done++
  })
  const fields = habit.dataEntry?.enabled ? habit.dataEntry.fields : []
  const textFields = fields.filter(field => field.type === "text")
  const numericStats: NumericFieldStats[] = []

  for (const field of fields) {
    if (field.type !== "number" || !dates.length) continue
    const points = dates.map(date => {
      const value = numericValue(byDate.get(date)?.data?.[field.id])
      return { date, value: value ?? 0, logged: value !== undefined }
    })
    numericStats.push(numericFieldStats(field, points))
  }

  return {
    completed,
    weekdays,
    scheduled: dates.length,
    time: completionTime(completed, habit.time),
    daysWithData: entries.filter(entry => Object.values(entry.data ?? {}).some(value =>
      typeof value === "string" ? value.trim() !== "" : Number.isFinite(value)
    )).length,
    textEntries: entries.filter(entry => textFields.some(field => {
      const text = entry.data?.[field.id]
      return typeof text === "string" && text.trim() !== ""
    })).length,
    numericStats,
  }
}
