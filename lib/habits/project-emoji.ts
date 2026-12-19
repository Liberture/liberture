import emojiRegex from "emoji-regex"
import type { Project, ProjectDetails } from "./types"

// An emoji can include several code points (flags, skin tones, ZWJ sequences).
// A redundant presentation selector from a phone keyboard is harmless.
const singleEmoji = new RegExp(`^(?:${emojiRegex().source})\\uFE0F?$`)

export function validProjectEmoji(value: unknown): boolean {
  return value === undefined || (typeof value === "string" && (!value.trim() || singleEmoji.test(value.trim())))
}

// Older clients used names such as “🐄 Farm”. Keep the label and id intact,
// but let the same emoji control replace or clear that prefix.
export function withProjectEmoji<T extends ProjectDetails>(project: T): T {
  if (project.emoji) return project
  const prefix = /^(\S+)\s+(.+)$/u.exec(project.name)
  if (!prefix || !singleEmoji.test(prefix[1]) || !prefix[2].trim()) return project
  return { ...project, emoji: prefix[1], name: prefix[2].trim() }
}

export function projectLabel(project: Project) {
  return project.emoji ? `${project.emoji} ${project.name}` : project.name
}
