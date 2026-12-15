import { zonedToUtc } from "./api/time-zone"
import type { CalendarEvent, Todo, UserPreferences } from "./types"

export type Hours = Pick<UserPreferences, "workStart" | "workEnd" | "timeZone">

export function overlaps(events: CalendarEvent[], start: number, end: number, except?: string) {
  return events.some(e => e.id !== except && Date.parse(e.startsAt) < end && Date.parse(e.endsAt) > start)
}

export function planDay(day: string, todos: Todo[], events: Pick<CalendarEvent,'startsAt'|'endsAt'|'todoId'>[], hours: Hours, now = Date.now()) {
  const { workStart = "09:00", workEnd = "18:00", timeZone } = hours
  const instant = (clock: string) => Date.parse(zonedToUtc(day + "T" + clock, timeZone))
  let cursor = Math.max(instant(workStart), Math.ceil(now / 300000) * 300000)
  const close = instant(workEnd)
  const gaps: { start: number; end: number }[] = []
  const scheduled = new Set<string>()
  for (const event of [...events].sort((a,b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const start = Date.parse(event.startsAt)
    const end = Date.parse(event.endsAt)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
    if (event.todoId && end > now) scheduled.add(event.todoId)
    if (cursor < Math.min(start, close)) gaps.push({ start: cursor, end: Math.min(start, close) })
    cursor = Math.max(cursor, end)
  }
  if (cursor < close) gaps.push({ start: cursor, end: close })
  const unscheduled = todos.filter(t => t.status !== "completed" && !scheduled.has(t.id))
    .sort((a,b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
      b.priority - a.priority || (a.dueTime ?? "24").localeCompare(b.dueTime ?? "24"))
  const available = gaps.map(g => ({ ...g }))
  const suggestions = []
  for (const todo of unscheduled) {
    const minutes = todo.estimatedMinutes || 25
    const gap = available.find(g => g.end - g.start >= minutes * 60000)
    if (!gap) continue
    suggestions.push({ todoId: todo.id, title: todo.title, startsAt: new Date(gap.start).toISOString(), durationMinutes: minutes })
    gap.start += minutes * 60000
  }
  const slots = gaps.map(g => ({ startsAt: new Date(g.start).toISOString(), endsAt: new Date(g.end).toISOString() }))
  return { slots, suggestions, unscheduled }
}
