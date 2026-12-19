import { useMemo, useState } from "react"
import { Clock, GripVertical } from "lucide-react"
import { useTranslations } from "next-intl"
import type { Hours } from "@/lib/habits/planner"
import type { Project, Todo } from "@/lib/habits/types"
import { projectLabel } from "@/lib/habits/project-emoji"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { notify } from "../ui/toast"

export function TodoBacklog({
  todos,
  projects,
  hours,
  saveHours,
  onDrag,
  onSchedule,
}: {
  todos: Todo[]
  projects: Project[]
  hours: Hours
  saveHours: (hours: Hours) => void
  onDrag: (todo: Todo | null) => void
  onSchedule: (todo: Todo) => void
}) {
  const t = useTranslations("planner")
  const [search, setSearch] = useState("")
  const labels = useMemo(() => new Map(projects.map((p) => [p.id, projectLabel(p)])), [projects])
  const query = search.trim().toLowerCase()
  const visible = todos.filter((todo) =>
    `${todo.title} ${labels.get(todo.projectId ?? "") ?? ""}`.toLowerCase().includes(query)
  )
  const { workStart = "09:00", workEnd = "18:00" } = hours

  return (
    <div className="space-y-3 text-sm">
      <details>
        <summary className="cursor-pointer text-xs text-muted-foreground">
          {t("hours")} · {workStart} – {workEnd}
        </summary>
        <form
          className="mt-2 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            const from = String(form.get("from"))
            const until = String(form.get("until"))
            if (from >= until) return notify.error(t("invalid"))
            saveHours({ workStart: from, workEnd: until })
            event.currentTarget.closest("details")?.removeAttribute("open")
          }}
        >
          <label>
            {t("from")}
            <Input type="time" required name="from" defaultValue={workStart} />
          </label>
          <label>
            {t("until")}
            <Input type="time" required name="until" defaultValue={workEnd} />
          </label>
          <Button type="submit" size="sm">
            {t("save")}
          </Button>
        </form>
      </details>
      {!!todos.length && (
        <>
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
          />
          <p className="text-xs text-muted-foreground">{t("dragHint")}</p>
        </>
      )}
      {!visible.length && <p className="py-4 text-center text-muted-foreground">{t(todos.length ? "noMatches" : "empty")}</p>}
      <div className="divide-y divide-border">
        {visible.map((todo) => (
          <button
            key={todo.id}
            draggable
            type="button"
            className="flex w-full cursor-grab items-center gap-2 rounded-md py-2.5 text-left hover:bg-muted active:cursor-grabbing"
            onDragStart={(event) => {
              event.dataTransfer.setData("text/plain", todo.id)
              onDrag(todo)
            }}
            onDragEnd={() => onDrag(null)}
            onClick={() => onSchedule(todo)}
          >
            <GripVertical aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{todo.title}</span>
              <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="size-3" />
                {t("minutes", { minutes: todo.estimatedMinutes || 25 })}
                {todo.projectId && <span className="ml-1 truncate">{labels.get(todo.projectId)}</span>}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
