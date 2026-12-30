"use client"

import { memo } from "react"
import { differenceInCalendarDays, eachDayOfInterval, endOfWeek, format, startOfWeek, subDays, subWeeks } from "date-fns"
import { Activity, Flame, ListChecks, Percent } from "lucide-react"
import {
  BarChart, Bar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from "recharts"

import type { DateRange } from "@/components/habits/date-range-filter"
import { NumericHabitChart } from "@/components/habits/numeric-habit-chart"
import { useDateLocale, useTranslations } from "@/components/i18n/locale-provider"
import { HelpTooltip, tooltipSurface } from "@/components/ui/tooltip"
import { averageHabitRate, habitOverview, numericFieldStats } from "@/lib/habits/habit-statistics"
import { calculateStreak, calculateSuccessCounts, type WeekStart } from "@/lib/habits/habit-utils"
import { PILLAR_HEX, PILLAR_IDS, pillarForHabit } from "@/lib/habits/pillars"
import type { Habit, HabitCompletion } from "@/lib/habits/types"
import { formatMessage, plural } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"

interface HabitStatisticsProps {
  habits: Habit[]
  completions: HabitCompletion[]
  range: DateRange
  weekStartsOn: WeekStart
}

const panel = "min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5"
const tick = { fontSize: 12, fill: "var(--muted-foreground)" }

export const HabitStatistics = memo(function HabitStatistics({ habits, completions, range, weekStartsOn }: HabitStatisticsProps) {
  const t = useTranslations().habits.app.habitStatistics
  const dateLocale = useDateLocale()
  const days = eachDayOfInterval(range)
  const current = habitOverview(habits, completions, days, weekStartsOn)
  const previous = habitOverview(habits, completions, days.map(day => subDays(day, days.length)), weekStartsOn)
  const { rows, total, averageRate, points, slots } = current
  if (!rows.length) return <p className={panel}>{t.noHabits}</p>

  const topStreak = rows.map(({ habit }) => calculateStreak(habit.id, completions, habit.streakData, habit, new Date(), weekStartsOn))
    .sort((a, b) => b.current - a.current)[0]
  const cards = [
    { icon: ListChecks, label: t.totalCompletions, value: total, change: previous.points.length ? total - previous.total : undefined },
    { icon: Percent, label: t.averageRate, value: averageRate === null ? "—" : `${averageRate}%`, percent: true,
      change: averageRate !== null && previous.averageRate !== null ? averageRate - previous.averageRate : undefined },
    { icon: Flame, label: t.bestActiveStreak,
      value: topStreak.unit === "weeks" ? formatMessage(t.streakWeeksShort, { count: topStreak.current }) : topStreak.current,
      hint: plural(topStreak.unit === "weeks" ? t.streakWeeks : t.streakDays, topStreak.current) },
    { icon: Activity, label: t.activeHabits, value: rows.length },
  ]

  const pillars = PILLAR_IDS.flatMap(pillar => {
    const group = rows.filter(({ habit }) => pillarForHabit(habit) === pillar)
    const rate = averageHabitRate(group)
    return rate === null ? [] : [{ pillar, count: group.length, rate }]
  })
  const ranked = [...pillars].sort((a, b) => b.rate - a.rate)
  const strongest = ranked[0]
  const weakest = ranked[ranked.length - 1]

  // Include the partial week up to the selected end date. Pool weekly targets
  // and scheduled days in the same way as the tracker success rates.
  const weekOptions = { weekStartsOn }
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = startOfWeek(subWeeks(range.end, 11 - i), weekOptions)
    const end = i === 11 ? range.end : endOfWeek(start, weekOptions)
    const length = differenceInCalendarDays(end, start) + 1
    let done = 0
    let expected = 0
    for (const habit of habits) {
      const counts = calculateSuccessCounts(habit, completions, length, end, weekStartsOn)
      done += counts.done
      expected += counts.expected
    }
    const label = format(start, t.monthDayFormat, { locale: dateLocale })
    return {
      label,
      fullDate: `${label} – ${format(end, t.monthDayYearFormat, { locale: dateLocale })}`,
      rate: expected ? Math.round(done / expected * 100) : null,
    }
  })
  const radar = rows.flatMap(({ habit, rate }) => rate === null ? [] : [{ name: habit.name, rate }])

  return (
    <div className="space-y-4 tabular-nums">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map(({ icon: Icon, label, value, change, percent, hint }) => (
          <div key={label} className="rounded-xl border bg-card p-3 sm:p-4">
            <dt className="flex items-center gap-2 text-sm text-foreground/75"><Icon aria-hidden className="hidden size-4 shrink-0 sm:block" />{label}</dt>
            <HelpTooltip label={hint}><dd className="mt-1 text-2xl font-semibold">{value}</dd></HelpTooltip>
            {change !== undefined && change !== 0 && (
              <dd className={cn("mt-1 text-xs", change > 0 ? "text-success" : "text-exercise")}>
                {percent ? formatMessage(t.rateChange, { change: change > 0 ? `+${change}` : change, days: days.length })
                  : `${change > 0 ? "+" : ""}${change} ${formatMessage(t.vsPrevious, { days: days.length })}`}
              </dd>
            )}
          </div>
        ))}
      </dl>
      {points.length > 0 && (
        <NumericHabitChart stats={numericFieldStats({ id: "completions", type: "number", label: t.completionTrend }, points)} color={PILLAR_HEX.work} />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={panel}>
          <h2 className="font-semibold">{t.pillarBalance}</h2>
          {pillars.map(({ pillar, count, rate }) => (
            <div key={pillar} className="space-y-2 text-sm">
              <div className="flex items-baseline gap-2">
                <span className="font-medium" style={{ color: PILLAR_HEX[pillar] }}>{t.pillars[pillar]}</span>
                <span className="text-xs text-muted-foreground">{plural(t.habitCount, count)}</span>
                <span className="ml-auto font-semibold">{rate}%</span>
              </div>
              <div className="h-2 rounded-full bg-border"><div className="h-full rounded-full" style={{ width: `${rate}%`, backgroundColor: PILLAR_HEX[pillar] }} /></div>
            </div>
          ))}
          {!pillars.length && <p className="text-sm text-muted-foreground">{t.noScheduledDays}</p>}
          {strongest && strongest.rate !== weakest.rate && (
            <p className="text-sm text-muted-foreground">
              {t.strongest} <span className="text-foreground">{pillars.filter(p => p.rate === strongest.rate).map(p => t.pillars[p.pillar]).join(", ")}</span>
              {" · "}{t.needsWork} <span className="text-foreground">{pillars.filter(p => p.rate === weakest.rate).map(p => t.pillars[p.pillar]).join(", ")}</span>
            </p>
          )}
        </section>
        <section className={panel}>
          <h2 className="font-semibold">{t.timeOfDayPerformance}</h2>
          {(["morning", "afternoon", "evening", "anytime"] as const).map(key => {
            const { done, scheduled } = slots[key]
            if (key === "anytime" && !scheduled) return null
            const rate = scheduled ? Math.round(100 * done / scheduled) : 0
            return (
              <div key={key} className="space-y-2 text-sm">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span>{t[key]}</span>
                  {scheduled > 0 && <span className="text-xs text-muted-foreground">{formatMessage(t.completedOf, { completed: done, scheduled })}</span>}
                  <span className="ml-auto font-semibold">{scheduled ? `${rate}%` : "—"}</span>
                </div>
                <div className="h-2 rounded-full bg-border"><div className="h-full rounded-full bg-work" style={{ width: `${rate}%` }} /></div>
              </div>
            )
          })}
        </section>
        <section className={panel}>
          <h2 className="font-semibold">{t.weeklyConsistency}</h2>
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={weeks} margin={{ left: 0, top: 10, right: 5 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" tick={tick} tickLine={false} minTickGap={12} />
              <YAxis tick={tick} width={44} tickLine={false} axisLine={false} tickFormatter={v => `${v}%`} domain={[0, 100]} />
              <Tooltip cursor={{ fill: "var(--muted)" }} content={({ active, payload }) => active && payload?.length ? (
                <div className={cn(tooltipSurface, "text-xs")}>{payload[0].payload.fullDate} · {payload[0].value}%</div>
              ) : null} />
              <Bar dataKey="rate" name={t.consistencyPercent} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {weeks.map(({ rate, fullDate }) => (
                  <Cell key={fullDate} fill={rate === 100 ? "var(--success)" : rate && rate >= 80 ? "var(--work)" : rate && rate >= 50 ? "var(--exercise)" : "var(--destructive)"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="flex flex-wrap justify-center gap-3 text-xs">
            <span className="text-success">{t.perfectWeek}</span><span className="text-work">{t.weeklyHigh}</span>
            <span className="text-exercise">{t.weeklyMedium}</span><span className="text-destructive">{t.weeklyLow}</span>
          </div>
        </section>
        {radar.length >= 3 && (
          <section className={panel}>
            <h2 className="font-semibold">{t.habitBalance}</h2>
            <ResponsiveContainer width="100%" height={260}>
              <RadarChart data={radar} outerRadius="62%">
                <PolarGrid stroke="var(--border)" />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <PolarAngleAxis dataKey="name" tick={tick} tickFormatter={name => name.length > 10 ? `${name.slice(0, 9)}…` : name} />
                <Radar name={t.completionPercent} dataKey="rate" stroke="var(--work)" fill="var(--work)" fillOpacity={0.24} />
                <Tooltip contentStyle={{ background: "var(--popover)", borderColor: "var(--border)", borderRadius: 8 }} formatter={value => `${value}%`} />
              </RadarChart>
            </ResponsiveContainer>
          </section>
        )}
      </div>
    </div>
  )
})
