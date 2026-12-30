"use client"

import { useMemo } from "react"
import { eachDayOfInterval, subDays } from "date-fns"
import { Clock, FileText } from "lucide-react"

import type { DateRange } from "@/components/habits/date-range-filter"
import { HabitSummary } from "@/components/habits/habit-summary"
import { NumericHabitChart } from "@/components/habits/numeric-habit-chart"
import { useLocale, useTranslations } from "@/components/i18n/locale-provider"
import { habitPeriodData, habitRate, habitRateRows } from "@/lib/habits/habit-statistics"
import type { WeekStart } from "@/lib/habits/habit-utils"
import type { Habit, HabitCompletion } from "@/lib/habits/types"
import { formatMessage, plural } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"

interface HabitDetailsProps {
  habits: Habit[]
  completions: HabitCompletion[]
  range: DateRange
  weekStartsOn: WeekStart
  habitId: string | null
  onSelect: (id: string) => void
}

export function HabitDetails({ habits, completions, range, weekStartsOn, habitId, onSelect }: HabitDetailsProps) {
  const t = useTranslations().habits.app.habitStatistics
  const locale = useLocale()
  const days = useMemo(() => eachDayOfInterval(range), [range])
  const rows = useMemo(() => habitRateRows(habits, completions, days, weekStartsOn), [habits, completions, days, weekStartsOn])

  const numeric = rows.filter(({ habit }) => habit.dataEntry?.enabled && habit.dataEntry.fields.some(field => field.type === "number"))
  const selected = rows.find(row => row.habit.id === habitId)
    ?? numeric.find(row => row.rate !== null) ?? numeric[0] ?? rows.find(row => row.rate !== null) ?? rows[0]
  if (!selected) return <p className="rounded-xl border bg-card p-8 text-center text-muted-foreground">{t.noHabits}</p>

  const { habit, rate } = selected
  const stats = habitPeriodData(habit, completions, days, weekStartsOn, new Date())
  const previous = habitRate(habit, completions, days.length, subDays(range.start, 1), weekStartsOn)
  const change = previous === null || rate === null ? null : rate - previous
  const difference = stats.time?.difference
  const scheduleDelta = difference === undefined ? null : difference === 0 ? t.onTime : formatMessage(
    difference > 0 ? t.later : t.earlier,
    { duration: new Intl.NumberFormat(locale, { style: "unit", unit: "minute" }).format(Math.abs(difference)) },
  )

  return (
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(15rem,24%)_minmax(0,1fr)] lg:gap-5">
      <HabitSummary rows={rows} selected={habit} onSelect={onSelect} />
      <section aria-label={habit.name} className="min-w-0 space-y-3 sm:space-y-4">
        <h2 className="hidden text-xl font-semibold tracking-tight [overflow-wrap:anywhere] lg:block">{habit.name}</h2>
        {stats.numericStats.map(data => (
          <NumericHabitChart key={`${habit.id}:${data.field.id}`} stats={data} color={habit.color} />
        ))}
        {stats.scheduled === 0 ? (
          <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">{t.noScheduledDays}</p>
        ) : (
          <div className="space-y-5 rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">{t.checkIns}</h3>
              {change !== null && (
                <span className={cn("text-xs sm:text-sm", change > 5 ? "text-success" : change < -5 ? "text-exercise" : "text-muted-foreground")}>
                  {change > 5 ? t.improving : change < -5 ? t.declining : t.stable}
                  {change !== 0 && ` · ${formatMessage(t.rateChange, { change: change > 0 ? `+${change}` : change, days: days.length })}`}
                </span>
              )}
            </div>
            <dl className="flex flex-wrap justify-between gap-3 text-xs tabular-nums sm:grid sm:grid-cols-3 sm:text-sm">
              {[
                { label: t.successRate, value: rate === null ? "—" : `${rate}%` },
                { label: t.completions, value: stats.completed.length },
                ...(habit.dataEntry?.enabled ? [{ label: t.withData, value: stats.daysWithData }] : []),
              ].map(({ label, value }) => (
                <div key={label} className="flex flex-col-reverse gap-0.5">
                  <dt className="text-foreground/70">{label}</dt>
                  <dd className="text-xl font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="space-y-3 border-t pt-4">
              <h4 className="text-sm font-medium">{t.dayOfWeekPerformance}</h4>
              <dl className="grid grid-cols-7 gap-1 text-center text-[11px] tabular-nums sm:gap-3 sm:text-sm">
                {stats.weekdays.map(({ day, scheduled, done }) => {
                  const percent = scheduled ? Math.round(100 * done / scheduled) : 0
                  return (
                    <div key={day} className="space-y-1.5">
                      <dt className="text-foreground/70">{t.weekdaysShort[day]}</dt>
                      <dd className="font-medium">{scheduled ? `${percent}%` : "—"}</dd>
                      <div className="h-1 overflow-hidden rounded-full bg-border">
                        <div className="h-full rounded-full bg-work" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  )
                })}
              </dl>
            </div>
            {stats.time && (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground/75">
                <Clock aria-hidden className="size-4" />{t.averageCompletedAt}
                <strong className="text-foreground">{new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(new Date(2000, 0, 1, 0, stats.time.average))}</strong>
                {scheduleDelta && <span>({scheduleDelta})</span>}
              </p>
            )}
            {stats.textEntries > 0 && (
              <p className="flex items-center gap-2 text-sm"><FileText className="size-4" aria-hidden />{plural(t.textEntries, stats.textEntries)}</p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
