"use client"

import { FieldSelect, FieldOption } from "@/components/ui/select"
import { memo, useMemo, useRef, useState, type ReactNode } from "react"
import { parseISO } from "date-fns"
import { ArrowDownUp, ArrowRight, CalendarClock, CheckCheck, ChevronDown, Circle, CircleDashed, CornerDownLeft, ListTodo, Plus, Search, X } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { cn } from "@/lib/utils"
import { buildTodoView, overdueDays, todoProjectFilters, todoViewFor, todoViews, undatedDays, type TodoSort, type TodoView } from "@/lib/habits/todo-view"
import { EditTodoDialog } from "@/components/habits/edit-todo-dialog"
import { notify } from "@/components/habits/ui/toast"
import { ConfirmDialog } from "@/components/habits/todos/confirm-dialog"
import { PomodoroCard } from "@/components/habits/todos/pomodoro-card"
import { ProjectSidebar } from "@/components/habits/todos/project-sidebar"
import { ScheduleTodoDialog } from "@/components/habits/todos/schedule-todo-dialog"
import { TodoRow } from "@/components/habits/todos/todo-row"
import { overlaps } from "@/lib/habits/planner"
import { useTranslations as useIntl } from "next-intl"
import type { AddProject, CalendarEvent, Project, ProjectDetails, Todo } from "@/lib/habits/types"
import { projectLabel } from "@/lib/habits/project-emoji"
import { useTranslations } from "@/components/i18n/locale-provider"
import { formatMessage, plural } from "@/lib/i18n-format"

const viewIcons = { current: ListTodo, older: CalendarClock, completed: CheckCheck }
const historyPageSize = 30

interface TodoListProps {
  today: string
  events?: CalendarEvent[]
  todos: Todo[]
  projects: Project[]
  onUpdate: (id: string, updates: Partial<Todo>) => void
  onRemove: (id: string) => void
  onCreateTodo: (todo: Partial<Todo>) => Todo | undefined
  onAddProject: AddProject
  onUpdateProject?: (id: string, updates: ProjectDetails) => void
  onDeleteProject?: (id: string) => void
  onEdit: (todo: Todo) => void
  /** Adds a "Schedule" action that blocks calendar time for the todo. */
  onScheduleTodo?: (todoId: string, startsAt: string, durationMinutes: number) => void
}

const NEW_TODO_ID = "__new_todo__"
const openStatuses = ["in_progress", "incomplete"] as const
type OpenStatus = (typeof openStatuses)[number]

function StatusGroup({ status, items, expanded, onToggle, renderRow }: {
  status: OpenStatus
  items: Todo[]
  expanded: boolean
  onToggle: () => void
  renderRow: (todo: Todo) => ReactNode
}) {
  const t = useTranslations().habits.app.todoList
  if (!items.length) return null
  const started = status === "in_progress"
  const Icon = started ? CircleDashed : Circle
  return (
    <section>
      <h3 className="sticky top-7 z-[2] bg-card lg:top-5">
        <button type="button" aria-expanded={expanded} onClick={onToggle}
          className={cn("flex w-full items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors sm:px-5",
            started ? "bg-work/10 hover:bg-work/15" : "bg-muted/50 hover:bg-muted")}>
          <Icon className={cn("size-4", started ? "text-work" : "text-muted-foreground")} aria-hidden />
          {started ? t.inProgress : t.notStarted}
          <span className="text-xs font-medium tabular-nums text-muted-foreground">{items.length}</span>
          <ChevronDown className={cn("ml-auto size-4 text-muted-foreground", !expanded && "-rotate-90")} aria-hidden />
        </button>
      </h3>
      {expanded && <ul className="divide-y divide-border/70">{items.map(renderRow)}</ul>}
    </section>
  )
}

/**
 * Memoised: the view track keeps every visited screen mounted, so this
 * re-renders whenever it becomes active again. With stable props that is pure
 * waste — this component is one of the expensive ones to rebuild.
 */
export const TodoList = memo(function TodoList({
  today,
  events = [],
  todos,
  projects,
  onUpdate,
  onRemove,
  onCreateTodo,
  onAddProject,
  onUpdateProject,
  onDeleteProject,
  onEdit,
  onScheduleTodo,
}: TodoListProps) {
  const { todoList: t, common } = useTranslations().habits.app
  const planner = useIntl("planner")
  const header = useRef<HTMLDivElement>(null)
  const [draftTodo, setDraftTodo] = useState<Todo | null>(null)
  const [selectedView, setSelectedView] = useState<TodoView | null>(null)
  const [collapsed, setCollapsed] = useState<Partial<Record<OpenStatus, boolean>>>({})
  const [completedLimit, setCompletedLimit] = useState(historyPageSize)
  const [selectedProjectId, setSelectedProjectId] = useState("all")
  const [quickTitle, setQuickTitle] = useState("")
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<TodoSort>("created")
  const [pendingDelete, setPendingDelete] = useState<Todo | null>(null)
  const [scheduling, setScheduling] = useState<Todo | null>(null)

  const day = useMemo(() => parseISO(today), [today])
  const list = useMemo(() => buildTodoView(todos, projects, selectedProjectId, search, sort, day),
    [todos, projects, selectedProjectId, search, sort, day])
  const query = search.trim()
  // A search or project selection may only match older or completed work.
  const firstMatch = query || selectedProjectId !== "all" ? todoViews.find(key => list.totals[key] > 0) : undefined
  const view = selectedView ?? firstMatch ?? "current"
  const activeProject = list.byId.get(selectedProjectId)
  const selectedProjectName =
    selectedProjectId === "all" ? t.allTodos : selectedProjectId === "uncategorized" ? t.uncategorized : activeProject ? projectLabel(activeProject) : t.project
  const projectFilters = useMemo(() => todoProjectFilters(projects, list.counts, t), [projects, list.counts, t])
  const projectForNewTodo = activeProject?.id

  function changeView(value: TodoView | null) {
    header.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
    setSelectedView(value)
    setCollapsed({})
    setCompletedLimit(historyPageSize)
  }

  function changeSearch(value: string) {
    setSearch(value)
    setSelectedView(null)
    setCompletedLimit(historyPageSize)
    setCollapsed({})
  }

  const openNewTodoDialog = () => {
    const now = new Date().toISOString()
    setDraftTodo({
      id: NEW_TODO_ID,
      title: quickTitle.trim(),
      priority: 3,
      status: "incomplete",
      createdAt: now,
      updatedAt: now,
      canTopolinoHelp: false,
      projectId: projectForNewTodo,
    })
  }

  const createTodo = (updates: Partial<Todo>) => {
    const title = updates.title?.trim()
    if (!title) return
    const created = onCreateTodo({ ...updates, title })
    if (!created) return
    notify.success(formatMessage(t.todoAdded, { title }))
    setSearch("")
    setQuickTitle("")
    changeView(todoViewFor(created, day))
    if (selectedProjectId !== "all") setSelectedProjectId(created.projectId ?? "uncategorized")
  }

  const quickAdd = () => {
    const title = quickTitle.trim()
    if (!title) return
    createTodo({ title, priority: 3, status: "incomplete", projectId: projectForNewTodo })
  }

  const renderRow = (todo: Todo) => (
    <TodoRow
      key={todo.id}
      todo={todo}
      today={day}
      older={view === "older"}
      project={!activeProject && todo.projectId ? list.byId.get(todo.projectId) : undefined}
      onToggleComplete={() => {
        onUpdate(todo.id, { status: todo.status === "completed" ? "incomplete" : "completed" })
        if (todo.status !== "completed") {
          notify.undo(formatMessage(t.finished, { title: todo.title }), common.undo, () => onUpdate(todo.id, { status: todo.status }))
        }
      }}
      onChangeProgress={() => {
        const status = todo.status === "in_progress" ? "incomplete" : "in_progress"
        setCollapsed(current => ({ ...current, [status]: false }))
        onUpdate(todo.id, { status })
      }}
      onMoveToToday={() => {
        onUpdate(todo.id, { dueDate: today })
        notify.undo(formatMessage(t.movedToday, { title: todo.title }), common.undo, () => onUpdate(todo.id, { dueDate: todo.dueDate }))
      }}
      onEdit={onEdit}
      onDelete={setPendingDelete}
      onSchedule={onScheduleTodo ? setScheduling : undefined}
    />
  )

  const openCount = list.totals.current + list.totals.older
  const otherView = todoViews.find(key => key !== view && list.totals[key] > 0)

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[1440px] grid-cols-[minmax(0,1fr)_auto] items-start gap-2 lg:grid-cols-[230px_minmax(0,1fr)_216px] lg:gap-3 xl:grid-cols-[260px_minmax(0,1fr)_240px] xl:gap-5">
      <ProjectSidebar
        filters={projectFilters}
        selectedProjectId={selectedProjectId}
        onSelectProject={projectId => {
          setSelectedProjectId(projectId)
          changeView(null)
        }}
        onAddProject={onAddProject}
        onUpdateProject={onUpdateProject}
        onDeleteProject={onDeleteProject}
      />

      <PomodoroCard />

      <section className="col-span-full min-w-0 overflow-clip rounded-xl border bg-card shadow-sm lg:col-span-1 lg:col-start-2 lg:row-start-1">
        <div ref={header} className="flex scroll-mt-20 flex-wrap items-center gap-3 p-3 sm:px-5 sm:pt-5 lg:scroll-mt-6">
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <h2 className="truncate text-lg font-semibold tracking-tight sm:text-xl" title={selectedProjectName}>
              {selectedProjectId === "all" ? (
                <>
                  <span className="min-[380px]:hidden">{t.title}</span>
                  <span className="max-[380px]:hidden">{selectedProjectName}</span>
                </>
              ) : selectedProjectName}
            </h2>
            <span className="shrink-0 text-xs text-muted-foreground">{plural(t.openCount, openCount)}</span>
          </div>
          <Button size="sm" aria-label={t.addTodo} onClick={openNewTodoDialog}>
            <Plus aria-hidden />
            <span className="hidden sm:inline">{t.addTodo}</span>
            <span className="sm:hidden">{t.new}</span>
          </Button>
          <div className="flex w-full items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" value={search} onChange={event => changeSearch(event.target.value)}
                placeholder={t.searchPlaceholder} aria-label={t.searchLabel}
                className="rounded-lg bg-background pl-9 pr-8 text-sm [&::-webkit-search-cancel-button]:hidden" />
              {search && <Button type="button" size="icon-sm" variant="ghost" onClick={() => changeSearch("")}
                aria-label={t.clearSearch} className="absolute right-1 top-1/2 -translate-y-1/2"><X /></Button>}
            </div>
            {view !== "completed" && <FieldSelect value={sort} aria-label={t.sortLabel} prefix={<ArrowDownUp className="size-4 max-[380px]:hidden" aria-hidden />}
              onValueChange={value => setSort(value as TodoSort)} className="h-9 w-auto max-w-[52%] gap-1 bg-background px-2 text-xs sm:text-sm">
              {(["created", "deadline", "priority"] as const).map(key => <FieldOption key={key} value={key}>{t.sortOptions[key]}</FieldOption>)}
            </FieldSelect>}
          </div>
        </div>
        <Tabs variant="embedded" activationMode="manual" value={view} onValueChange={value => changeView(value as TodoView)}>
          {/* Offset the tracker's p-4 / lg:p-6 so rows don't show above the sticky tabs. */}
          <TabsList aria-label={t.viewLabel} data-no-swipe className="sticky -top-4 z-10 mb-0 h-11 gap-0 bg-card px-1 sm:gap-2 sm:px-4 lg:-top-6">
            {todoViews.map(key => {
              const Icon = viewIcons[key]
              return (
                <TabsTrigger key={key} value={key} className={cn(
                  "h-full flex-1 gap-1 rounded-none border-0 border-b-2 px-1 text-xs sm:flex-none sm:gap-2 sm:px-3 sm:text-sm",
                  "data-[state=active]:border-b-primary data-[state=active]:text-foreground",
                )}>
                  <Icon aria-hidden className={cn("hidden sm:block", key === "current" ? "text-work" : key === "older" ? "text-exercise" : "text-nutrition")} />
                  {t.views[key]}
                  <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] tabular-nums",
                    key === "older" && list.totals.older ? "bg-exercise/10 text-exercise" : "bg-muted text-muted-foreground")}>
                    {list.totals[key]}
                  </span>
                </TabsTrigger>
              )
            })}
          </TabsList>
          <TabsContent value={view} key={`${selectedProjectId}:${view}`} className="border-t [&_li_button]:scroll-mt-24">
            {view === "current" && <form className="flex items-center gap-2 px-4 py-2 sm:px-5" onSubmit={event => {
              event.preventDefault()
              quickAdd()
            }}>
              <Plus className="size-5 shrink-0 text-work" aria-hidden />
              <Input value={quickTitle} onChange={event => setQuickTitle(event.target.value)} aria-label={t.quickAddLabel}
                placeholder={t.quickAddPlaceholder} enterKeyHint="done" className="min-w-0 flex-1 border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-1 dark:bg-transparent" />
              <Button variant={quickTitle.trim() ? "default" : "ghost"} size="icon-sm" type="submit" disabled={!quickTitle.trim()} aria-label={t.quickAddLabel}>
                <CornerDownLeft aria-hidden />
              </Button>
            </form>}
            {view === "older" && <p className="px-4 py-3 text-xs leading-5 text-muted-foreground sm:px-5 sm:text-sm">{formatMessage(t.olderHint, { overdue: overdueDays, undated: undatedDays })}</p>}
            {!list.totals[view] ? (
              <div className="space-y-3 px-5 py-10 text-center text-sm">
                <p className="break-words text-muted-foreground">{query && !otherView ? formatMessage(t.noMatches, { query }) : t.emptyViews[view]}</p>
                {otherView ? <Button variant="outline" size="sm" onClick={() => changeView(otherView)}>{t.views[otherView]} · {list.totals[otherView]}<ArrowRight /></Button>
                  : query && <Button variant="outline" size="sm" onClick={() => changeSearch("")}>{t.clearSearch}</Button>}
              </div>
            ) : view === "completed" ? (
              <>
                <ul className="divide-y divide-border/70">{list.completed.slice(0, completedLimit).map(renderRow)}</ul>
                {list.completed.length > completedLimit && <Button variant="ghost" className="w-full" onClick={() => setCompletedLimit(n => n + historyPageSize)}>{t.moreCompleted}<ChevronDown /></Button>}
              </>
            ) : openStatuses.map(status => (
              <StatusGroup
                key={status}
                status={status}
                items={status === "in_progress" ? list[view].inProgress : list[view].notStarted}
                expanded={!collapsed[status]}
                onToggle={() => setCollapsed(current => ({ ...current, [status]: !current[status] }))}
                renderRow={renderRow}
              />
            ))}
          </TabsContent>
        </Tabs>
      </section>

      {draftTodo && (
        <EditTodoDialog
          todo={draftTodo}
          projects={projects}
          onAddProject={onAddProject}
          onSave={(_, updates) => {
            createTodo(updates)
            setDraftTodo(null)
          }}
          onClose={() => setDraftTodo(null)}
          isNew
        />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t.deleteTitle}
        body={pendingDelete ? formatMessage(t.deleteBody, { title: pendingDelete.title }) : undefined}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return
          onRemove(pendingDelete.id)
          notify.success(formatMessage(t.todoDeleted, { title: pendingDelete.title }))
        }}
      />

      {scheduling && onScheduleTodo && (
        <ScheduleTodoDialog
          todo={scheduling}
          onClose={() => setScheduling(null)}
          onSchedule={(todoId, startsAt, duration) => {
            const start = Date.parse(startsAt)
            if (overlaps(events, start, start + duration * 60000) && !window.confirm(planner("conflict"))) return false
            onScheduleTodo(todoId, startsAt, duration)
            notify.success(formatMessage(t.scheduleDialog.scheduled, { title: scheduling.title }))
          }}
        />
      )}
    </div>
  )
})
