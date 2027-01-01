"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ArrowRightLeft, ChevronDown, ChevronRight, Pencil, Plus } from "lucide-react"
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts"
import { Button } from "@/components/habits/ui/button"
import { FieldOption, FieldSelect } from "@/components/ui/select"
import { useDateLocale, useLocale, useTranslations } from "@/components/i18n/locale-provider"
import { balancePeriod, balanceQuantity, goalProgress, swapHistory, zeroStreaks, type BalancePlan } from "@/lib/habits/balance"
import { formatDateOnly, parseDateOnly } from "@/lib/habits/date-utils"
import { formatMessage, plural } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"

interface BalanceTableProps {
  plans: BalancePlan[]
  today: Date
  end: Date
  length: number
  onLog: (id: string, date: string) => void
  onEdit: (id: string) => void
}

export function BalanceTable({ plans, today, end, length, onEdit, onLog }: BalanceTableProps) {
  const { balance: t, dailyTracker, habitTracker, dashboard } = useTranslations().habits.app
  const locale = useLocale()
  const dateLocale = useDateLocale()
  const [expanded, setExpanded] = useState<string | null>(null)
  const endKey = formatDateOnly(end)
  const isToday = endKey === formatDateOnly(today)
  const dayLabel = isToday ? dailyTracker.today : format(end, "d MMM", { locale: dateLocale })

  return (
    <table className="w-full table-fixed text-left text-sm tabular-nums" aria-label={habitTracker.layouts.balance}>
      <thead className="border-y border-border bg-background/30 text-xs text-muted-foreground">
        <tr>
          <th scope="col" className="py-3 pl-3 font-medium sm:pl-5">{t.columns.habit}</th>
          <th scope="col" className="w-0 font-medium sm:w-[18%]"><span className="hidden sm:inline">{t.goal.progress}</span></th>
          <th scope="col" className="w-[30%] text-center font-medium sm:w-[21%]">{t.columns.trend}</th>
          <th scope="col" className="w-0 font-medium sm:w-[18%] sm:pl-4"><span className="hidden sm:inline">{t.columns.total}</span></th>
          <th scope="col" className="w-16 pr-3 text-right font-medium sm:w-28 sm:pr-5">{dayLabel}</th>
        </tr>
      </thead>
      {plans.map(plan => {
        const open = expanded === plan.id
        const toggle = () => setExpanded(open ? null : plan.id)
        const Chevron = open ? ChevronDown : ChevronRight
        const period = balancePeriod(plan.days, end, length)
        const replacement = plan.days[endKey]?.swap ?? plan.replacement
        const attempts = replacement && swapHistory(plan, period.dates, replacement)
        const goal = goalProgress(plan, endKey)
        const streak = zeroStreaks(plan.days, end)
        const last = plan.days[endKey]
        const hasEntry = last?.amount !== undefined || !!last?.swap
        const action = formatMessage(hasEntry ? t.editDay : t.logDay, { date: dayLabel })
        const quantity = balanceQuantity(plan.unit, locale, t)
        const total = period.logged ? quantity(period.total) : "—"
        const streakLabel = streak.current || last?.amount !== undefined ? plural(t.days, streak.current) : null
        const progress = goal ? (
          <span className="break-words">
            <span className={goal.met ? "text-success" : "text-foreground"}>
              {goal.met ? t.goal.met : formatMessage(t.goal.count, { count: goal.within, target: goal.daysPerWeek })}
            </span>
            <span className="text-xs text-muted-foreground sm:block"> ≤ {quantity(goal.limit)}</span>
          </span>
        ) : streakLabel ? (
          <span className={streak.current ? "text-success" : undefined}>
            <span className="sm:hidden">{plural(t.zeroDays, streak.current)}</span>
            <span className="hidden sm:block">{streakLabel}</span>
            <span className="hidden text-xs text-muted-foreground sm:block">{t.columns.streak}</span>
          </span>
        ) : null
        const log = (date: string) => onLog(plan.id, date)
        return (
          <tbody key={plan.id} className="border-b border-border last:border-0">
            <tr className={cn("cursor-pointer transition-colors hover:bg-muted/60", open && "bg-primary/10")} onClick={toggle}>
              <th scope="row" className="font-medium">
                <button type="button" aria-expanded={open} aria-controls={open ? plan.id : undefined}
                  className="flex min-h-16 w-full items-center gap-1.5 py-3 pl-3 pr-1 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-3 sm:pl-5">
                  <Chevron className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0">
                    <span className="block break-words font-semibold">
                      {plan.name}
                      {replacement && <span className="font-medium text-sleep"> → {replacement.name}</span>}
                    </span>
                    {!!attempts?.urges && <span className="mt-1 block break-words text-xs font-normal text-muted-foreground">
                      {plural(dashboard.swaps, attempts.urges, { swapped: attempts.swaps })}
                    </span>}
                    <span className="mt-0.5 block text-xs text-muted-foreground sm:hidden">{progress ?? t.unknown}</span>
                  </span>
                </button>
              </th>
              <td><span className="hidden sm:block">{progress ?? "—"}</span></td>
              <td className="px-1">
                {period.logged ? (
                  <div role="img" aria-label={formatMessage(t.chart, { name: plan.name, unit: plan.unit })} className="pointer-events-none">
                    <Trend plan={plan} period={period} />
                  </div>
                ) : <span className="block text-center text-muted-foreground" aria-label={t.unknown}>—</span>}
              </td>
              <td className="break-words sm:pl-4"><span className="hidden sm:inline">{total}</span></td>
              <td className="pr-3 text-right sm:pr-5" onClick={event => event.stopPropagation()}>
                <Button size="sm" variant={hasEntry ? "outline" : "default"} title={action} aria-label={`${plan.name} · ${action}`}
                  className="max-w-full gap-1 px-2" onClick={() => log(endKey)}>
                  {hasEntry ? <Pencil aria-hidden className="size-3.5" /> : <Plus aria-hidden />}
                  <span className="hidden sm:inline">{hasEntry ? t.editEntry : t.log}</span>
                </Button>
              </td>
            </tr>
            {open && (
              <tr id={plan.id}>
                <td colSpan={5} className="bg-background/40 px-4 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2 text-sleep">
                      {plan.replacement && <ArrowRightLeft className="size-4 shrink-0" aria-hidden />}
                      <span className="min-w-0 break-words">{plan.replacement?.name ?? plan.name}</span>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => onEdit(plan.id)} aria-label={formatMessage(t.editNamed, { name: plan.name })}>
                      <Pencil aria-hidden />{t.edit}
                    </Button>
                  </div>
                  {goal && <WeekGoal goal={goal} quantity={quantity} />}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="break-words sm:hidden">{t.columns.total} · {total}</span>
                    {streak.current > 0 && (
                      <span className="min-w-0 break-words text-success">
                        {plural(t.streak, streak.current, { name: plan.name.toLocaleLowerCase(locale) })}
                        {last?.amount === undefined && ` · ${isToday ? t.throughYesterday : format(streak.through, "d MMM", { locale: dateLocale })}`}
                      </span>
                    )}
                    {streak.best > streak.current && <span>{plural(t.best, streak.best)}</span>}
                    {period.zeroes > streak.current && <span>{plural(t.zeroDays, period.zeroes)}</span>}
                    <span>{formatMessage(t.coverage, { logged: period.logged, length })}</span>
                  </div>
                  <div className="mt-3 space-y-1 text-sm leading-relaxed">
                    {period.opportunities > 0 && <p>{formatMessage(t.swaps, { swapped: period.swaps, count: period.opportunities })}</p>}
                    {period.averages && <p>{formatMessage(t.averages, {
                      yes: quantity(period.averages.withSwap), no: quantity(period.averages.withoutSwap),
                    })}</p>}
                    {period.change !== undefined && (
                      <p>{formatMessage(period.change === 0 ? t.same : period.change < 0 ? t.less : t.more, {
                        amount: quantity(Math.abs(period.change)), length,
                      })}</p>
                    )}
                  </div>
                  <DayHistory key={endKey + length} plan={plan} dates={period.dates} quantity={quantity} onLog={log} />
                </td>
              </tr>
            )}
          </tbody>
        )
      })}
    </table>
  )
}

function WeekGoal({ goal, quantity }: {
  goal: NonNullable<ReturnType<typeof goalProgress>>
  quantity: (value: number) => string
}) {
  const t = useTranslations().habits.app.balance.goal
  const locale = useDateLocale()
  const day = (key: string) => format(parseDateOnly(key), "d MMM", { locale })
  const next = goal.nextLimit < goal.limit ? t.next
    : goal.possibleNextLimit === goal.limit ? t.hold : t.possible
  return (
    <div className="my-3 space-y-1.5 break-words text-sm">
      <p>{day(goal.weekStart)} – {day(goal.weekEnd)} · {plural(t.week, goal.within, {
        target: goal.daysPerWeek, limit: quantity(goal.limit),
      })}</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
        <div className={cn("h-full rounded-full", goal.met ? "bg-success" : "bg-chart-1")}
          style={{ width: `${Math.min(100, goal.within / goal.daysPerWeek * 100)}%` }} />
      </div>
      {goal.reduction && <p className="text-xs leading-relaxed text-muted-foreground">
        {goal.limit === goal.reduction.until ? t.reached : formatMessage(next, {
          next: quantity(goal.possibleNextLimit), limit: quantity(goal.limit), until: quantity(goal.reduction.until),
        })}
      </p>}
    </div>
  )
}

// Keep unknown amounts as gaps. A single measured day surrounded by gaps
// needs its own dot or the entire observation disappears from a line chart.
function Trend({ plan, period }: { plan: BalancePlan; period: ReturnType<typeof balancePeriod> }) {
  const data = period.dates.map(date => ({ value: plan.days[date]?.amount ?? null }))
  const color = period.peak === 0 ? "var(--success)" : "var(--chart-1)"
  return (
    <ResponsiveContainer width="100%" height={36}>
      <LineChart data={data} margin={{ top: 5, bottom: 5, left: 4, right: 4 }}>
        <YAxis hide domain={[0, period.peak || 1]} />
        <Line type="linear" dataKey="value" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
          isAnimationActive={false} connectNulls={false} activeDot={false}
          dot={({ cx, cy, index }) => {
            const visible = data[index].value !== null && (index === data.length - 1 ||
              (data[index - 1]?.value == null && data[index + 1]?.value == null))
            return <circle key={index} cx={cx} cy={cy} r={visible ? 3 : 0} fill={color} />
          }} />
      </LineChart>
    </ResponsiveContainer>
  )
}

function DayHistory({ plan, dates, quantity, onLog }: {
  plan: BalancePlan
  dates: string[]
  quantity: (amount: number) => string
  onLog: (date: string) => void
}) {
  const { balance: t } = useTranslations().habits.app
  const locale = useDateLocale()
  const [date, setDate] = useState(dates[dates.length - 1])
  const entry = plan.days[date]
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
      <span className="hidden text-xs text-muted-foreground sm:inline">{t.history}</span>
      <FieldSelect aria-label={t.history} value={date} onValueChange={setDate} className="h-9 min-w-0 flex-1 sm:max-w-64">
        {[...dates].reverse().map(key => {
          const amount = plan.days[key]?.amount
          return <FieldOption key={key} value={key}>
            {format(parseDateOnly(key), "d MMM", { locale })} · {amount === undefined ? t.unknown : quantity(amount)}
          </FieldOption>
        })}
      </FieldSelect>
      <Button size="sm" variant="outline" onClick={() => onLog(date)}>
        {entry?.amount !== undefined || entry?.swap ? t.editEntry : t.log}
      </Button>
      {entry?.swap && <span className="min-w-0 break-words text-xs text-muted-foreground max-sm:basis-full">{entry.swap.name} · {t.answers[entry.swap.outcome]}</span>}
    </div>
  )
}
