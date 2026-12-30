import type { Todo } from "@/lib/habits/types"
import type { useTranslations } from "@/components/i18n/locale-provider"

type TodoListCopy = ReturnType<typeof useTranslations>["habits"]["app"]["todoList"]

export const PRIORITIES: Todo["priority"][] = [1, 2, 3, 4, 5]

/** Shared by list flags and the priority picker. */
export function priorityLabel(priority: Todo["priority"], t: TodoListCopy) {
  switch (priority) {
    case 1:
      return t.priorities.low
    case 2:
      return t.priorities.medLow
    case 3:
      return t.priorities.medium
    case 4:
      return t.priorities.high
    case 5:
      return t.priorities.critical
    default:
      return t.priorities.normal
  }
}

export function priorityColor(priority: Todo["priority"]) {
  switch (priority) {
    case 1:
      return "text-muted-foreground"
    case 2:
      return "text-nutrition"
    case 4:
      return "text-exercise"
    case 5:
      return "text-rose-400"
    default:
      return "text-muted-foreground"
  }
}

/** "a, b, ,a" → ["a", "b"] */
export function splitTags(value: string) {
  return Array.from(
    new Set(
      value
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  )
}
