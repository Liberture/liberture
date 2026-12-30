import { differenceInCalendarDays, isValid, parseISO } from "date-fns"
import { projectLabel } from "./project-emoji"
import type { Project, Todo } from "./types"

export const todoViews = ["current", "older", "completed"] as const
export type TodoView = (typeof todoViews)[number]
export type TodoSort = "created" | "priority" | "deadline"
export const overdueDays = 7
export const undatedDays = 30

export function todoDeadline(todo: Todo) {
  const date = todo.dueDate && parseISO(todo.dueDate)
  return date && isValid(date) ? date : null
}

/** Dates represent local calendar days. Editing a title or moving a project
 * must not make a months-old task look new. An explicit deadline takes precedence. */
export function todoViewFor(todo: Todo, today: Date): TodoView {
  if (todo.status === "completed") return "completed"
  const due = todoDeadline(todo)
  if (due) return differenceInCalendarDays(today, due) >= overdueDays ? "older" : "current"
  return differenceInCalendarDays(today, parseISO(todo.createdAt)) >= undatedDays ? "older" : "current"
}

function compareOpen(a: Todo, b: Todo, sort: TodoSort) {
  if (sort === "deadline") {
    if (!!a.dueDate !== !!b.dueDate) return a.dueDate ? -1 : 1
    const date = (a.dueDate || "").localeCompare(b.dueDate || "")
    const time = (a.dueTime || "24:00").localeCompare(b.dueTime || "24:00")
    if (date || time) return date || time
  }
  if (sort !== "created" && a.priority !== b.priority) return b.priority - a.priority
  return Date.parse(b.createdAt) - Date.parse(a.createdAt)
}

function matches(todo: Todo, query: string, project?: Project) {
  if (!query) return true
  return [todo.title, todo.description, todo.notes, project && projectLabel(project), ...(todo.tags ?? []),
    ...(todo.subtasks ?? []).map(subtask => subtask.title)]
    .filter(Boolean).join(" ").toLowerCase().includes(query)
}

export type ProjectFilter = { id: string; name: string; count: number; project?: Project }

/** Keep All first, and keep the original project order within each group. */
export function todoProjectFilters(projects: Project[], counts: Map<string, number>, labels: { all: string; uncategorized: string }) {
  const filters: ProjectFilter[] = [
    { id: "uncategorized", name: labels.uncategorized, count: counts.get("uncategorized") ?? 0 },
    ...projects.map(project => ({ id: project.id, name: projectLabel(project), count: counts.get(project.id) ?? 0, project })),
  ]
  filters.sort((a, b) => Number(a.count === 0) - Number(b.count === 0))
  return [{ id: "all", name: labels.all, count: filters.reduce((sum, filter) => sum + filter.count, 0) }, ...filters]
}

/** Partition before sorting so even a critical, unstarted task can't interrupt
 * the in-progress list. The project picker always counts all open work. */
export function buildTodoView(todos: Todo[], projects: Project[], projectId: string, search: string, sort: TodoSort, today: Date) {
  const byId = new Map(projects.map(project => [project.id, project]))
  const counts = new Map<string, number>()
  const groups: Record<TodoView, Todo[]> = { current: [], older: [], completed: [] }
  const query = search.trim().toLowerCase()
  for (const todo of todos) {
    const project = todo.projectId ? byId.get(todo.projectId) : undefined
    const id = project?.id ?? "uncategorized"
    if (todo.status !== "completed") {
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    if (projectId !== "all" && projectId !== id) continue
    if (!matches(todo, query, project)) continue
    groups[todoViewFor(todo, today)].push(todo)
  }
  const split = (items: Todo[]) => {
    items.sort((a, b) => compareOpen(a, b, sort))
    return {
      inProgress: items.filter(todo => todo.status === "in_progress"),
      notStarted: items.filter(todo => todo.status !== "in_progress"),
    }
  }
  const finished = (todo: Todo) => Date.parse(todo.completedAt || todo.updatedAt || todo.createdAt)
  return {
    byId, counts,
    totals: { current: groups.current.length, older: groups.older.length, completed: groups.completed.length },
    current: split(groups.current),
    older: split(groups.older),
    completed: groups.completed.sort((a, b) => finished(b) - finished(a)),
  }
}
