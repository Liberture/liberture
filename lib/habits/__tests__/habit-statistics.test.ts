import { describe, expect, it } from "vitest"
import { parseDateOnly } from "../date-utils"
import { habitOverview, habitPeriodData, numericFieldStats } from "../habit-statistics"
import type { DataEntryField, Habit, HabitCompletion } from "../types"

// Monday through Sunday, using local dates as the tracker does.
const dates = ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11"]
const days = dates.map(parseDateOnly)
const reps: DataEntryField = { id: "reps", type: "number", label: "Repetitions", goalValue: 20 }
const habit: Habit = {
  id: "h", name: "Push-ups", color: "#33aaff", time: "", createdAt: "2026-09-01",
  schedule: { type: "daily" }, dataEntry: { enabled: true, fields: [reps] },
}
const entry = (day: number, data?: HabitCompletion["data"], completed = true): HabitCompletion => ({
  date: dates[day], habitId: habit.id, completed, data,
})

describe("habitPeriodData", () => {
  it("averages the plotted days, including explicit zeros, missed days and partial progress", () => {
    const entries = [
      entry(0, { reps: 20 }), entry(1, { reps: 0 }), entry(3, { reps: 10 }, false),
      entry(4), entry(5, { reps: "12" }), entry(6, { reps: "0" }, false),
      { ...entry(2, { reps: 100 }), habitId: "other" },
    ]
    const { numericStats: [stats], completed, daysWithData } = habitPeriodData(habit, entries, days, 1, days[6])
    expect(stats.points.map(point => point.value)).toEqual([20, 0, 0, 10, 0, 12, 0])
    expect(stats.points.map(point => point.logged)).toEqual([true, true, false, true, false, true, true])
    expect(stats).toMatchObject({ total: 42, average: 6, min: 0, max: 20, zeroDays: 4, missingDays: 2 })
    expect(completed).toHaveLength(4)
    expect(daysWithData).toBe(5)
  })

  it("keeps an entirely missed period visible without manufacturing check-ins", () => {
    const data = habitPeriodData(habit, [], days, 1, days[6])
    expect(data.numericStats[0]).toMatchObject({ average: 0, total: 0, min: 0, max: 0, zeroDays: 7 })
    expect(data.numericStats[0].points.map(point => point.date)).toEqual(dates)
    expect(data.completed).toEqual([])
    expect(data.daysWithData).toBe(0)
  })

  it("excludes dates before tracking, archive gaps, fixed rest days and future days", () => {
    const scheduled: Habit = {
      ...habit, createdAt: dates[1], schedule: { type: "specific_days", days: [1, 2, 3, 4, 6, 0] },
      archiveHistory: [{ archivedAt: dates[2], unarchivedAt: dates[3] }],
    }
    const entries = [entry(0, { reps: 100 }), entry(2, { reps: 100 }), entry(4, { reps: 100 }), entry(5, { reps: 18 }), entry(6, { reps: 100 })]
    const [stats] = habitPeriodData(scheduled, entries, days, 1, days[5]).numericStats
    expect(stats.points.map(point => point.date)).toEqual([dates[1], dates[3], dates[5]])
    expect(stats).toMatchObject({ total: 18, average: 6, zeroDays: 2 })
  })

  it("respects weekly rest days and the configured start of the week across the range boundary", () => {
    const weekly: Habit = { ...habit, schedule: { type: "times_per_week", timesPerWeek: 1 } }
    const entries = [entry(0, { reps: 10 })]
    expect(habitPeriodData(weekly, entries, days.slice(1), 1, days[6]).numericStats).toEqual([])
    const [stats] = habitPeriodData(weekly, entries, days.slice(1), 0, days[6]).numericStats
    expect(stats.points).toEqual([{ date: dates[6], value: 0, logged: false }])
  })

  it("counts only the selected days of a challenge, including backfilled days", () => {
    const challenge = {
      ...habit, createdAt: dates[4], startDate: dates[0],
      challenge: { id: "c", startDate: dates[1], endDate: dates[4] },
    }
    const [stats] = habitPeriodData(challenge, [entry(2, { reps: 7 })], days.slice(2), 1, days[6]).numericStats
    expect(stats.points.map(point => point.date)).toEqual(dates.slice(2, 5))
    expect(stats.average).toBeCloseTo(7 / 3)
  })

  it("calculates each field independently and keeps malformed values out of the graph", () => {
    const fields: DataEntryField[] = [reps, { id: "km", type: "number", label: "Distance" }, { id: "note", type: "text", label: "Notes" }]
    const entries = [
      entry(0, { km: "1.5", note: "Morning" }), entry(1, { reps: 4, km: " " }),
      entry(2, { reps: "2x", km: -0.5 }), entry(3, { reps: Infinity, km: NaN }),
    ]
    const data = habitPeriodData({ ...habit, dataEntry: { enabled: true, fields } }, entries, days.slice(0, 4), 1, days[6])
    expect(data.numericStats).toHaveLength(2)
    expect(data.numericStats[0]).toMatchObject({ average: 1, total: 4, zeroDays: 3 })
    expect(data.numericStats[1]).toMatchObject({ average: 0.25, total: 1, min: -0.5, max: 1.5, zeroDays: 2 })
    expect(data.textEntries).toBe(1)
  })

  it("does not add a zero series to a habit without numeric tracking", () => {
    const data = habitPeriodData({ ...habit, dataEntry: undefined }, [entry(0)], days, 1, days[6])
    expect(data.numericStats).toEqual([])
    expect(data.completed).toHaveLength(1)
  })

  it("keeps weekday counts and the average check-in time separate from missed days", () => {
    const evening = { ...habit, time: "23:50" }
    const entries = [
      { ...entry(0), completedAt: `${dates[0]}T23:55:00` },
      { ...entry(1), completedAt: `${dates[1]}T00:05:00` },
      { ...entry(2, { reps: 1 }, false), completedAt: `${dates[2]}T07:00:00` },
    ]
    const { time, weekdays } = habitPeriodData(evening, entries, days, 1, days[6])
    expect(time).toEqual({ average: 0, difference: 10 })
    expect(weekdays[0]).toEqual({ day: 1, done: 1, scheduled: 1 })
    expect(weekdays[6]).toEqual({ day: 0, done: 0, scheduled: 1 })
  })
})

describe("habitOverview", () => {
  it("averages daily completion counts over the selected scheduled days, including zero days", () => {
    const mwe: Habit = { ...habit, schedule: { type: "specific_days", days: [1, 3, 5] } }
    const other = { ...mwe, id: "other" }
    const data = habitOverview([mwe, other], [entry(0), { ...entry(0), habitId: "other" }, entry(3, undefined, false)], days, 1)
    expect(data.points.map(point => point.value)).toEqual([2, 0, 0])
    const stats = numericFieldStats(reps, data.points)
    expect(stats.average).toBeCloseTo(2 / 3)
    expect(stats.zeroDays).toBe(2)
    expect(data.total).toBe(stats.total)
    expect(data.slots.anytime).toEqual({ done: 2, scheduled: 6 })
    expect(data.slots.morning).toEqual({ done: 0, scheduled: 0 })
  })

  it("does not invent data on rest days or count dates outside the window", () => {
    const mondays: Habit = { ...habit, schedule: { type: "specific_days", days: [1] } }
    const data = habitOverview([mondays], [entry(0)], days.slice(1), 1)
    expect(data.total).toBe(0)
    expect(data.points).toEqual([])
    expect(data.averageRate).toBeNull()
  })

  it("includes real misses but excludes unscheduled habits from rate comparisons", () => {
    const rest: Habit = { ...habit, id: "rest", schedule: { type: "specific_days", days: [0] } }
    const missed = { ...habit, id: "missed", time: "15:30" }
    const data = habitOverview([habit, missed, rest], [entry(0)], days.slice(0, 1), 1)
    expect(data.rows.map(row => row.rate)).toEqual([100, 0, null])
    expect(data.averageRate).toBe(50)
    expect(data.slots.afternoon).toEqual({ done: 0, scheduled: 1 })
  })
})
