"use client"

import { HelpTooltip } from "@/components/ui/tooltip"
import { useId, useState } from "react"
import { Edit2, Folder, FolderPlus, ListTodo, Trash2 } from "lucide-react"
import { FieldOption, FieldSelect } from "@/components/ui/select"
import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { notify } from "@/components/habits/ui/toast"
import { ConfirmDialog } from "@/components/habits/todos/confirm-dialog"
import { ProjectEmojiField } from "./project-emoji-field"
import { ProjectName } from "./project-name"
import { validProjectEmoji } from "@/lib/habits/project-emoji"
import type { AddProject, ProjectDetails } from "@/lib/habits/types"
import type { ProjectFilter } from "@/lib/habits/todo-view"
import { cn } from "@/lib/utils"
import { useTranslations } from "@/components/i18n/locale-provider"
import { formatMessage } from "@/lib/i18n-format"

/** A single picker on small screens, a scrollable project list on desktop. */
export function ProjectSidebar({
  filters,
  selectedProjectId,
  onSelectProject,
  onAddProject,
  onUpdateProject,
  onDeleteProject,
}: {
  filters: ProjectFilter[]
  selectedProjectId: string
  onSelectProject: (id: string) => void
  onAddProject: AddProject
  onUpdateProject?: (id: string, updates: ProjectDetails) => void
  onDeleteProject?: (id: string) => void
}) {
  const t = useTranslations().habits.app.todoList
  const id = useId()
  const [draft, setDraft] = useState<(ProjectDetails & { id?: string }) | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const editing = draft?.id ? filters.find(filter => filter.id === draft.id)?.project : undefined
  const selection = filters.find(filter => filter.id === selectedProjectId)
  const selectedProject = selection?.project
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
    <aside className="min-w-0 lg:sticky lg:top-0 lg:col-start-1 lg:row-start-1 lg:rounded-xl lg:border lg:bg-card lg:p-2 lg:shadow-sm">
      <div className="flex items-center gap-1.5 lg:mb-2 lg:justify-between lg:px-2 lg:pt-1">
        <h2 className="hidden font-semibold lg:block">{t.projectFilters}</h2>
        <FieldSelect className="flex-1 lg:hidden" aria-label={t.projectFilters} value={selectedProjectId} onValueChange={onSelectProject}
          displayValue={selectedProject ? <ProjectName project={selectedProject} /> : selectedProjectId === "all" ? t.projectFilters : selection?.name}>
          {filters.map(filter => (
            <FieldOption key={filter.id} value={filter.id} textValue={filter.name}>
              {filter.project ? <ProjectName project={filter.project} /> : filter.name} · {filter.count}
            </FieldOption>
          ))}
        </FieldSelect>
        {selectedProject && (onUpdateProject || onDeleteProject) && (
          <Button variant="outline" size="icon" className="size-10 bg-card lg:hidden" onClick={() => setDraft(selectedProject)}
            aria-label={formatMessage(t.editProject, { name: selectedProject.name })}><Edit2 /></Button>
        )}
        <HelpTooltip label={t.newProject}>
          <Button size="icon" variant="ghost" onClick={() => setDraft({ name: "" })} aria-label={t.newProject}
            className="size-10 border bg-card text-muted-foreground lg:size-8 lg:border-0"><FolderPlus className="size-[18px]" /></Button>
        </HelpTooltip>
      </div>

      <div
        role="list"
        aria-label={t.projectFilters}
        className="custom-scrollbar hidden max-h-[calc(100dvh-13rem)] space-y-0.5 overflow-y-auto overscroll-contain lg:block"
      >
        {filters.map((filter) => {
          const { project } = filter
          const selected = selectedProjectId === filter.id
          return (
            <div key={filter.id} role="listitem" className={cn("group flex min-w-0 items-center rounded-lg transition-colors", selected ? "bg-work/15" : "hover:bg-muted")}>
              <button
                type="button"
                aria-pressed={selected}
                title={filter.name}
                onClick={() => onSelectProject(filter.id)}
                className={cn(
                  "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg py-2 pl-2 pr-1 text-left text-sm focus-visible:-outline-offset-2",
                  !project && "pr-9",
                  selected ? "font-semibold text-work" : !filter.count && "text-muted-foreground",
                )}
              >
                {project ? <ProjectName project={project} /> : (
                  <span className="flex min-w-0 items-center gap-2">
                    {filter.id === "all" ? <ListTodo className="size-4 shrink-0" aria-hidden /> : <Folder className="size-4 shrink-0" aria-hidden />}
                    <span className="truncate">{filter.name}</span>
                  </span>
                )}
                <span className="text-xs tabular-nums text-muted-foreground">{filter.count}</span>
              </button>
              {project && (onUpdateProject || onDeleteProject) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDraft(project)}
                  className={cn("size-8 shrink-0 p-0 text-muted-foreground", !selected && "[@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100")}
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
