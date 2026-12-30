"use client"

import { useState } from "react"
import { differenceInCalendarDays, format } from "date-fns"
import { List } from "lucide-react"
import { CartesianGrid, Dot, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { useDateLocale, useLocale, useTranslations } from "@/components/i18n/locale-provider"
import { tooltipSurface } from "@/components/ui/tooltip"
import { useMobile } from "@/hooks/use-mobile"
import { parseDateOnly } from "@/lib/habits/date-utils"
import type { NumericFieldStats } from "@/lib/habits/habit-statistics"
import { formatMessage, plural } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"

export function NumericHabitChart({ stats, color }: { stats: NumericFieldStats; color: string }) {
  const t = useTranslations().habits.app.habitStatistics
  const locale = useLocale()
  const dateLocale = useDateLocale()
  const mobile = useMobile()
  const [showValues, setShowValues] = useState(false)
  const [tappedDate, setTappedDate] = useState<string>()
  const { field, points, average, total, min, max, zeroDays, missingDays } = stats
  const goal = field.goalValue
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 10 })
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumSignificantDigits: 3 })
  const amount = (value: number) => field.unit ? `${number.format(value)} ${field.unit}` : number.format(value)
  const dailyAverage = Math.abs(average) < 1 ? Number(average.toPrecision(2)) : Number(average.toFixed(1))
  const dateLabel = (date: string, pattern: string) => format(parseDateOnly(date), pattern, { locale: dateLocale })
  const chartNumber = (value: number) => number.format(value).length <= 7 ? number.format(value) : compact.format(value)
  const shortRange = differenceInCalendarDays(parseDateOnly(points[points.length - 1].date), parseDateOnly(points[0].date)) < 7
  const valueLength = shortRange ? Math.max(...points.map(point => chartNumber(point.value).length)) : 0
  const showDailyValues = shortRange && (!mobile || valueLength <= (points.length > 5 ? 3 : 5))
  const goalClose = goal !== undefined && Math.abs(goal - average) <= (Math.max(max, goal, 0) - Math.min(min, goal, 0)) * 0.2
  const averageLabel = formatMessage(t.averageLine, { value: chartNumber(dailyAverage) })
  const goalLabel = goal !== undefined ? formatMessage(t.goalLine, { value: chartNumber(goal) }) : ""
  const labelWidth = 12 + Math.max(averageLabel.length, goalLabel.length) * 7
  // Compact labels can include a localized suffix, e.g. “10,5 mil”.
  const axisWidth = Math.max(Math.abs(min), Math.abs(max), Math.abs(goal ?? 0)) >= 1000 ? 60 : 44
  const summary = [
    [t.total, amount(total)],
    [t.minimum, amount(min)],
    [t.maximum, amount(max)],
  ]

  return (
    <figure className="min-w-0 space-y-3 rounded-xl border bg-card p-3.5 tabular-nums sm:space-y-4 sm:p-5"
      onBlur={() => setTappedDate(undefined)}>
      <figcaption className="space-y-3 [overflow-wrap:anywhere] sm:space-y-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="flex items-center gap-2 font-semibold"><span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />{field.label}</h3>
          {goal !== undefined && <span className="sr-only text-sm font-medium text-success sm:not-sr-only">{formatMessage(t.goal, { goal: amount(goal) })}</span>}
          <Button type="button" size="sm" variant="ghost" aria-haspopup="dialog" onClick={() => setShowValues(true)}
            className="-my-1 ml-auto h-8 text-[13px] text-foreground/80 has-[>svg]:px-1 sm:text-sm">
            <List aria-hidden />{t.dailyValues}
          </Button>
        </div>
        <div className="grid grid-cols-[1.25fr_1fr] gap-2 text-sm text-foreground/75 sm:gap-6">
          <div>
            {t.dailyAverage}
            <strong className="mt-1 block text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {number.format(dailyAverage)}{field.unit && <span className="text-base font-medium tracking-normal text-foreground/80"> {field.unit}</span>}
            </strong>
          </div>
          <div className="border-l pl-3 sm:pl-6">
            {t.zeroDays}
            <span className="mt-1 block text-2xl font-semibold text-foreground sm:text-3xl">
              {zeroDays} <span className="text-base font-medium text-foreground/70">/ {points.length}</span>
            </span>
          </div>
        </div>
      </figcaption>

      <ResponsiveContainer width="100%" height={mobile ? 195 : 240}>
        <LineChart data={points} margin={{ top: goalClose ? 24 : 12, right: labelWidth, bottom: 0, left: 0 }} accessibilityLayer
          onClick={mobile ? ({ activeLabel }) => setTappedDate(date => date === activeLabel ? undefined : activeLabel) : undefined}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          {showDailyValues ? <XAxis
            dataKey="date" tickLine={false} axisLine={false} padding={{ left: 15, right: 15 }} interval={0} height={52}
            tick={({ x, y, index }) => (
              <g transform={`translate(${x},${y})`} textAnchor="middle">
                <text y={14} fontSize={mobile ? 12 : 13} fill="var(--foreground)" opacity={0.78}>
                  {dateLabel(points[index].date, mobile && points.length > 5 ? "EEEEEE" : "EEE")}
                </text>
                <text y={34} fontSize={mobile ? 13 : 14} fontWeight={600} fill="var(--foreground)"
                  className={valueLength > 2 ? "max-[365px]:text-[11px]" : undefined}>{chartNumber(points[index].value)}</text>
              </g>
            )}
          /> : <XAxis
            dataKey="date" tickFormatter={date => dateLabel(date, t.monthDayFormat)}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickLine={false} axisLine={false}
            tickMargin={9} interval="preserveStartEnd" minTickGap={16} padding={{ left: 4, right: 4 }}
          />}
          <YAxis
            hide={mobile && showDailyValues} width={axisWidth} tickCount={5} tickFormatter={value => compact.format(value)}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickLine={false} axisLine={false}
            domain={[0, max === 0 && min === 0 && !goal ? 1 : "auto"]}
          />
          <Tooltip trigger={mobile ? "click" : "hover"} active={mobile && !tappedDate ? false : undefined}
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} content={({ active, payload }) => {
            const point: NumericFieldStats["points"][number] | undefined = payload?.[0]?.payload
            if (!active || !point) return null
            return (
              <div className={cn(tooltipSurface, "max-w-48 space-y-1 p-3 text-xs [overflow-wrap:anywhere]")}>
                <p className="font-semibold">{dateLabel(point.date, t.fullDateFormat)}</p>
                <p>{field.label}: <strong>{amount(point.value)}</strong></p>
                {!point.logged && <p className="text-muted-foreground">{t.noValue}</p>}
              </div>
            )
          }} />
          {goal !== undefined && (
            <ReferenceLine yAxisId={0} y={goal} ifOverflow="extendDomain" stroke="var(--success)" strokeDasharray="2 5" strokeWidth={2}
              label={{ value: goalLabel, position: "right", fill: "var(--success)", fontSize: 12, dy: goalClose ? goal >= average ? -17 : 17 : 0 }} />
          )}
          <Line
            type="linear" dataKey="value" name={field.label} stroke={color} strokeWidth={2.5} isAnimationActive={false}
            dot={points.length <= 31 && (({ cx, cy, payload }) => (
              <Dot key={payload.date} className="recharts-line-dot" cx={cx} cy={cy} r={shortRange ? 4 : 2.5}
                fill={payload.logged ? color : "var(--card)"} stroke={color} strokeWidth={payload.logged ? 1 : 2} />
            ))}
          />
          <ReferenceLine y={average} isFront stroke="var(--foreground)" strokeDasharray="6 5" strokeWidth={1.5}
            label={{ value: averageLabel, position: "right", fill: "var(--foreground)", fontSize: 12, fontWeight: 600 }} />
        </LineChart>
      </ResponsiveContainer>

      <dl className="grid grid-cols-3 gap-3 border-t pt-3">
        {summary.map(([label, value]) => (
          <div key={label} className="min-w-0 [overflow-wrap:anywhere]">
            <dt className="text-[13px] text-foreground/70 sm:text-sm">{label}</dt>
            <dd className="mt-0.5 font-semibold sm:text-lg">{value}</dd>
          </div>
        ))}
      </dl>
      {missingDays > 0 && (
        <p className="flex items-center gap-2 text-[13px] leading-5 text-foreground/75 sm:text-sm">
          {points.length <= 31 && <span aria-hidden className="size-2.5 shrink-0 rounded-full border-2" style={{ borderColor: color }} />}
          {missingDays === zeroDays ? plural(t.zeroHint, missingDays) : plural(t.mixedZeros, missingDays, { total: zeroDays })}
        </p>
      )}

      {showValues && (
        <AppDialog open onClose={() => setShowValues(false)} size="sm" title={field.label}
          description={formatMessage(t.averageCalculation, {
            total: amount(total), days: plural(t.days, points.length), average: amount(dailyAverage),
          })} bodyClassName="py-1">
          <table className="w-full text-sm tabular-nums" aria-label={t.dailyValues}>
            <tbody className="divide-y">
              {points.slice().reverse().map(point => (
                <tr key={point.date}>
                  <th scope="row" className="py-3 pr-2 text-left font-normal">
                    <time dateTime={point.date}>{dateLabel(point.date, t.fullDateFormat)}</time>
                    {!point.logged && <span className="block text-xs text-muted-foreground">{t.noValue}</span>}
                  </th>
                  <td className="text-right font-semibold [overflow-wrap:anywhere]">{amount(point.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AppDialog>
      )}
    </figure>
  )
}
