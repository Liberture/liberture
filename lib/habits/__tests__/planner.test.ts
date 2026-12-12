import { describe, expect, it } from "vitest"
import { overlaps, planDay } from "../planner"
import type { CalendarEvent, Todo } from "../types"

const day = "2026-12-14"
const hours = { timeZone: "America/Argentina/Buenos_Aires", workEnd: "11:00" }
const todo = (id: string, priority: Todo["priority"] = 3): Todo => ({
  id, title: id, priority, status: "incomplete", createdAt: day, estimatedMinutes: 30,
})
function event(start: string, end: string, todoId?: string): CalendarEvent {
  return { id: start, title: start, startsAt: day + "T" + start + "Z", endsAt: day + "T" + end + "Z", createdAt: day, updatedAt: day, todoId }
}

describe("day planning", () => {
  it("merges busy ranges, keeps touching slots free and skips already booked todos", () => {
    const events = [event("12:30", "13:00", "booked"), event("12:45", "13:30")]
    const result = planDay(day, [todo("low", 1), todo("high", 5), todo("booked")], events, hours, 0)
    expect(result.suggestions.map(s => [s.todoId, s.startsAt])).toEqual([
      ["high", day + "T12:00:00.000Z"], ["low", day + "T13:30:00.000Z"],
    ])
    expect(overlaps(events, Date.parse(day + "T12:00Z"), Date.parse(day + "T12:30Z"))).toBe(false)
    expect(overlaps(events, Date.parse(day + "T12:00Z"), Date.parse(day + "T12:31Z"))).toBe(true)
  })

  it("respects deadlines, elapsed time and estimates", () => {
    const tasks = [todo("later"), { ...todo("due"), dueDate: day }]
    const result = planDay(day, tasks, [], hours, Date.parse(day + "T13:26Z"))
    expect(result.suggestions.map(s => s.todoId)).toEqual(["due"])
    expect(result.suggestions[0].startsAt).toBe(day + "T13:30:00.000Z")
  })

  it("uses local working hours across daylight saving changes", () => {
    const start = (date: string) => planDay(date, [], [], { timeZone: "America/New_York" }, 0).slots[0].startsAt
    expect(start("2026-03-07")).toContain("T14:00")
    expect(start("2026-03-09")).toContain("T13:00")
  })
})
