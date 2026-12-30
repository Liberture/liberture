"use client"

import { useCallback, useMemo, type ComponentType } from "react"
import {
  Calendar,
  dateFnsLocalizer,
  type CalendarProps,
  type Formats,
  type SlotInfo,
  type ToolbarProps,
  type View,
} from "react-big-calendar"
import withDragAndDrop, { type EventInteractionArgs } from "react-big-calendar/lib/addons/dragAndDrop"
import { addDays, addMinutes, format, getDay, isSameDay, parse, startOfDay, startOfMonth, startOfWeek } from "date-fns"
import { enUS, es } from "date-fns/locale"

import { useLocale, useTranslations } from "@/components/i18n/locale-provider"
import { habitGroups, habitRunsOnDate, isUntimed, type BusyTime, type CalendarItem } from "./calendar/calendar-utils"
import { CalendarCheck, ChevronLeft, ChevronRight, ListChecks } from "lucide-react"
import { Button } from "./ui/button"
import { cn } from "@/lib/utils"
import { useTranslations as useIntl } from "next-intl"
import { formatMessage } from "@/lib/i18n-format"

import type { Habit, HabitCompletion, Todo } from "@/lib/habits/types"
import { PILLAR_HEX, pillarForHabit } from "@/lib/habits/pillars"

import "react-big-calendar/lib/css/react-big-calendar.css"
import "react-big-calendar/lib/addons/dragAndDrop/styles.css"

/**
 * Month / week / day / agenda calendar built on react-big-calendar, which
 * handles the hard parts — overlap layout, all-day rows, drag-select, view
 * switching — that the previous hand-rolled agenda list did not.
 *
 * Only editable events can be dragged or resized. Google busy intervals,
 * todo deadlines and habit reminders are read-only markers on the board.
 */

const locales = { "en-US": enUS, es }

export type BoardEntry = {
  id: string
  title: string
  start: Date
  end: Date
  allDay?: boolean
  kind: "event" | "todo" | "habit" | "busy"
  habitIds?: string[]
  color: string
  done?: boolean
  source?: CalendarItem
}

export type BoardSlotAction = { action: SlotInfo["action"]; view: View }

const DnDCalendar = withDragAndDrop<BoardEntry>(Calendar as unknown as ComponentType<CalendarProps<BoardEntry, object>>)

interface CalendarBoardProps {
  view: View
  onView: (view: View) => void
  busy: BusyTime[]
  workStart: string
  workEnd: string
  events: CalendarItem[]
  todos: Todo[]
  habits: Habit[]
  accountStart?: number
  completions: HabitCompletion[]
  showTodos: boolean
  showHabits: boolean
  /** Visible date; the board follows it and reports navigation through onNavigate. */
  date: Date
  dragging: Todo | null
  onTodoDrop: (start: Date) => void
  onNavigate: (date: Date) => void
  weekStartsOn?: 0 | 1
  timeFormat?: "24h" | "12h"
  onSelectEvent: (entry: BoardEntry) => void
  onSelectSlot: (start: Date, end: Date, info: BoardSlotAction) => void
  /** Enables drag/resize of real events. */
  onMoveEvent?: (event: CalendarItem, start: Date, end: Date) => void
}

/** Apply a clock value to a local day. */
function atTime(day: Date, time: string | undefined): Date {
  const base = startOfDay(day)
  const match = typeof time === "string" ? time.match(/^(\d{1,2}):(\d{2})/) : null
  if (!match) {
    base.setHours(9, 0, 0, 0)
    return base
  }
  base.setHours(Number(match[1]), Number(match[2]), 0, 0)
  return base
}

function buildFormats(timeFormat: "24h" | "12h"): Formats {
  const p = timeFormat === "12h" ? "h:mm a" : "HH:mm"
  type Range = { start: Date; end: Date }
  type Loc = { format: (value: Date, pattern: string, culture?: string) => string }
  const range = ({ start, end }: Range, culture?: string, loc?: Loc) =>
    `${loc!.format(start, p, culture)} – ${loc!.format(end, p, culture)}`
  return {
    timeGutterFormat: p,
    agendaHeaderFormat: ({ start }: Range, culture?: string, loc?: Loc) => loc!.format(start, "PPP", culture),
    agendaTimeFormat: p,
    eventTimeRangeFormat: range,
    selectRangeFormat: range,
    agendaTimeRangeFormat: range,
    eventTimeRangeStartFormat: ({ start }: Range, culture?: string, loc?: Loc) => `${loc!.format(start, p, culture)} – `,
    eventTimeRangeEndFormat: ({ end }: Range, culture?: string, loc?: Loc) => ` – ${loc!.format(end, p, culture)}`,
  } as Formats
}

const views = ["month", "week", "day", "agenda"] as const

function CalendarToolbar({ label, onNavigate, onView, view }: ToolbarProps<BoardEntry>) {
  const t = useTranslations().habits.app.calendarBoard
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-2">
      <Button size="sm" variant="outline" onClick={() => onNavigate("TODAY")}>
        {t.today}
      </Button>
      <div className="flex">
        <Button size="icon-sm" variant="ghost" aria-label={t.previous} onClick={() => onNavigate("PREV")}>
          <ChevronLeft />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={t.next} onClick={() => onNavigate("NEXT")}>
          <ChevronRight />
        </Button>
      </div>
      <h2 className="min-w-0 flex-1 text-sm font-semibold sm:text-base" aria-live="polite">
        {label}
      </h2>
      <div className="flex w-full rounded-lg bg-muted/60 p-1 md:w-auto">
        {views.map((v) => (
          <Button
            key={v}
            size="sm"
            variant={v === view ? "secondary" : "ghost"}
            aria-pressed={v === view}
            className={cn("h-7 flex-1 px-2.5 text-xs", v === view ? "bg-card shadow-sm" : "text-muted-foreground")}
            onClick={() => onView(v)}
          >
            {t[v]}
          </Button>
        ))}
      </div>
    </div>
  )
}

function EntryLabel({ event }: { event: BoardEntry }) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      {event.kind === "habit" && <ListChecks className="size-3.5 shrink-0" aria-hidden />}
      {(event.kind === "busy" || event.source?.google) && <CalendarCheck className="size-3.5 shrink-0" aria-hidden />}
      <span className="truncate">{event.title}</span>
    </span>
  )
}

const components = { toolbar: CalendarToolbar, event: EntryLabel }

export function CalendarBoard({
  view,
  onView,
  busy,
  workStart,
  workEnd,
  events,
  todos,
  habits,
  accountStart,
  completions,
  showTodos,
  showHabits,
  date,
  onNavigate,
  weekStartsOn = 1,
  timeFormat = "24h",
  onSelectEvent,
  onSelectSlot,
  dragging,
  onTodoDrop,
  onMoveEvent,
}: CalendarBoardProps) {
  const t = useTranslations().habits.app.calendarBoard
  const locale = useLocale()
  const planner = useIntl("planner")
  const busyLabel = planner("googleBusy")
  const scrollTo = useMemo(() => {
    const start = atTime(new Date(), workStart)
    start.setHours(Math.max(0, start.getHours() - 1), 0, 0, 0)
    return start
  }, [workStart])

  const localizer = useMemo(
    () =>
      dateFnsLocalizer({
        format,
        parse,
        startOfWeek: () => startOfWeek(new Date(), { weekStartsOn }),
        getDay,
        locales,
      }),
    [weekStartsOn]
  )
  const formats = useMemo(() => buildFormats(timeFormat), [timeFormat])

  const completedKeys = useMemo(() => {
    const set = new Set<string>()
    for (const c of completions) if (c.completed) set.add(`${c.date}:${c.habitId}`)
    return set
  }, [completions])

  const entries = useMemo<BoardEntry[]>(() => {
    const list: BoardEntry[] = []

    for (const block of busy) {
      const start = new Date(block.startsAt)
      const end = new Date(block.endsAt)
      list.push({
        id: `busy-${block.startsAt}`,
        title: busyLabel,
        start,
        end,
        allDay: isUntimed(start, end),
        kind: "busy",
        color: PILLAR_HEX.sleep,
      })
    }

    for (const event of events) {
      const start = new Date(event.startsAt)
      const end = new Date(event.endsAt)
      if (Number.isNaN(start.getTime())) continue
      list.push({
        id: event.id,
        title: event.title,
        start,
        end: Number.isNaN(end.getTime()) ? addMinutes(start, 60) : end,
        allDay: event.google?.allDay ?? isUntimed(start, end),
        kind: "event",
        color: event.google ? PILLAR_HEX.sleep : PILLAR_HEX.work,
        source: event,
      })
    }

    if (showTodos) {
      for (const todo of todos) {
        if (!todo.dueDate) continue
        const day = new Date(`${todo.dueDate}T00:00:00`)
        if (Number.isNaN(day.getTime())) continue
        const start = todo.dueTime ? atTime(day, todo.dueTime) : startOfDay(day)
        list.push({
          id: `todo-${todo.id}`,
          title: todo.title,
          start,
          end: todo.dueTime ? addMinutes(start, 30) : startOfDay(day),
          allDay: !todo.dueTime,
          kind: "todo",
          color: PILLAR_HEX.finance,
          done: todo.status === "completed",
        })
      }
    }

    // Habits are generated per visible day rather than stored, so the window is
    // bounded to what the current view can actually show.
    if (showHabits) {
      const span = view === "month" ? 42 : view === "week" ? 7 : 1
      const anchor = startOfDay(
        view === "month"
          ? startOfWeek(startOfMonth(date), { weekStartsOn })
          : view === "week"
            ? startOfWeek(date, { weekStartsOn })
            : date
      )

      for (let i = 0; i < span; i++) {
        const day = new Date(anchor)
        day.setDate(anchor.getDate() + i)
        const dayStr = format(day, "yyyy-MM-dd")
        const due = habits.filter(
          (h) => !h.archived && habitRunsOnDate(h, day, completedKeys.has(`${dayStr}:${h.id}`), accountStart)
        )
        if (due.length === 0) continue

        for (const { minute, items } of habitGroups(due, view === "month")) {
          const done = items.filter((h) => completedKeys.has(`${dayStr}:${h.id}`)).length
          const single = items.length === 1 && minute !== null
          const start = new Date(day)
          if (minute !== null) start.setHours(0, minute, 0, 0)
          list.push({
            id: `habits-${dayStr}-${minute}`,
            title: single ? items[0].name : formatMessage(t.habitsRollup, { done, total: items.length }),
            habitIds: items.map((h) => h.id),
            start,
            end: minute === null ? start : addMinutes(start, Math.min(30, 1440 - minute)),
            allDay: minute === null,
            kind: "habit",
            color: single ? PILLAR_HEX[pillarForHabit(items[0])] : PILLAR_HEX.nutrition,
            done: done === items.length,
          })
        }
      }
    }

    return list
  }, [
    accountStart,
    busy,
    busyLabel,
    events,
    todos,
    habits,
    showTodos,
    showHabits,
    view,
    date,
    weekStartsOn,
    completedKeys,
    t,
  ])

  const messages = useMemo(
    () => ({
      today: t.today,
      previous: t.previous,
      next: t.next,
      month: t.month,
      week: t.week,
      day: t.day,
      agenda: t.agenda,
      date: t.date,
      time: t.time,
      event: t.event,
      allDay: t.allDay,
      noEventsInRange: t.noEventsInRange,
      showMore: (count: number) => formatMessage(t.showMore, { count }),
    }),
    [t]
  )

  const eventPropGetter = useCallback((entry: BoardEntry) => {
    return {
      className: `lb-entry-${entry.kind}`,
      style: {
        backgroundColor: `color-mix(in srgb, ${entry.color} ${entry.done ? 6 : 18}%, var(--card))`,
        border: "none",
        borderLeft: `3px solid ${entry.color}`,
        color: "var(--foreground)",
        opacity: entry.done ? 0.65 : 1,
        textDecoration: entry.done ? "line-through" : undefined,
        borderRadius: 6,
        fontSize: 12,
        padding: "2px 5px",
      },
    }
  }, [])

  const dayPropGetter = useCallback((day: Date) => (isSameDay(day, date) ? { className: "lb-selected-day" } : {}), [date])

  const isMovable = useCallback((entry: BoardEntry) => Boolean(onMoveEvent) && entry.kind === "event" &&
    !entry.source?.google?.readOnly && !entry.source?.google?.allDay, [onMoveEvent])
  const handleMove = useCallback(
    ({ event, start, end }: EventInteractionArgs<BoardEntry>) => {
      if (!onMoveEvent || !event.source) return
      onMoveEvent(event.source, new Date(start), new Date(end))
    },
    [onMoveEvent]
  )

  return (
    // data-no-swipe: drag-to-select and drag-to-move must not flip the tracker view.
    // Height follows the viewport so phones aren't stuck with a 680px block.
    <div
      data-no-swipe
      className="lb-calendar h-[60dvh] min-h-[400px] min-w-0 rounded-xl border border-border bg-card p-2 sm:p-3 md:h-[calc(100dvh-12rem)] md:min-h-[480px]"
    >
      <DnDCalendar
        localizer={localizer}
        culture={locale === "es" ? "es" : "en-US"}
        messages={messages}
        formats={formats}
        components={components}
        scrollToTime={scrollTo}
        dayLayoutAlgorithm="no-overlap"
        allDayMaxRows={2}
        showMultiDayTimes
        slotPropGetter={(date) => {
          const clock = format(date, "HH:mm")
          return clock < workStart || clock >= workEnd ? { className: "lb-outside-hours" } : {}
        }}
        events={entries}
        view={view}
        length={0}
        dragFromOutsideItem={
          dragging
            ? () => ({
                id: dragging.id,
                title: dragging.title,
                kind: "todo",
                color: "var(--primary)",
                start: date,
                end: addMinutes(date, dragging.estimatedMinutes || 25),
              })
            : undefined
        }
        onDragOver={(event) => event.preventDefault()}
        onDropFromOutside={dragging ? ({ start }) => onTodoDrop(new Date(start)) : undefined}
        onView={onView}
        date={date}
        onNavigate={(next, current, action) => {
          if (current === "agenda" && (action === "NEXT" || action === "PREV")) {
            onNavigate(addDays(date, action === "NEXT" ? 1 : -1))
          } else onNavigate(next)
        }}
        views={[...views]}
        popup
        selectable
        step={30}
        timeslots={2}
        startAccessor="start"
        endAccessor="end"
        allDayAccessor="allDay"
        eventPropGetter={eventPropGetter}
        dayPropGetter={dayPropGetter}
        onSelectEvent={onSelectEvent}
        onKeyPressEvent={(entry, e) => {
          if ("key" in e && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault()
            onSelectEvent(entry)
          }
        }}
        onSelectSlot={(slot: SlotInfo) =>
          onSelectSlot(new Date(slot.start), new Date(slot.end), { action: slot.action, view })
        }
        draggableAccessor={isMovable}
        resizableAccessor={isMovable}
        resizable={Boolean(onMoveEvent)}
        onEventDrop={handleMove}
        onEventResize={handleMove}
        style={{ height: "100%" }}
      />
    </div>
  )
}
