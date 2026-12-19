import { describe, expect, it } from "vitest"
import { dayAgenda, eventIntersectsDay, habitGroups } from "@/components/habits/calendar/calendar-utils"
import type { Habit } from "../types"

function reminder(time: string, id = time): Habit {
  return { id, name: id, time, color: "#333", schedule: { type: "daily" }, createdAt: "2026-01-01" }
}

describe("calendar habit markers", () => {
  it.each(["", "09:00"])("keeps all 27 habits with time '%s' in one selectable group", (time) => {
    const habits = Array.from({ length: 27 }, (_, n) => reminder(time, String(n)))
    expect(habitGroups(habits, false)).toEqual([{ minute: time ? 540 : null, items: habits }])
  })

  it("separates flexible habits and groups close reminders while keeping their actual times", () => {
    const times = ["09:30", "9:00", "", "09:29", "00:00", "25:00", "09:65"]
    const habits = times.map((time) => reminder(time))
    expect(habitGroups(habits, false).map(({ minute, items }) => [minute, items.map((h) => h.time)])).toEqual([
      [null, ["", "25:00", "09:65"]],
      [0, ["00:00"]],
      [540, ["9:00", "09:29"]],
      [570, ["09:30"]],
    ])
    expect(habitGroups(habits, true)).toEqual([{ minute: null, items: habits }])
  })
})

it("interleaves appointments with deadlines, keeping date-only todos first", () => {
  const day = "2026-12-19"
  const event = { id: "1", title: "Lunch", startsAt: day + "T12:00", endsAt: day + "T13:00", createdAt: day, updatedAt: day }
  const todo = { id: "2", title: "Call", dueDate: day, priority: 3, status: "incomplete", createdAt: day } as const
  expect(dayAgenda([event], [{ ...todo, id: "3", dueTime: "10:00" }, todo])).toMatchObject([
    { todo: { id: "2" } },
    { todo: { id: "3" } },
    { event },
  ])
})

it("does not repeat a busy interval ending at midnight on the next day", () => {
  const block = { startsAt: "2026-12-19T23:00", endsAt: "2026-12-20T00:00" }
  expect(eventIntersectsDay(block, new Date(2026, 11, 19))).toBe(true)
  expect(eventIntersectsDay(block, new Date(2026, 11, 20))).toBe(false)
})
