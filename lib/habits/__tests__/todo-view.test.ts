import { describe, expect, it } from "vitest"
import { buildTodoView, todoProjectFilters, todoViewFor, type TodoSort } from "../todo-view"
import type { Todo } from "../types"

const today = new Date(2026, 11, 30)
const projects = [{ id: "p", name: "Books", emoji: "📚", createdAt: "2026-01-01" }]
const task = (title: string, changes: Partial<Todo> = {}): Todo => ({
  id: title, title, priority: 3, status: "incomplete", createdAt: "2026-12-30T08:00:00", ...changes,
})
const list = (todos: Todo[], sort: TodoSort = "created", project = "all", search = "") =>
  buildTodoView(todos, projects, project, search, sort, today)
const ids = (todos: Todo[]) => todos.map(todo => todo.id)

describe("todo views", () => {
  it("uses local calendar days and an explicit deadline before creation age", () => {
    const old = task("draft", { createdAt: "2026-11-30T23:55:00", updatedAt: "2026-12-30T08:00:00" })
    expect(todoViewFor(old, today)).toBe("older")
    expect(todoViewFor({ ...old, createdAt: "2026-12-01T00:00:00" }, today)).toBe("current")
    expect(todoViewFor({ ...old, dueDate: "2026-12-23" }, today)).toBe("older")
    expect(todoViewFor({ ...old, dueDate: "2026-12-24" }, today)).toBe("current")
    expect(todoViewFor({ ...old, dueDate: "2026-12-30" }, today)).toBe("current")
    expect(todoViewFor({ ...old, dueDate: "2027-01-10" }, today)).toBe("current")
    expect(todoViewFor({ ...old, dueDate: "invalid" }, today)).toBe("older")
  })

  it.each(["created", "deadline", "priority"] as const)("keeps age and progress separate when sorting by %s", sort => {
    const view = list([
      task("old urgent", { dueDate: "2026-08-22", priority: 5 }),
      task("old started", { dueDate: "2026-10-12", status: "in_progress" }),
      task("current urgent", { priority: 5 }),
      task("current started", { status: "in_progress", priority: 1 }),
      task("finished", { dueDate: "2026-08-22", status: "completed" }),
    ], sort)
    expect(view.totals).toEqual({ current: 2, older: 2, completed: 1 })
    expect(ids(view.current.inProgress)).toEqual(["current started"])
    expect(ids(view.current.notStarted)).toEqual(["current urgent"])
    expect(ids(view.older.inProgress)).toEqual(["old started"])
    expect(ids(view.older.notStarted)).toEqual(["old urgent"])
    expect(ids(view.completed)).toEqual(["finished"])
  })

  it("uses creation time, priority, or deadline then time inside each section and leaves inputs intact", () => {
    const todos = [
      task("all day", { dueDate: "2026-12-30", createdAt: "2026-12-29" }),
      task("later", { dueDate: "2026-12-30", dueTime: "16:00", priority: 5, createdAt: "2026-12-27" }),
      task("newest", { priority: 4 }),
      task("first", { dueDate: "2026-12-30", dueTime: "09:00", createdAt: "2026-12-28" }),
    ]
    expect(ids(list(todos).current.notStarted)).toEqual(["newest", "all day", "first", "later"])
    expect(ids(list(todos, "deadline").current.notStarted)).toEqual(["first", "later", "all day", "newest"])
    expect(ids(list(todos, "priority").current.notStarted)).toEqual(["later", "newest", "all day", "first"])
    expect(ids(todos)).toEqual(["all day", "later", "newest", "first"])
  })

  it("searches all views inside the project, keeping project counts independent of search and completion", () => {
    const todos = [
      task("draft", { projectId: "p", subtasks: [{ id: "a", title: "Review appendix", completed: false }] }),
      task("order", { projectId: "p", dueDate: "2026-09-04", tags: ["review"] }),
      task("read", { projectId: "p", status: "completed", notes: "Review" }),
      task("review", { projectId: "deleted" }),
      task("other"),
    ]
    expect(list(todos, "created", "p", "  REVIEW ").totals).toEqual({ current: 1, older: 1, completed: 1 })
    expect(list(todos, "created", "all", "📚 books").totals).toEqual({ current: 1, older: 1, completed: 1 })
    const view = list(todos, "created", "uncategorized", "review")
    expect(ids(view.current.notStarted)).toEqual(["review"])
    expect(view.counts.get("p")).toBe(2)
    expect(view.counts.get("uncategorized")).toBe(2)
    const filters = todoProjectFilters([{ ...projects[0], id: "empty", name: "Empty" }, ...projects], view.counts, {
      all: "All", uncategorized: "No project",
    })
    expect(filters.map(f => [f.name, f.count])).toEqual([["All", 4], ["No project", 2], ["📚 Books", 2], ["📚 Empty", 0]])
  })

  it("sorts history by completion and moves a reopened task back according to its deadline", () => {
    const old = task("old", { status: "completed", dueDate: "2026-08-13", completedAt: "2026-12-29" })
    const recent = task("recent", { status: "completed", completedAt: "2026-12-30" })
    expect(ids(list([old, recent], "deadline").completed)).toEqual(["recent", "old"])
    expect(ids(list([{ ...old, status: "incomplete" }]).older.notStarted)).toEqual(["old"])
    expect(ids(list([{ ...old, status: "in_progress", dueDate: "2026-12-30" }]).current.inProgress)).toEqual(["old"])
  })
})
