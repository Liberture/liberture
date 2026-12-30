"use client"

import { useState } from "react"
import Link from "next/link"
import * as DropdownMenu from "@radix-ui/react-dropdown-menu"
import { differenceInCalendarDays, format, isSameYear, isValid, parseISO } from "date-fns"
import {
  CalendarArrowUp, CalendarDays, CalendarPlus, Check, Circle, Edit2, Ellipsis, Flag, ListChecks,
  NotebookText, Play, Timer, Trash2,
} from "lucide-react"
import { useTranslations as useIntl } from "next-intl"
import { HelpTooltip } from "@/components/ui/tooltip"
import { Button } from "@/components/habits/ui/button"
import { LinkifiedText } from "@/components/habits/ui/linkified-text"
import { useDateLocale, useTranslations } from "@/components/i18n/locale-provider"
import type { Project, Todo } from "@/lib/habits/types"
import { todoDeadline, undatedDays } from "@/lib/habits/todo-view"
import { formatMessage, plural } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"
import { useFocusTimer } from "./pomodoro-card"
import { ProjectName } from "./project-name"
import { priorityColor, priorityLabel } from "./todo-meta"

function TodoDate({ todo, today }: { todo: Todo; today: Date }) {
  const t = useTranslations().habits.app.todoList
  const locale = useDateLocale()
  const dateLabel = (date: Date) => format(date, isSameYear(date, today) ? t.shortDateFormat : t.longDateFormat, { locale })
  const dueDate = todoDeadline(todo)
  const deadline = dueDate ? formatMessage(t.expectedBy, { date: format(dueDate, t.longDateFormat, { locale }) }) : undefined

  if (todo.status === "completed") {
    const finished = todo.completedAt && parseISO(todo.completedAt)
    if (!finished || !isValid(finished)) return <span>{t.completed}</span>
    const days = dueDate ? differenceInCalendarDays(finished, dueDate) : null
    return (
      <HelpTooltip label={deadline}>
        <span>
          {formatMessage(t.completedOn, { date: dateLabel(finished) })}
          {days !== null && <span className="ml-2">{days === 0 ? t.onTime : days > 0 ? plural(t.daysLate, days) : plural(t.daysEarly, -days)}</span>}
        </span>
      </HelpTooltip>
    )
  }

  const created = parseISO(todo.createdAt)
  const age = differenceInCalendarDays(today, created)
  const added = isValid(created) && (age === 0 ? t.addedToday : age === 1 ? t.addedYesterday : formatMessage(t.addedOn, { date: dateLabel(created) }))
  if (!dueDate) return <span>{added}</span>

  const days = differenceInCalendarDays(dueDate, today)
  const date = days < 0 ? plural(t.overdue, -days) : days === 0 ? t.today : days === 1 ? t.tomorrow : dateLabel(dueDate)
  return (
    <>
      <HelpTooltip label={deadline}>
        <span className={cn("inline-flex items-center gap-1 font-medium", days < 0 ? "text-rose-400" : days === 0 && "text-exercise")}>
          <CalendarDays className="size-3.5" aria-hidden />
          {date}{todo.dueTime && days >= 0 && ` · ${todo.dueTime}`}
        </span>
      </HelpTooltip>
      {age >= undatedDays && days >= 0 && <span>{added}</span>}
    </>
  )
}

interface TodoRowProps {
  todo: Todo
  today: Date
  older: boolean
  project?: Project
  onToggleComplete: () => void
  onChangeProgress: () => void
  onMoveToToday: () => void
  onEdit: (todo: Todo) => void
  onDelete: (todo: Todo) => void
  onSchedule?: (todo: Todo) => void
}

const menuItem = "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-sm outline-none data-[highlighted]:bg-secondary sm:min-h-9 [&_svg]:size-4"

function TodoActions({ todo, older, onChangeProgress, onMoveToToday, onEdit, onDelete, onSchedule }: TodoRowProps) {
  const t = useTranslations().habits.app.todoList
  const planner = useIntl("planner")
  const focus = useFocusTimer()
  const completed = todo.status === "completed"
  const started = todo.status === "in_progress"
  const PrimaryIcon = older ? CalendarArrowUp : started ? Timer : Play
  const primaryLabel = older ? t.moveToday : started ? planner("focus") : t.start
  // Let the menu return focus to its trigger before opening a modal.
  const afterClose = (action: () => void) => () => window.setTimeout(action, 0)

  return (
    <div className="flex shrink-0 items-center text-muted-foreground">
      {!completed && (
        <HelpTooltip label={primaryLabel}>
          <Button size="sm" variant="ghost" aria-label={`${primaryLabel}: ${todo.title}`}
            className={cn("h-9 min-w-9 px-0 text-xs sm:px-2", started && "text-work", older && "mx-1 h-8 bg-work/10 px-2 text-work")}
            onClick={older ? onMoveToToday : started ? () => focus(todo.id) : onChangeProgress}>
            <PrimaryIcon aria-hidden className={cn("size-4 sm:size-3.5", older && "hidden sm:inline")} />
            <span className={cn(!older && "hidden sm:inline")}>{older ? t.today : started ? t.focus : t.start}</span>
          </Button>
        </HelpTooltip>
      )}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button variant="ghost" size="icon" aria-label={formatMessage(t.actions, { title: todo.title })}><Ellipsis aria-hidden /></Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" collisionPadding={10} sideOffset={4} className="lb-dropdown z-50 min-w-48 p-1">
            {!completed && (started || older) && (
              <DropdownMenu.Item className={menuItem} onSelect={onChangeProgress}>
                {started ? <Circle /> : <Play />}{started ? t.resetProgress : t.start}
              </DropdownMenu.Item>
            )}
            {!completed && (!started || older) && (
              <DropdownMenu.Item className={menuItem} onSelect={() => focus(todo.id)}><Timer />{planner("focus")}</DropdownMenu.Item>
            )}
            {!completed && onSchedule && <DropdownMenu.Item className={menuItem} onSelect={afterClose(() => onSchedule(todo))}>
              <CalendarPlus />{t.scheduleDialog.title}
            </DropdownMenu.Item>}
            <DropdownMenu.Item className={menuItem} onSelect={afterClose(() => onEdit(todo))}><Edit2 />{t.edit}</DropdownMenu.Item>
            <DropdownMenu.Separator className="my-1 h-px bg-border" />
            <DropdownMenu.Item className={cn(menuItem, "text-rose-400")} onSelect={afterClose(() => onDelete(todo))}><Trash2 />{t.delete}</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  )
}

function normalizeText(value?: string) {
  return value?.trim().replace(/\s+/g, " ") ?? ""
}

export function TodoRow(props: TodoRowProps) {
  const { todo, project, today, onEdit, onToggleComplete } = props
  const t = useTranslations().habits.app.todoList
  const [expanded, setExpanded] = useState(false)
  const completed = todo.status === "completed"
  const started = todo.status === "in_progress"
  const subtasks = todo.subtasks ?? []
  const notes = normalizeText(todo.notes) !== normalizeText(todo.description) ? todo.notes : undefined
  const hasDetails = Boolean(todo.description || notes || todo.tags?.length || todo.canTopolinoHelp)
  const priority = priorityLabel(todo.priority, t)
  const completeLabel = completed ? t.markActive : t.markComplete

  return (
    <li className="px-2 py-2.5 transition-colors hover:bg-muted/30 sm:px-3">
      <div className="flex items-center gap-1 sm:gap-2">
        <HelpTooltip label={completeLabel}>
          <button type="button" onClick={onToggleComplete} aria-pressed={completed} aria-label={`${completeLabel}: ${todo.title}`}
            className="group grid size-9 shrink-0 place-items-center self-start rounded-full">
            <span className={cn("grid size-5 place-items-center rounded-full border-[1.5px] transition-colors group-hover:border-nutrition",
              started ? "border-work bg-work/10" : completed ? "border-nutrition bg-nutrition text-success-foreground" : "border-muted-foreground/70")}>
              {started && <span className="size-2 rounded-full bg-work group-hover:hidden" />}
              <Check aria-hidden className={cn("size-3.5", !completed && "hidden text-nutrition group-hover:block")} />
            </span>
          </button>
        </HelpTooltip>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1.5">
            <button type="button" className={cn("min-w-0 text-left text-sm font-medium leading-5 [overflow-wrap:anywhere] hover:text-work sm:text-[15px]", completed && "text-muted-foreground line-through")}
              onClick={() => onEdit(todo)} title={t.edit}>{todo.title}</button>
            {!completed && todo.priority !== 3 && (
              <HelpTooltip label={priority}>
                <span aria-label={priority} role="img" className={cn("mt-1 shrink-0", priorityColor(todo.priority))}>
                  <Flag className={cn("size-3", todo.priority >= 4 && "fill-current")} aria-hidden />
                </span>
              </HelpTooltip>
            )}
            {hasDetails && <button type="button" aria-label={formatMessage(t.details, { title: todo.title })} aria-expanded={expanded}
              onClick={() => setExpanded(value => !value)} className="-my-0.5 grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent aria-expanded:text-work">
              <NotebookText className="size-3.5" aria-hidden />
            </button>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:gap-x-3">
            <TodoDate todo={todo} today={today} />
            {project && <ProjectName project={project} />}
            {todo.challengeId && <Link className="text-work hover:underline" href={`/challenges/${encodeURIComponent(todo.challengeId)}`}>{formatMessage(t.challengeDay, { day: todo.challengeDay ?? 1 })}</Link>}
            {!completed && subtasks.length > 0 && (
              <span className="flex items-center gap-1"><ListChecks className="size-3.5" aria-hidden />
                {formatMessage(t.subtasksProgress, { done: subtasks.filter(s => s.completed).length, total: subtasks.length })}
              </span>
            )}
            {!completed && todo.estimatedMinutes ? <span>{formatMessage(t.estimate, { minutes: todo.estimatedMinutes })}</span> : null}
          </div>
        </div>
        <TodoActions {...props} />
      </div>
      {expanded && <div className="mt-2 mr-2 ml-10 space-y-1 whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere] sm:ml-11">
        {todo.description && <LinkifiedText className="block" text={todo.description} />}
        {notes && <LinkifiedText className="block" text={notes} />}
        {Boolean(todo.tags?.length || todo.canTopolinoHelp) && <div className="flex flex-wrap gap-2 text-xs text-work">
          {todo.canTopolinoHelp && <span>{t.topolino}</span>}
          {todo.tags?.map(tag => <span key={tag}>#{tag}</span>)}
        </div>}
      </div>}
    </li>
  )
}
