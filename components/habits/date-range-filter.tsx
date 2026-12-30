"use client"

import { HelpTooltip } from "@/components/ui/tooltip"
import { useState } from "react"
import { Calendar } from "@/components/habits/ui/calendar"
import {
  differenceInCalendarDays,
  isSameDay,
  startOfDay,
  startOfMonth,
  startOfYear,
  subDays,
} from "date-fns"
import { CalendarRange, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react"

import { Button } from "@/components/habits/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/habits/ui/popover"
import { cn } from "@/lib/utils"
import { useLocale, useTranslations } from "@/components/i18n/locale-provider"
import { plural } from "@/lib/i18n-format"

/**
 * Period picker for the stats view. Replaces the old "Last 7 days / Last 30
 * days" pair plus its opaque `periodOffset` counter with an explicit
 * start–end range: presets for the common cases, a calendar for anything else,
 * and arrows that step by the length of whatever range is currently selected.
 */

export interface DateRange {
  start: Date
  end: Date
  /** Disambiguates e.g. This month and Last 7 days on the seventh. */
  preset?: PresetKey
}

export type PresetKey = "7d" | "30d" | "90d" | "month" | "year"

/** Labels live in translations (`dateRangeFilter.presets`), keyed by `key`. */
const PRESETS: Array<{ key: PresetKey; resolve: (today: Date) => DateRange }> = [
  { key: "7d", resolve: (t) => ({ start: subDays(t, 6), end: t }) },
  { key: "30d", resolve: (t) => ({ start: subDays(t, 29), end: t }) },
  { key: "90d", resolve: (t) => ({ start: subDays(t, 89), end: t }) },
  { key: "month", resolve: (t) => ({ start: startOfMonth(t), end: t }) },
  { key: "year", resolve: (t) => ({ start: startOfYear(t), end: t }) },
]

/** The default period, used on first load and by the reset button. */
export function defaultRange(today: Date = new Date()): DateRange {
  const end = startOfDay(today)
  return { start: subDays(end, 6), end }
}

/** Which preset, if any, the given range currently matches. */
function matchingPreset(range: DateRange, today: Date): PresetKey | null {
  let match: PresetKey | null = null
  for (const preset of PRESETS) {
    const candidate = preset.resolve(today)
    if (isSameDay(candidate.start, range.start) && isSameDay(candidate.end, range.end)) {
      if (range.preset === preset.key) return preset.key
      match ??= preset.key
    }
  }
  return match
}

export function rangeLength(range: DateRange): number {
  return differenceInCalendarDays(range.end, range.start) + 1
}

interface DateRangeFilterProps {
  value: DateRange
  onChange: (range: DateRange) => void
  /** Extra content rendered on the left of the bar, e.g. a title. */
  label?: React.ReactNode
  className?: string
  /** First day of the week in the picker (preferences.weekStartsOn). */
  weekStartsOn?: 0 | 1
}

export function DateRangeFilter({ value, onChange, label, className, weekStartsOn = 1 }: DateRangeFilterProps) {
  const t = useTranslations().habits.app.dateRangeFilter
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<Date>()
  const today = startOfDay(new Date())

  const active = matchingPreset(value, today)
  const length = rangeLength(value)
  const isDefault = active === "7d"

  /** Step a whole window back or forward, clamped so the end never passes today. */
  const shift = (direction: -1 | 1) => {
    const delta = length * direction
    const nextEnd = subDays(value.end, -delta)
    if (nextEnd > today) return
    onChange({ start: subDays(value.start, -delta), end: nextEnd })
  }

  const rangeLabel = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" })
    .formatRange(value.start, value.end)

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1 rounded-xl border bg-card/60 p-2 sm:gap-2 sm:px-3",
        className
      )}
    >
      {label}

      <div className="flex w-full items-center gap-1 rounded-lg bg-muted/50 p-0.5 lg:mr-auto lg:w-auto">
        {PRESETS.map((preset) => (
          <button
            key={preset.key}
            type="button"
            onClick={() => onChange({ ...preset.resolve(today), preset: preset.key })}
            aria-label={t.presets[preset.key]}
            aria-pressed={active === preset.key}
            className={cn(
              "min-h-9 flex-1 whitespace-nowrap rounded-md px-1 text-[13px] font-medium transition-colors sm:px-3 sm:text-sm",
              active === preset.key
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            )}
          >
            <span className="sm:hidden">{t.shortPresets[preset.key]}</span>
            <span className="hidden sm:inline">{t.presets[preset.key]}</span>
          </button>
        ))}
      </div>

      <Popover open={open} onOpenChange={next => { setAnchor(undefined); setOpen(next) }}>
        <HelpTooltip label={t.pickPeriod}>
          <PopoverTrigger asChild>
            <Button size="sm" aria-label={`${t.pickPeriod}: ${rangeLabel}`} variant={active === null ? "default" : "outline"}
              className="h-9 min-w-0 flex-1 justify-start gap-1.5 px-2 text-xs sm:text-sm lg:flex-none">
              <CalendarRange className="h-3.5 w-3.5" />
              <span className="whitespace-normal text-balance text-left leading-4">{rangeLabel}</span>
            </Button>
          </PopoverTrigger>
        </HelpTooltip>
        <PopoverContent align="end" className="w-auto p-3">
          <p className="mb-2 text-xs text-muted-foreground">
            {t.pickHint}
          </p>
          <Calendar
            mode="range"
            selected={anchor ? { from: anchor } : { from: value.start, to: value.end }}
            onSelect={(_, date) => {
              const day = startOfDay(date)
              if (!anchor) {
                setAnchor(day)
                return
              }
              onChange(day < anchor ? { start: day, end: anchor } : { start: anchor, end: day })
              setOpen(false)
            }}
            defaultMonth={value.start}
            disabled={{ after: today }}
            weekStartsOn={weekStartsOn}
          />
        </PopoverContent>
      </Popover>

      <div className="flex items-center gap-0.5">
        <HelpTooltip label={plural(t.previousDays, length)}><Button
          onClick={() => shift(-1)}
          aria-label={plural(t.previousDays, length)}
          size="sm"
          variant="ghost"
          className="h-8 w-8 p-0"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button></HelpTooltip>
        <HelpTooltip label={plural(t.nextDays, length)}><Button
          onClick={() => shift(1)}
          aria-label={plural(t.nextDays, length)}
          size="sm"
          variant="ghost"
          className="h-8 w-8 p-0"
          disabled={subDays(today, length) < value.end}
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button></HelpTooltip>
        <HelpTooltip label={t.backToDefault}><Button
          onClick={() => onChange(defaultRange(today))}
          aria-label={t.backToDefault}
          size="sm"
          variant="ghost"
          className="h-8 w-8 p-0"
          disabled={isDefault}
        >
          <RotateCcw className="h-3 w-3" />
        </Button></HelpTooltip>
      </div>
    </div>
  )
}
