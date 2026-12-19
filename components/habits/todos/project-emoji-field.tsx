import { useId } from "react"
import { X } from "lucide-react"
import { useTranslations } from "@/components/i18n/locale-provider"
import { validProjectEmoji } from "@/lib/habits/project-emoji"
import { cn } from "@/lib/utils"

const suggestions = ["🐄", "💻", "🚀", "💼", "🏠", "🛒", "💰", "📚", "🌱", "💪", "🎨", "✈️"]

export function ProjectEmojiField({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const t = useTranslations().habits.app.todoList
  const id = useId()
  const invalid = !validProjectEmoji(value)

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-semibold text-foreground/80">{t.projectEmoji}</label>
      <div className="relative">
        <input
          id={id}
          value={value}
          placeholder={t.projectEmojiHint}
          autoComplete="off"
          onFocus={event => event.target.select()}
          onChange={event => onChange(event.target.value.trim())}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-error` : undefined}
          className={cn("h-11 w-full rounded-xl border bg-background pl-3 pr-11 text-xl placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20", invalid ? "border-destructive" : "border-border")}
        />
        {value && (
          <button type="button" aria-label={t.removeProjectEmoji} onClick={() => onChange("")}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        )}
      </div>
      {invalid && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{t.projectEmojiInvalid}</p>}
      <div className="grid grid-cols-6 gap-1" role="group" aria-label={t.projectEmoji}>
        {suggestions.map(emoji => (
          <button key={emoji} type="button" aria-pressed={emoji === value} onClick={() => onChange(emoji)}
            className="h-10 rounded-lg border border-transparent text-xl hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/15">
            {emoji}
          </button>
        ))}
      </div>
    </div>
  )
}
