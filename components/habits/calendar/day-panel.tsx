"use client"

import { useState, type ReactNode } from "react"
import { useTranslations as useIntl } from "next-intl"
import { Tabs, TabsList, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { addDays, format } from "date-fns"
import { Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Link2, MapPin, Tag } from "lucide-react"
import { Button } from "@/components/habits/ui/button"
import type { Habit, HabitCompletion, Todo } from "@/lib/habits/types"
import { cn } from "@/lib/utils"
import { useDateLocale, useTranslations } from "@/components/i18n/locale-provider"
import { formatMessage } from "@/lib/i18n-format"
import { priorityLabel } from "@/components/habits/todos/todo-meta"
import {
  dayAgenda,
  formatClock,
  formatEventRange,
  type BusyTime,
  type CalendarItem,
  type TimeFormat,
} from "@/components/habits/calendar/calendar-utils"

export type DayHabit = { habit: Habit; completion?: HabitCompletion }
export type CalendarTab = "agenda" | "habits" | "backlog"

/** Agenda for the selected day: events, todos due and habits, plus upcoming events. */
export function DayPanel({
  tab,
  onTab,
  busy,
  habitGroup,
  backlogCount,
  backlog,
  day,
  onSelectDay,
  events,
  todos,
  habits,
  upcoming,
  todoById,
  timeFormat,
  onEditEvent,
  onEditTodo,
  onToggleTodo,
  onToggleHabit,
}: {
  tab: CalendarTab
  onTab: (tab: CalendarTab) => void
  busy: BusyTime[]
  habitGroup: string[]
  backlogCount: number
  backlog: ReactNode
  day: Date
  onSelectDay: (day: Date) => void
  events: CalendarItem[]
  todos: Todo[]
  habits: DayHabit[]
  upcoming: CalendarItem[]
  todoById: Map<string, Todo>
  timeFormat: TimeFormat
  onEditEvent: (event: CalendarItem) => void
  onEditTodo: (todo: Todo) => void
  onToggleTodo: (todo: Todo) => void
  onToggleHabit?: (habitId: string, date: string) => void
}) {
  const t = useTranslations().habits.app.calendarView
  const planner = useIntl("planner")
  const listT = useTranslations().habits.app.todoList
  const dateLocale = useDateLocale()
  const [showUpcoming, setShowUpcoming] = useState(false)
  const dayKey = format(day, "yyyy-MM-dd")

  const group = habits.filter(({ habit }) => !habitGroup.length || habitGroup.includes(habit.id))
  const done = group.filter((item) => item.completion?.completed).length
  const agenda = dayAgenda(events, todos, busy)
  const empty = (text: string) => <p className="py-3 text-center text-sm text-muted-foreground">{text}</p>

  const renderEvent = (event: CalendarItem) => {
    const linkedTodo = event.todoId ? todoById.get(event.todoId) : undefined
    return (
      <li key={event.id}>
        <button
          type="button"
          onClick={() => onEditEvent(event)}
          aria-label={event.google?.readOnly ? event.title : formatMessage(t.editEvent, { title: event.title })}
          className={cn("w-full rounded-lg border border-border border-l-4 bg-background p-3 text-left transition-colors hover:bg-muted/40",
            event.google ? "border-l-sleep" : "border-l-work")}
        >
          <p className="break-words text-sm font-semibold text-foreground">{event.title}</p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            {event.google?.allDay ? t.allDay : formatEventRange(event, t, timeFormat, dateLocale)}
          </p>
          {event.google && <p className="mt-1 truncate text-xs text-muted-foreground">{planner("googleSource", { name: event.google.target.name })}</p>}
          {(event.location || linkedTodo || Boolean(event.tags?.length)) && (
            <span className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
              {event.location && (
                <span className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5">
                  <MapPin className="h-3 w-3" /> {event.location}
                </span>
              )}
              {linkedTodo && (
                <span className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5">
                  <Link2 className="h-3 w-3" /> {linkedTodo.title}
                </span>
              )}
              {(event.tags ?? []).map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5">
                  <Tag className="h-3 w-3" /> {tag}
                </span>
              ))}
            </span>
          )}
        </button>
      </li>
    )
  }

  return (
    <aside
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 shadow-sm lg:h-[calc(100dvh-12rem)] lg:min-h-[480px]"
      aria-label={t.agenda}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-foreground">
            {format(day, "EEEE, MMM d", { locale: dateLocale })}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => onSelectDay(addDays(day, -1))}
            aria-label={t.previousDay}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" className="h-8" onClick={() => onSelectDay(new Date())}>
            {t.today}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => onSelectDay(addDays(day, 1))}
            aria-label={t.nextDay}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Tabs
        variant="embedded"
        value={tab}
        onValueChange={(value) => onTab(value as CalendarTab)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsList aria-label={t.calendar} className="shrink-0 gap-0">
          {(["agenda", "habits", "backlog"] as const).map((key) => (
            <TabsTrigger key={key} value={key} className="flex-1 gap-1 px-1.5 text-xs">
              {key === "backlog" ? planner("backlog") : t[key]}
              <span className="rounded bg-muted px-1 tabular-nums text-muted-foreground">
                {key === "agenda" ? agenda.length : key === "backlog" ? backlogCount : habits.length}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent
          value={tab}
          key={`${dayKey}:${tab}:${habitGroup.join()}`}
          className="custom-scrollbar space-y-4 overflow-y-auto border-t pt-3 lg:flex-1"
        >
          {tab === "backlog" && backlog}
          {tab === "agenda" && (
            <>
              {!agenda.length && (
                <div className="text-center">
                  {empty(planner("clearDay"))}
                  {backlogCount > 0 && (
                    <Button variant="outline" size="sm" onClick={() => onTab("backlog")}>
                      {planner("pickTodo")}
                    </Button>
                  )}
                </div>
              )}
              {agenda.length > 0 && (
                <ul className="space-y-2">
                  {agenda.map((item) => {
                    if ("event" in item) return renderEvent(item.event)
                    if ("block" in item)
                      return (
                        <li key={item.block.startsAt} className="rounded-lg border border-l-4 border-l-sleep bg-sleep/5 p-3">
                          <p className="text-sm font-medium">{planner("googleBusy")}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {formatEventRange(item.block, t, timeFormat, dateLocale)}
                          </p>
                        </li>
                      )
                    const { todo } = item
                    const done = todo.status === "completed"
                    return (
                      <li
                        key={`todo-${todo.id}`}
                        className={cn(
                          "flex items-start gap-3 rounded-lg border border-l-4 border-l-finance bg-background p-3",
                          done && "opacity-60"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleTodo(todo)}
                          aria-pressed={done}
                          aria-label={formatMessage(done ? t.markTodoActive : t.markTodoDone, { title: todo.title })}
                          className={cn(
                            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                            done
                              ? "border-nutrition bg-nutrition text-success-foreground"
                              : "border-border hover:border-primary"
                          )}
                        >
                          {done && <Check className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditTodo(todo)}
                          aria-label={formatMessage(t.editTodo, { title: todo.title })}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span
                            className={cn("block break-words text-sm font-medium text-foreground", done && "line-through")}
                          >
                            {todo.title}
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {todo.dueTime && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatClock(todo.dueTime, timeFormat)}
                              </span>
                            )}
                            <span>{priorityLabel(todo.priority, listT)}</span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}

          {(tab === "habits" || (tab === "agenda" && habits.length > 0)) && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">
                  {t.habits} · {done}/{group.length}
                </h3>
                {(tab === "agenda" || group.length < habits.length) && (
                  <Button variant="ghost" size="sm" onClick={() => onTab("habits")}>
                    {planner("allHabits")}
                    <ChevronRight aria-hidden />
                  </Button>
                )}
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-nutrition" style={{ width: `${(100 * done) / (group.length || 1)}%` }} />
              </div>
              {tab === "habits" &&
                (group.length ? (
                  <ul className="divide-y divide-border">
                    {group.map(({ habit, completion }) => {
                      const done = Boolean(completion?.completed)
                      return (
                        <li key={habit.id} className="flex items-center justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <p
                              className={cn(
                                "break-words text-sm font-medium text-foreground",
                                done && "text-muted-foreground line-through"
                              )}
                            >
                              {habit.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {habit.time ? formatClock(habit.time, timeFormat) : t.anyTime}
                            </p>
                          </div>
                          {onToggleHabit ? (
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={done}
                              onClick={() => onToggleHabit(habit.id, dayKey)}
                              aria-label={formatMessage(done ? t.markHabitUndone : t.markHabitDone, { name: habit.name })}
                              className={cn(
                                "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition-colors",
                                done
                                  ? "border-success bg-success text-success-foreground"
                                  : "border-border hover:border-primary"
                              )}
                            >
                              {done && <Check className="h-3.5 w-3.5" />}
                            </button>
                          ) : (
                            <span
                              aria-hidden
                              className={cn(
                                "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                                done ? "border-success bg-success text-success-foreground" : "border-border"
                              )}
                            >
                              {done && <Check className="h-3 w-3" />}
                            </span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  empty(t.noHabits)
                ))}
            </section>
          )}

          {tab === "agenda" && upcoming.length > 0 && (
            <section className="border-t border-border pt-3">
              <button
                type="button"
                aria-expanded={showUpcoming}
                onClick={() => setShowUpcoming((v) => !v)}
                className="flex w-full items-center justify-between text-sm font-semibold text-foreground"
              >
                {formatMessage(t.showUpcoming, { count: upcoming.length })}
                <ChevronDown
                  className={cn("h-4 w-4 text-muted-foreground transition-transform", showUpcoming && "rotate-180")}
                />
              </button>
              {showUpcoming && <ul className="mt-2 space-y-2">{upcoming.slice(0, 8).map(renderEvent)}</ul>}
            </section>
          )}
        </TabsContent>
      </Tabs>
    </aside>
  )
}
