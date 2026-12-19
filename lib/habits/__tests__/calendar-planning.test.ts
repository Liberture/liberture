import { describe, expect, it } from "vitest"
import { dayAgenda, eventIntersectsDay, googleEventUrl, habitGroups } from "@/components/habits/calendar/calendar-utils"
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

it("interleaves appointments and busy times with deadlines, keeping date-only todos first", () => {
  const day = "2026-12-19"
  const event = { id: "1", title: "Lunch", startsAt: day + "T12:00", endsAt: day + "T13:00", createdAt: day, updatedAt: day }
  const todo = { id: "2", title: "Call", dueDate: day, priority: 3, status: "incomplete", createdAt: day } as const
  const block = { startsAt: day + "T11:00", endsAt: day + "T11:30" }
  expect(dayAgenda([event], [{ ...todo, id: "3", dueTime: "10:00" }, todo], [block])).toMatchObject([
    { todo: { id: "2" } },
    { todo: { id: "3" } },
    { block },
    { event },
  ])
})

it("does not repeat a busy interval ending at midnight on the next day", () => {
  const block = { startsAt: "2026-12-19T23:00", endsAt: "2026-12-20T00:00" }
  expect(eventIntersectsDay(block, new Date(2026, 11, 19))).toBe(true)
  expect(eventIntersectsDay(block, new Date(2026, 11, 20))).toBe(false)
})

it("creates a Google draft with only the requested fields and unambiguous UTC times", () => {
  const start = new Date("2026-12-19T20:30:00-03:00")
  const end = new Date("2026-12-19T21:30:00-03:00")
  const url = new URL(googleEventUrl("Cena & café", start, end, "Córdoba #2"))
  expect(url.origin).toBe("https://calendar.google.com")
  expect(Object.fromEntries(url.searchParams)).toEqual({
    action: "TEMPLATE",
    text: "Cena & café",
    dates: "20261219T233000Z/20261220T003000Z",
    location: "Córdoba #2",
  })
  expect(new URL(googleEventUrl("Cena", start, end, "")).searchParams.has("location")).toBe(false)
})
