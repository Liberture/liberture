import { endOfDay, format, isAfter, isToday, isTomorrow, isValid, parseISO, startOfDay } from "date-fns"
import type { Locale as DateLocale } from "date-fns"
import { isHabitActiveOnDate, isHabitScheduledOnDate } from "@/lib/habits/habit-utils"
import type { CalendarEvent, Habit, Todo } from "@/lib/habits/types"
import type { GoogleEvent, GoogleTarget } from "@/lib/habits/google-calendar"
import type { useTranslations } from "@/components/i18n/locale-provider"
import { formatMessage } from "@/lib/i18n-format"

export type CalendarViewCopy = ReturnType<typeof useTranslations>["habits"]["app"]["calendarView"]
export type TimeFormat = "24h" | "12h"
export type WeekStart = 0 | 1
export type BusyTime = Pick<CalendarEvent, "startsAt" | "endsAt">
// Google items exist only in the calendar view. They never enter the tracker save path.
export type CalendarItem = CalendarEvent & { google?: GoogleEvent & { target: GoogleTarget } }

export function calendarItems(local: CalendarEvent[], remote: GoogleEvent[], target: GoogleTarget | undefined, untitled: string): CalendarItem[] {
  const items: CalendarItem[] = local.map(item => ({ ...item, google: undefined }))
  if (target) for (const event of remote) {
    items.push({
      id: `google:${target.connectionId}:${event.id}`, title: event.title || untitled,
      location: event.location, startsAt: event.startsAt, endsAt: event.endsAt,
      createdAt: event.startsAt, updatedAt: event.startsAt, google: { ...event, target },
    })
  }
  return items.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
}

export function googleDraft(event: BusyTime & { title: string; location?: string }, allDay: boolean) {
  const stamp = (value: string) => allDay ? dateKey(new Date(value)) : new Date(value).toISOString()
  return { title: event.title, location: event.location ?? "", start: stamp(event.startsAt), end: stamp(event.endsAt) }
}

export const timePattern = (timeFormat: TimeFormat) => (timeFormat === "12h" ? "h:mm a" : "HH:mm")

export function formatTime(date: Date, timeFormat: TimeFormat) {
  return format(date, timePattern(timeFormat))
}

/** "HH:MM" (how todos/habits store times) in the user's clock. */
export function formatClock(value: string | undefined, timeFormat: TimeFormat) {
  if (!value) return ""
  const match = value.match(/^(\d{1,2}):(\d{2})/)
  if (!match) return value
  const date = new Date()
  date.setHours(Number(match[1]), Number(match[2]), 0, 0)
  return formatTime(date, timeFormat)
}

export function nextHourDate(day?: Date) {
  const now = new Date()
  const date = day ? new Date(day) : new Date(now)
  date.setHours(now.getHours() + 1, 0, 0, 0)
  return date
}

export function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000)
}

export function toDateInputValue(date: Date) {
  return format(date, "yyyy-MM-dd")
}

export function toTimeInputValue(date: Date) {
  return format(date, "HH:mm")
}

export function parseLocalDateTime(date: string, time: string) {
  const parsed = new Date(date + "T" + time)
  // A nonexistent wall time during the spring DST change silently rolls forward.
  return isValid(parsed) && toDateInputValue(parsed) === date && toTimeInputValue(parsed) === time ? parsed : null
}

export function parseDay(value?: string) {
  if (!value) return null
  const parsed = parseISO(value + "T00:00:00")
  return isValid(parsed) ? parsed : null
}

export function dateKey(date: Date) {
  return format(date, "yyyy-MM-dd")
}

/** A month-cell / all-day selection starts and ends on midnight. */
export function isUntimed(start: Date, end: Date) {
  const midnight = (d: Date) => d.getHours() === 0 && d.getMinutes() === 0
  return midnight(start) && midnight(end)
}

export function formatEventDate(value: string, t: CalendarViewCopy, timeFormat: TimeFormat, dateLocale?: DateLocale) {
  const date = parseISO(value)
  if (!isValid(date)) return t.invalidDate
  const time = formatTime(date, timeFormat)
  if (isToday(date)) return formatMessage(t.todayAt, { time })
  if (isTomorrow(date)) return formatMessage(t.tomorrowAt, { time })
  return format(date, "EEE, MMM d ", { locale: dateLocale }) + time
}

export function formatEventRange(event: BusyTime, t: CalendarViewCopy, timeFormat: TimeFormat, dateLocale?: DateLocale) {
  const start = parseISO(event.startsAt)
  const end = parseISO(event.endsAt)
  if (!isValid(start) || !isValid(end)) return t.invalidTime
  const sameDay = dateKey(start) === dateKey(end)
  return sameDay
    ? formatEventDate(event.startsAt, t, timeFormat, dateLocale) + " – " + formatTime(end, timeFormat)
    : formatEventDate(event.startsAt, t, timeFormat, dateLocale) +
        " – " +
        format(end, "EEE, MMM d ", { locale: dateLocale }) +
        formatTime(end, timeFormat)
}

export function eventIntersectsDay(event: BusyTime, day: Date) {
  const start = parseISO(event.startsAt)
  const end = parseISO(event.endsAt)
  if (!isValid(start) || !isValid(end)) return false
  return !isAfter(start, endOfDay(day)) && end > startOfDay(day)
}

/** Mix deadlines and appointments in local time, with date-only todos first. */
export function dayAgenda(events: CalendarItem[], todos: Todo[], busy: BusyTime[]) {
  return [
    ...events.map(event => ({ at: Date.parse(event.startsAt), event })),
    ...busy.map(block => ({ at: Date.parse(block.startsAt), block })),
    ...todos.map(todo => ({
      at: todo.dueTime ? Date.parse(`${todo.dueDate}T${todo.dueTime}`) : -Infinity,
      todo,
    })),
  ].sort((a, b) => a.at - b.at)
}

/** Flexible habits have no start time. Combine reminders that would overlap
 * the same 30-minute marker, without changing the underlying habit times. */
export function habitGroups(habits: Habit[], month: boolean) {
  const flexible: Habit[] = []
  const timed: { minute: number; habit: Habit }[] = []
  for (const habit of habits) {
    const clock = /^(\d{1,2}):([0-5]\d)$/.exec(habit.time)
    if (month || !clock || Number(clock[1]) > 23) flexible.push(habit)
    else timed.push({ minute: Number(clock[1]) * 60 + Number(clock[2]), habit })
  }
  const groups: { minute: number | null; items: Habit[] }[] = []
  if (flexible.length) groups.push({ minute: null, items: flexible })
  for (const { minute, habit } of timed.sort((a, b) => a.minute - b.minute)) {
    const last = groups.at(-1)
    if (last && last.minute !== null && minute - last.minute < 30) last.items.push(habit)
    else groups.push({ minute, items: [habit] })
  }
  return groups
}

/** Open Google's event editor only on request. Keep notes, tags and linked todos private. */
export function googleEventUrl(title: string, start: Date, end: Date, location: string) {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "")
  const params = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${stamp(start)}/${stamp(end)}` })
  if (location) params.set("location", location)
  return `https://calendar.google.com/calendar/render?${params}`
}

export function habitRunsOnDate(habit: Habit, day: Date, completed: boolean, accountStart?: number) {
  if (accountStart !== undefined && day.getTime() < accountStart) return false
  return completed ? isHabitActiveOnDate(habit, day) : isHabitScheduledOnDate(habit, day)
}
