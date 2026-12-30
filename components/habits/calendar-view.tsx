"use client"

import { useLocale, useTranslations as useIntl } from "next-intl"
import { overlaps, planDay, type Hours } from "@/lib/habits/planner"
import { ScheduleTodoDialog } from "./todos/schedule-todo-dialog"
import { useFocusTimer } from "./todos/pomodoro-card"
import { memo, useMemo, useRef, useState } from "react"
import type { View } from "react-big-calendar"
import { EventDestination, GoogleCalendarControl } from "./calendar/google-calendar"
import { useGoogleCalendar } from "./calendar/use-google-calendar"
import type { GoogleTarget } from "@/lib/habits/google-calendar"
import dynamic from "next/dynamic"
import { Check, Plus, WandSparkles } from "lucide-react"
import { isSameDay, isValid, parseISO, startOfDay, startOfMonth, startOfWeek } from "date-fns"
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
  calendarItems,
  dateKey,
  eventIntersectsDay,
  googleDraft,
  habitRunsOnDate,
  isUntimed,
  nextHourDate,
  parseDay,
  toTimeInputValue,
  type BusyTime,
  type CalendarItem,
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
  active: boolean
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

type EventDialogState = { event?: CalendarItem; start: Date; end: Date; title?: string }
const noBusyTimes: BusyTime[] = []

/**
 * Memoised: the view track keeps every visited screen mounted, so this
 * re-renders whenever it becomes active again. With stable props that is pure
 * waste — this component is one of the expensive ones to rebuild.
 */
export const CalendarView = memo(function CalendarView({
  active,
  hours,
  saveHours,
  schedule,
  events: localEvents,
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
  const [creation, setCreation] = useState<{ target?: GoogleTarget; requestId: string; synced: boolean }>()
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
  const accountStart = accountCreatedAt ? startOfDay(new Date(accountCreatedAt)).getTime() : undefined
  const selectedKey = dateKey(selectedDay)
  const month = view === "month"
  const range = startOfWeek(month ? startOfMonth(selectedDay) : selectedDay, { weekStartsOn })
  const google = useGoogleCalendar(
    active,
    dateKey(range),
    month ? 42 : 7,
    Intl.DateTimeFormat().resolvedOptions().timeZone
  )
  const events = useMemo(() => calendarItems(localEvents, google.current?.events ?? [], google.current?.target,
    planner("untitled")), [localEvents, google.current, planner])
  const blocking = events.filter(event => !event.google?.free)
  const now = Date.now()
  const upcomingEvents = events.filter(
    (event) => Date.parse(event.startsAt) > now && !eventIntersectsDay(event, selectedDay)
  )
  const busy = google.current?.busy ?? noBusyTimes
  const selectedBusy = busy.filter((block) => eventIntersectsDay(block, selectedDay))
  const selectedEvents = events.filter((event) => eventIntersectsDay(event, selectedDay))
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
  const { unscheduled, suggestions } = planDay(
    selectedKey,
    todos.filter((todo) => !dismissed.includes(todo.id)),
    [...blocking, ...busy],
    hours
  )
  const suggestion = suggestions[0]
  const backlog = dismissed.length ? planDay(selectedKey, todos, events, hours).unscheduled : unscheduled
  const confirmSlot = (start: number, end: number, except?: string) =>
    (!overlaps(blocking, start, end, except) &&
      !busy.some((block) => Date.parse(block.startsAt) < end && Date.parse(block.endsAt) > start)) ||
    window.confirm(planner("conflict"))
  function book(id: string, start: string, minutes: number) {
    if (!confirmSlot(Date.parse(start), Date.parse(start) + minutes * 60000)) return false
    schedule(id, start, minutes)
    selectDay(new Date(start))
  }

  // Bind the destination and retry ID when opening the draft. A reconnect in
  // another tab must never silently redirect a save to a different calendar.
  function startDraft(start: Date, end: Date) {
    const target = google.current?.status === "connected" ? google.current.target : undefined
    const explainLocal = !google.current || google.current.status === "unavailable"
    setCreation(target || explainLocal ? { target, requestId: crypto.randomUUID(), synced: Boolean(target) } : undefined)
    setQuickCreate({ start, end })
  }
  const destination = creation && (creation.target ? (
    <EventDestination target={creation.target} synced={creation.synced} onChange={synced => setCreation({ ...creation, synced })} />
  ) : <p className="text-sm text-muted-foreground">{planner("savingLocally")}</p>)

  /**
   * A plain click on a month cell only selects that day (the agenda panel
   * follows). Picking a time — or dragging across days — opens the small
   * "event or todo?" dialog right away.
   */
  const handleSelectSlot = (start: Date, end: Date, { action, view }: BoardSlotAction) => {
    selectDay(start)
    const singleDay = end.getTime() - start.getTime() <= 24 * 60 * 60_000
    if (view === "month" && (action === "click" || singleDay)) return openTab("agenda")
    startDraft(start, end)
  }

  const handleSelectEntry = (entry: BoardEntry) => {
    selectDay(entry.start)
    if (entry.kind === "habit") return openTab("habits", entry.habitIds)
    if (entry.kind === "busy") return openTab("agenda")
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
    startDraft(start, addMinutes(start, 60))
  }

  const createEvent = async (draft: EventDraft) => {
    if (creation?.synced && creation.target) {
      const allDay = isUntimed(new Date(draft.startsAt), new Date(draft.endsAt))
      return google.change({ action: "create", connectionId: creation.target.connectionId, requestId: creation.requestId,
        draft: googleDraft(draft, allDay) })
    }
    onAddEvent(draft)
    return true
  }

  const updateEvent = async (event: CalendarItem, updates: Partial<EventDraft>) => {
    if (event.google) {
      const { id, etag, target, allDay, readOnly } = event.google
      return !readOnly && google.change({ action: "update", connectionId: target.connectionId, id, etag,
        draft: googleDraft({ ...event, ...updates }, allDay) })
    }
    if (onUpdateEvent) {
      onUpdateEvent(event.id, updates)
      return true
    }
    const { id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = event
    onRemoveEvent(id)
    onAddEvent({ ...rest, ...updates })
    return true
  }

  const createFromQuick = async (kind: QuickCreateKind, title: string, start: Date, end: Date) => {
    const untimed = isUntimed(start, end)
    if (kind === "event") {
      if (!confirmSlot(+start, +end)) return false
      if (!await createEvent({ title, startsAt: start.toISOString(), endsAt: end.toISOString(), tags: [] })) return false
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
    return true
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
      <div className="flex flex-wrap items-center justify-between gap-2 max-sm:[&_button]:px-2 max-sm:[&_button]:text-xs">
        <div role="group" aria-label={t.filters} className="flex flex-wrap items-center gap-2 max-sm:-order-2">
          {filterButton(showTodos, () => setShowTodos((v) => !v), "bg-finance", t.todos)}
          {filterButton(showHabits, () => setShowHabits((v) => !v), "bg-nutrition", t.habits)}
        </div>
        <div className="contents sm:flex sm:flex-wrap sm:items-center sm:gap-2">
          <GoogleCalendarControl {...google} />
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
            <WandSparkles />
            {planner("plan")}
          </Button>
          <Button onClick={openAdd} size="sm" className="gap-2 max-sm:-order-1" aria-label={t.addAria}>
            <Plus className="h-4 w-4" />
            {t.add}
          </Button>
        </div>
      </div>

      {google.current?.status === "unavailable" && (
        <p role="status" className="text-sm text-muted-foreground">{planner("unavailable")}</p>
      )}
      {planning && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          {!google.current ? (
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
          busy={busy}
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
          onMoveEvent={async (event, start, end) => {
            if (!confirmSlot(+start, +end, event.id)) return
            if (!await updateEvent(event, { startsAt: start.toISOString(), endsAt: end.toISOString() })) return
            notify.success(formatMessage(t.eventMoved, { title: event.title }))
          }}
        />

        <div ref={panel} className="min-w-0 scroll-mt-24">
          <DayPanel
            tab={tab}
            onTab={openTab}
            busy={selectedBusy}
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
          destination={destination}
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
          destination={eventDialog.event ? undefined : destination}
          synced={eventDialog.event ? Boolean(eventDialog.event.google) : Boolean(creation?.synced)}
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
          onSave={async (draft) => {
            if (eventDialog.event) {
              if (!await updateEvent(eventDialog.event, draft)) return false
              notify.success(formatMessage(t.eventSaved, { title: draft.title }))
            } else {
              if (!await createEvent(draft)) return false
              notify.success(formatMessage(t.eventAdded, { title: draft.title }))
            }
            return true
          }}
          onDelete={async (event) => {
            if (event.google) {
              const { id, etag, target } = event.google
              if (!await google.change({ action: "delete", connectionId: target.connectionId, id, etag })) return false
            } else onRemoveEvent(event.id)
            notify.success(formatMessage(t.eventDeleted, { title: event.title }))
            return true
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
