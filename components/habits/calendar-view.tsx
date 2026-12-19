"use client"

import { useLocale, useTranslations as useIntl } from "next-intl"
import { overlaps, planDay, type Hours } from "@/lib/habits/planner"
import { ScheduleTodoDialog } from "./todos/schedule-todo-dialog"
import { useFocusTimer } from "./todos/pomodoro-card"
import { memo, useEffect, useMemo, useRef, useState } from "react"
import { useHabitsSession } from "./session-provider"
import type { View } from "react-big-calendar"
import dynamic from "next/dynamic"
import { Check, Plus, WandSparkles } from "lucide-react"
import { isSameDay, isValid, parseISO, startOfDay } from "date-fns"
import type { AddProject, CalendarEvent, Habit, HabitCompletion, Project, Todo } from "@/lib/habits/types"
import { EditTodoDialog } from "@/components/habits/edit-todo-dialog"
import type { BoardEntry, BoardSlotAction } from "@/components/habits/calendar-board"
import { Button } from "@/components/habits/ui/button"
import { notify } from "@/components/habits/ui/toast"
import { DayPanel, type CalendarTab } from "@/components/habits/calendar/day-panel"
import { TodoBacklog } from "./calendar/todo-backlog"
import { EventDialog, type EventDraft } from "@/components/habits/calendar/event-dialog"
import { QuickCreateDialog, type QuickCreateKind } from "@/components/habits/calendar/quick-create-dialog"
import {
  addMinutes,
  dateKey,
  eventIntersectsDay,
  habitRunsOnDate,
  isUntimed,
  nextHourDate,
  parseDay,
  toTimeInputValue,
  type BusyTime,
  type TimeFormat,
  type WeekStart,
} from "@/components/habits/calendar/calendar-utils"
import { useTranslations } from "@/components/i18n/locale-provider"
import { formatMessage } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"

function CalendarLoading() {
  const t = useTranslations().habits.app.calendarView
  return (
    <div className="flex h-[min(72dvh,720px)] min-h-[420px] items-center justify-center rounded-xl border border-border bg-card/60">
      <span className="text-sm text-muted-foreground">{t.loadingCalendar}</span>
    </div>
  )
}

// react-big-calendar plus its CSS is the single largest chunk in the app, and
// it only matters once the calendar is opened. Loading it on demand keeps it
// off the initial parse, which is what made the first switch here cost ~3.5s.
const CalendarBoard = dynamic(() => import("@/components/habits/calendar-board").then((m) => m.CalendarBoard), {
  ssr: false,
  loading: () => <CalendarLoading />,
})

interface CalendarViewProps {
  hours: Hours
  saveHours: (hours: Hours) => void
  schedule: (id: string, start: string, minutes: number) => void
  events: CalendarEvent[]
  todos: Todo[]
  habits: Habit[]
  accountCreatedAt: string | null
  completions: HabitCompletion[]
  onAddEvent: (event: EventDraft) => void
  onRemoveEvent: (id: string) => void
  /**
   * Edits an event in place (keeps its id). Without it, edits and drag-moves
   * fall back to remove + add, which gives the event a new id.
   */
  onUpdateEvent?: (id: string, updates: Partial<EventDraft>) => void
  projects: Project[]
  onAddProject: AddProject
  onCreateTodo: (updates: Partial<Todo>) => void
  onUpdateTodo: (id: string, updates: Partial<Todo>) => void
  onDeleteTodo: (id: string) => void
  /** Makes habits in the day panel tickable. `date` is "yyyy-MM-dd". */
  onToggleHabit?: (habitId: string, date: string) => void
  weekStartsOn?: WeekStart
  timeFormat?: TimeFormat
}

/**
 * Blank todo pre-filled with the day (and time, when the click landed on a
 * timed slot) the user picked. It is never stored until the dialog saves —
 * EditTodoDialog just needs a full Todo to render.
 */
function draftTodo(day: Date, time?: string, title = ""): Todo {
  return {
    id: crypto.randomUUID(),
    title,
    dueDate: dateKey(day),
    dueTime: time,
    priority: 3,
    status: "incomplete",
    createdAt: new Date().toISOString(),
  }
}

type EventDialogState = { event?: CalendarEvent; start: Date; end: Date; title?: string }

/**
 * Memoised: the view track keeps every visited screen mounted, so this
 * re-renders whenever it becomes active again. With stable props that is pure
 * waste — this component is one of the expensive ones to rebuild.
 */
export const CalendarView = memo(function CalendarView({
  hours,
  saveHours,
  schedule,
  events,
  todos,
  habits,
  accountCreatedAt,
  completions,
  onAddEvent,
  onRemoveEvent,
  onUpdateEvent,
  projects,
  onAddProject,
  onCreateTodo,
  onUpdateTodo,
  onDeleteTodo,
  onToggleHabit,
  weekStartsOn = 1,
  timeFormat = "24h",
}: CalendarViewProps) {
  const t = useTranslations().habits.app.calendarView
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()))
  const [view, setView] = useState<View>(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches ? "day" : "week"
  )
  const [tab, setTab] = useState<CalendarTab>("agenda")
  const [habitGroup, setHabitGroup] = useState<string[]>([])
  const panel = useRef<HTMLDivElement>(null)
  const [showTodos, setShowTodos] = useState(true)
  const [showHabits, setShowHabits] = useState(true)
  const [quickCreate, setQuickCreate] = useState<{ start: Date; end: Date } | null>(null)
  const [eventDialog, setEventDialog] = useState<EventDialogState | null>(null)
  const [todoDialog, setTodoDialog] = useState<{ todo: Todo; isNew: boolean } | null>(null)

  const todoById = useMemo(() => new Map(todos.map((todo) => [todo.id, todo])), [todos])
  const completionByDayAndHabit = useMemo(
    () => new Map(completions.map((completion) => [completion.date + ":" + completion.habitId, completion])),
    [completions]
  )
  const locale = useLocale()
  const planner = useIntl("planner")
  const focus = useFocusTimer()
  const [dragging, setDragging] = useState<Todo | null>(null)
  const [adjust, setAdjust] = useState<Todo | null>(null)
  const [planning, setPlanning] = useState(false)
  const [dismissed, setDismissed] = useState<string[]>([])
  const sortedEvents = useMemo(() => [...events].sort((a, b) => a.startsAt.localeCompare(b.startsAt)), [events])

  const now = Date.now()
  const upcomingEvents = sortedEvents.filter(
    (event) => Date.parse(event.startsAt) > now && !eventIntersectsDay(event, selectedDay)
  )
  const accountStart = accountCreatedAt ? startOfDay(new Date(accountCreatedAt)).getTime() : undefined
  const selectedKey = dateKey(selectedDay)
  const selectedEvents = sortedEvents.filter((event) => eventIntersectsDay(event, selectedDay))
  const selectedTodos = todos
    .filter((todo) => {
      const due = parseDay(todo.dueDate)
      return due ? isSameDay(due, selectedDay) : false
    })
    .sort((a, b) => (a.dueTime ?? "99:99").localeCompare(b.dueTime ?? "99:99") || b.priority - a.priority)
  const selectedHabits = habits
    .filter((habit) => !habit.archived)
    .map((habit) => ({ habit, completion: completionByDayAndHabit.get(selectedKey + ":" + habit.id) }))
    .filter(({ habit, completion }) => habitRunsOnDate(habit, selectedDay, Boolean(completion?.completed), accountStart))
    .sort((a, b) => (a.habit.time || "24:00").localeCompare(b.habit.time || "24:00"))

  /** Day click / panel arrows: select the day and bring the board along. */
  const selectDay = (day: Date) => {
    setSelectedDay(startOfDay(day))
    setDismissed([])
    setHabitGroup([])
  }

  function openTab(next: CalendarTab, group: string[] = []) {
    setTab(next)
    setHabitGroup(group)
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start" }))
    }
  }
  const { authHeaders } = useHabitsSession()
  const [google, setGoogle] = useState<{ key: string; status: string; busy: BusyTime[] }>()
  const [failed, setFailed] = useState(false)
  const key = new URLSearchParams({ date: selectedKey, zone: hours.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone }).toString()
  useEffect(() => {
    if (new URLSearchParams(location.search).get("google") === "failed") {
      setFailed(true)
      setPlanning(true)
    }
  }, [])
  useEffect(() => {
    if (!planning) {
      setGoogle(undefined)
      return
    }
    let active = true
    fetch("/api/google-calendar?" + key, { headers: authHeaders })
      .then(async response => {
        if (!response.ok) throw Error()
        const data = await response.json()
        if (active) setGoogle({ ...data, key })
      })
      .catch(() => {
        if (active) setGoogle({ key, status: "unavailable", busy: [] })
      })
    return () => { active = false }
  }, [key, planning, authHeaders])
  async function linkCalendar(disconnect: boolean) {
    setFailed(false)
    try {
      const response = await fetch("/api/google-calendar", {
        method: "POST", headers: { ...authHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ disconnect }),
      })
      if (!response.ok) throw Error()
      if (disconnect) setGoogle({ key, status: "disconnected", busy: [] })
      else location.assign((await response.json()).url)
    } catch {
      setFailed(true)
    }
  }
  const current = google?.key === key ? google : undefined
  const { unscheduled, suggestions } = planDay(
    selectedKey,
    todos.filter((todo) => !dismissed.includes(todo.id)),
    [...events, ...(current?.busy ?? [])],
    hours
  )
  const suggestion = suggestions[0]
  const backlog = dismissed.length ? planDay(selectedKey, todos, events, hours).unscheduled : unscheduled
  const confirmSlot = (start: number, end: number, except?: string) =>
    !overlaps(events, start, end, except) || window.confirm(planner("conflict"))
  function book(id: string, start: string, minutes: number) {
    if (!confirmSlot(Date.parse(start), Date.parse(start) + minutes * 60000)) return false
    schedule(id, start, minutes)
    selectDay(new Date(start))
  }

  /**
   * A plain click on a month cell only selects that day (the agenda panel
   * follows). Picking a time — or dragging across days — opens the small
   * "event or todo?" dialog right away.
   */
  const handleSelectSlot = (start: Date, end: Date, { action, view }: BoardSlotAction) => {
    selectDay(start)
    const singleDay = end.getTime() - start.getTime() <= 24 * 60 * 60_000
    if (view === "month" && (action === "click" || singleDay)) return openTab("agenda")
    setQuickCreate({ start, end })
  }

  const handleSelectEntry = (entry: BoardEntry) => {
    selectDay(entry.start)
    if (entry.kind === "habit") return openTab("habits", entry.habitIds)
    if (entry.kind === "event" && entry.source) {
      const start = parseISO(entry.source.startsAt)
      const end = parseISO(entry.source.endsAt)
      setEventDialog({
        event: entry.source,
        start: isValid(start) ? start : entry.start,
        end: isValid(end) ? end : entry.end,
      })
      return
    }
    // Todo entries carry a "todo-" prefixed id (see calendar-board.tsx).
    if (entry.kind !== "todo") return
    const todo = todoById.get(entry.id.slice("todo-".length))
    if (todo) setTodoDialog({ todo, isNew: false })
  }

  const openAdd = () => {
    const start = nextHourDate(selectedDay)
    setQuickCreate({ start, end: addMinutes(start, 60) })
  }

  const updateEvent = (event: CalendarEvent, updates: Partial<EventDraft>) => {
    if (onUpdateEvent) {
      onUpdateEvent(event.id, updates)
      return
    }
    const { id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = event
    onRemoveEvent(id)
    onAddEvent({ ...rest, ...updates })
  }

  const createFromQuick = (kind: QuickCreateKind, title: string, start: Date, end: Date) => {
    const untimed = isUntimed(start, end)
    if (kind === "event") {
      if (!confirmSlot(+start, +end)) return false
      onAddEvent({ title, startsAt: start.toISOString(), endsAt: end.toISOString(), tags: [] })
      notify.success(formatMessage(t.eventAdded, { title }))
    } else {
      onCreateTodo({
        title,
        dueDate: dateKey(start),
        dueTime: untimed ? undefined : toTimeInputValue(start),
        priority: 3,
        status: "incomplete",
      })
      notify.success(formatMessage(t.todoAdded, { title }))
    }
  }

  const filterButton = (active: boolean, toggle: () => void, dot: string, label: string) => (
    <Button
      type="button"
      size="sm"
      variant="outline"
      aria-pressed={active}
      onClick={toggle}
      className={cn("gap-2", !active && "text-muted-foreground")}
    >
      <span
        className={cn("grid size-3.5 place-items-center rounded-[4px]", active ? dot : "border border-muted-foreground")}
        aria-hidden
      >
        {active && <Check className="size-3 text-black" strokeWidth={3} />}
      </span>
      {label}
    </Button>
  )

  return (
    <div className="mx-auto max-w-[1600px] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 max-sm:[&_button]:px-2 max-sm:[&_button]:text-xs max-[360px]:[&_button]:px-1.5">
        <div role="group" aria-label={t.filters} className="flex items-center gap-1 sm:gap-2">
          {filterButton(showTodos, () => setShowTodos((v) => !v), "bg-finance", t.todos)}
          {filterButton(showHabits, () => setShowHabits((v) => !v), "bg-nutrition", t.habits)}
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <Button
            size="sm"
            variant={planning ? "secondary" : "outline"}
            aria-pressed={planning}
            onClick={() => {
              setDismissed([])
              setPlanning(!planning)
              if (!planning) setTab("backlog")
            }}
          >
            <WandSparkles className="max-[400px]:hidden" />
            {planner("plan")}
          </Button>
          <Button onClick={openAdd} size="sm" className="gap-2" aria-label={t.addAria}>
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">{t.add}</span>
          </Button>
        </div>
      </div>

      {planning && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          {failed && <p role="alert">{planner("failed")}</p>}
          {current?.status === "unavailable" && <p role="status">{planner("unavailable")}</p>}
          {current && current.status !== "disabled" && (
            <Button variant="outline" onClick={() => linkCalendar(current.status !== "disconnected")}>
              {planner(current.status === "disconnected" ? "connect" : "disconnect")}
            </Button>
          )}
          {!current ? (
            <p>{planner("checking")}</p>
          ) : (
            <>
              {suggestion ? (
                <>
                  <div className="min-w-0 basis-full sm:flex-1">
                    <strong className="block truncate">{suggestion.title}</strong>
                    {new Date(suggestion.startsAt).toLocaleString(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: hours.timeZone,
                    })}
                    {" · "}
                    {planner("minutes", { minutes: suggestion.durationMinutes })}
                  </div>
                  <Button size="sm" onClick={() => book(suggestion.todoId, suggestion.startsAt, suggestion.durationMinutes)}>
                    {planner("schedule")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setAdjust(todoById.get(suggestion.todoId)!)}>
                    {planner("adjust")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDismissed((ids) => [...ids, suggestion.todoId])}>
                    {planner("dismiss")}
                  </Button>
                </>
              ) : (
                <p>{planner(unscheduled.length ? "full" : "empty")}</p>
              )}
            </>
          )}
        </section>
      )}
      {adjust && (
        <ScheduleTodoDialog
          todo={adjust}
          initialStart={
            suggestions.find((s) => s.todoId === adjust.id)?.startsAt ?? `${selectedKey}T${hours.workStart ?? "09:00"}`
          }
          onClose={() => setAdjust(null)}
          onSchedule={book}
        />
      )}
      {/* grid-cols-1 is minmax(0,1fr): without it the phone's implicit column
          grows to the calendar's min-content (~510px) and the view scrolls sideways. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_350px]">
        <CalendarBoard
          view={view}
          onView={setView}
          workStart={hours.workStart ?? "09:00"}
          workEnd={hours.workEnd ?? "18:00"}
          events={events}
          todos={todos}
          habits={habits}
          accountStart={accountStart}
          completions={completions}
          showTodos={showTodos}
          showHabits={showHabits}
          date={selectedDay}
          onNavigate={selectDay}
          weekStartsOn={weekStartsOn}
          timeFormat={timeFormat}
          onSelectEvent={handleSelectEntry}
          onSelectSlot={handleSelectSlot}
          dragging={dragging}
          onTodoDrop={(start) => {
            const todo = dragging
            setDragging(null)
            if (todo) book(todo.id, start.toISOString(), todo.estimatedMinutes || 25)
          }}
          onMoveEvent={(event, start, end) => {
            if (!confirmSlot(+start, +end, event.id)) return
            updateEvent(event, { startsAt: start.toISOString(), endsAt: end.toISOString() })
            notify.success(formatMessage(t.eventMoved, { title: event.title }))
          }}
        />

        <div ref={panel} className="min-w-0 scroll-mt-24">
          <DayPanel
            tab={tab}
            onTab={openTab}
            habitGroup={habitGroup}
            backlogCount={backlog.length}
            backlog={
              <TodoBacklog
                todos={backlog}
                projects={projects}
                hours={hours}
                saveHours={saveHours}
                onDrag={setDragging}
                onSchedule={setAdjust}
              />
            }
            day={selectedDay}
            onSelectDay={selectDay}
            events={selectedEvents}
            todos={selectedTodos}
            habits={selectedHabits}
            upcoming={upcomingEvents}
            todoById={todoById}
            timeFormat={timeFormat}
            onEditEvent={(event) => setEventDialog({ event, start: parseISO(event.startsAt), end: parseISO(event.endsAt) })}
            onEditTodo={(todo) => setTodoDialog({ todo, isNew: false })}
            onToggleTodo={(todo) =>
              onUpdateTodo(todo.id, { status: todo.status === "completed" ? "incomplete" : "completed" })
            }
            onToggleHabit={onToggleHabit}
          />
        </div>
      </div>

      {quickCreate && (
        <QuickCreateDialog
          start={quickCreate.start}
          end={quickCreate.end}
          timeFormat={timeFormat}
          onClose={() => setQuickCreate(null)}
          onCreate={(kind, title) => createFromQuick(kind, title, quickCreate.start, quickCreate.end)}
          onMoreOptions={(kind, title) => {
            const { start, end } = quickCreate
            setQuickCreate(null)
            if (kind === "event") {
              setEventDialog({ start, end, title })
            } else {
              setTodoDialog({
                todo: draftTodo(start, isUntimed(start, end) ? undefined : toTimeInputValue(start), title),
                isNew: true,
              })
            }
          }}
        />
      )}

      {eventDialog && (
        <EventDialog
          onFocus={
            eventDialog.event?.todoId && todoById.has(eventDialog.event.todoId)
              ? () => {
                  focus(eventDialog.event!.todoId!)
                  setEventDialog(null)
                }
              : undefined
          }
          confirmSlot={confirmSlot}
          key={eventDialog.event?.id ?? "new"}
          event={eventDialog.event}
          start={eventDialog.start}
          end={eventDialog.end}
          initialTitle={eventDialog.title}
          todos={todos}
          onClose={() => setEventDialog(null)}
          onSave={(draft) => {
            if (eventDialog.event) {
              updateEvent(eventDialog.event, draft)
              notify.success(formatMessage(t.eventSaved, { title: draft.title }))
            } else {
              onAddEvent(draft)
              notify.success(formatMessage(t.eventAdded, { title: draft.title }))
            }
          }}
          onDelete={(event) => {
            onRemoveEvent(event.id)
            notify.success(formatMessage(t.eventDeleted, { title: event.title }))
          }}
        />
      )}

      {todoDialog && (
        <EditTodoDialog
          key={todoDialog.todo.id}
          todo={todoDialog.todo}
          isNew={todoDialog.isNew}
          projects={projects}
          onAddProject={onAddProject}
          onSave={(id, updates) => {
            if (todoDialog.isNew) {
              onCreateTodo(updates)
              if (updates.title) notify.success(formatMessage(t.todoAdded, { title: updates.title }))
            } else {
              onUpdateTodo(id, updates)
            }
          }}
          onDelete={todoDialog.isNew ? undefined : onDeleteTodo}
          onClose={() => setTodoDialog(null)}
        />
      )}
    </div>
  )
})
