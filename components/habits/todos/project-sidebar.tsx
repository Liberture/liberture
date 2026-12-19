"use client"

import { HelpTooltip } from "@/components/ui/tooltip"
import { useId, useState } from "react"
import { Edit2, FolderPlus, Plus, Trash2 } from "lucide-react"
import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { notify } from "@/components/habits/ui/toast"
import { ConfirmDialog } from "@/components/habits/todos/confirm-dialog"
import { ProjectEmojiField } from "./project-emoji-field"
import { validProjectEmoji } from "@/lib/habits/project-emoji"
import type { AddProject, Project, ProjectDetails } from "@/lib/habits/types"
import { cn } from "@/lib/utils"
import { useTranslations } from "@/components/i18n/locale-provider"
import { formatMessage } from "@/lib/i18n-format"

export type ProjectFilter = { id: string; name: string; count: number }

/** Project filter chips (a horizontal scroller on phones), project editing and creation. */
export function ProjectSidebar({
  projects,
  filters,
  selectedProjectId,
  onSelectProject,
  openCount,
  onNewTodo,
  onAddProject,
  onUpdateProject,
  onDeleteProject,
}: {
  projects: Project[]
  filters: ProjectFilter[]
  selectedProjectId: string
  onSelectProject: (id: string) => void
  openCount: number
  onNewTodo: () => void
  onAddProject: AddProject
  onUpdateProject?: (id: string, updates: ProjectDetails) => void
  onDeleteProject?: (id: string) => void
}) {
  const t = useTranslations().habits.app.todoList
  const id = useId()
  const [draft, setDraft] = useState<(ProjectDetails & { id?: string }) | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const editing = projects.find(project => project.id === draft?.id)
  const name = draft?.name.trim() ?? ""
  const dirty = Boolean(draft && (draft.name !== (editing?.name ?? "") || draft.color !== editing?.color || draft.emoji !== editing?.emoji))
  const canSave = name && validProjectEmoji(draft?.emoji) && (!draft?.id || (editing && onUpdateProject))

  const saveProject = () => {
    if (!draft || !canSave) return
    const appearance = { emoji: draft.emoji, color: draft.color }
    if (draft.id) {
      onUpdateProject?.(draft.id, { name, ...appearance })
    } else {
      const project = onAddProject(name, appearance)
      onSelectProject(project.id)
      notify.success(formatMessage(t.projectCreated, { name }))
    }
    setDraft(null)
  }

  return (
    <aside className="min-w-0 rounded-lg border border-border bg-card p-3 shadow-sm md:col-start-1 md:row-start-2 lg:row-start-1">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">{t.title}</h2>
          <p className="text-xs text-muted-foreground">{formatMessage(t.openCount, { count: openCount })}</p>
        </div>
        <Button size="sm" onClick={onNewTodo} className="h-9 gap-1" aria-label={t.addTodo}>
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">{t.addTodo}</span>
        </Button>
      </div>

      <Button
        variant="outline"
        size="sm"
        onClick={() => setDraft({ name: "" })}
        className="mb-3 h-9 w-full gap-2"
      >
        <FolderPlus className="h-4 w-4" />
        {t.newProject}
      </Button>

      {/* data-no-swipe: horizontal scrolling here must not flip the tracker view. */}
      <div
        data-no-swipe
        role="list"
        aria-label={t.projectFilters}
        className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-1 lg:overflow-visible lg:pb-0"
      >
        {filters.map((filter) => {
          const project = projects.find((item) => item.id === filter.id)
          const selected = selectedProjectId === filter.id
          return (
            <div key={filter.id} role="listitem" className="flex min-w-max items-center gap-1 lg:min-w-0">
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectProject(filter.id)}
                className={cn(
                  "flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors lg:w-full",
                  selected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {project?.color && !project.emoji && (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: project.color }} />
                  )}
                  <span className="truncate">{filter.name}</span>
                </span>
                <span className="rounded-full bg-background/70 px-2 py-0.5 text-xs text-muted-foreground">{filter.count}</span>
              </button>
              {project && (onUpdateProject || onDeleteProject) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDraft(project)}
                  className="h-8 w-8 shrink-0 p-0 text-muted-foreground"
                  aria-label={formatMessage(t.editProject, { name: project.name })}
                >
                  <Edit2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )
        })}
      </div>

      {draft && <AppDialog
        open={!confirmDelete}
        onClose={() => setDraft(null)}
        title={editing ? formatMessage(t.editProject, { name: editing.name }) : t.newProjectTitle}
        size="sm"
        dirty={dirty}
        footer={
          <>
            {editing && onDeleteProject && (
              <HelpTooltip label={t.deleteProject}>
                <Button type="button" variant="ghost" className="mr-auto text-destructive" aria-label={t.deleteProject} onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="size-4" />
                </Button>
              </HelpTooltip>
            )}
            <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
              {t.cancel}
            </Button>
            <Button type="submit" form={`${id}-project`} disabled={!canSave}>
              {editing ? t.saveProject : t.create}
            </Button>
          </>
        }
      >
        <form
          id={`${id}-project`}
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            saveProject()
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label htmlFor={`${id}-name`} className="text-sm font-semibold text-foreground/80">{t.projectName}</label>
            <div className="flex gap-2">
              <input id={`${id}-name`} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })}
                data-autofocus required className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
              {!draft.emoji && (
                <input
                  type="color"
                  value={draft.color || "#64748b"}
                  aria-label={t.projectColor}
                  onChange={event => setDraft({ ...draft, color: event.target.value })}
                  className="size-11 shrink-0 cursor-pointer rounded-xl border border-border bg-background p-1"
                />
              )}
            </div>
          </div>
          <ProjectEmojiField value={draft.emoji ?? ""} onChange={emoji => setDraft({ ...draft, emoji: emoji || undefined })} />
        </form>
      </AppDialog>}

      {onDeleteProject && editing && (
        <ConfirmDialog
          open={confirmDelete}
          title={t.deleteProjectTitle}
          body={formatMessage(t.deleteProjectBody, { name: editing.name })}
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => {
            onDeleteProject(editing.id)
            if (selectedProjectId === editing.id) onSelectProject("all")
            setDraft(null)
            notify.success(formatMessage(t.projectDeleted, { name: editing.name }))
          }}
        />
      )}
    </aside>
  )
}
