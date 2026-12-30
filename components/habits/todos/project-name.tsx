import { Folder } from "lucide-react"
import { projectLabel } from "@/lib/habits/project-emoji"
import type { Project } from "@/lib/habits/types"

/** The emoji is part of the label. Only use a dot or folder in its absence. */
export function ProjectName({ project }: { project: Project }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle" title={project.name}>
      {!project.emoji && (project.color ? (
        <span className="mx-0.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: project.color }} />
      ) : (
        <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      ))}
      <span className="truncate">{projectLabel(project)}</span>
    </span>
  )
}
