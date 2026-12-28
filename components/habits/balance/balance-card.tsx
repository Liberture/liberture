"use client"

import { useEffect, useRef } from "react"
import { format } from "date-fns"
import { ArrowRightLeft, Check, Pencil } from "lucide-react"
import { Button } from "@/components/habits/ui/button"
import { Card } from "@/components/habits/ui/card"
import { useDateLocale, useLocale, useTranslations } from "@/components/i18n/locale-provider"
import { balancePeriod, zeroStreaks, type BalancePlan } from "@/lib/habits/balance"
import { formatDateOnly, parseDateOnly } from "@/lib/habits/date-utils"
import { formatMessage, plural } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"

interface BalanceCardProps {
  plan: BalancePlan
  today: Date
  end: Date
  length: number
  onLog: (date: string) => void
  onEdit: () => void
}

export function BalanceCard({ plan, today, end, length, onLog, onEdit }: BalanceCardProps) {
  const { balance: t, dailyTracker } = useTranslations().habits.app
  const locale = useLocale()
  const dateLocale = useDateLocale()
  const numbers = new Intl.NumberFormat(locale === "es" ? "es-AR" : "en", { maximumFractionDigits: 2 })
  const todayKey = formatDateOnly(today)
  const endKey = formatDateOnly(end)
  const last = plan.days[endKey]
  const hasEntry = last?.amount !== undefined || !!last?.swap
  const period = balancePeriod(plan.days, end, length)
  const streak = zeroStreaks(plan.days, today)
  const chart = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (chart.current) chart.current.scrollLeft = chart.current.scrollWidth
  }, [endKey, length])

  const unit = (value: number) => {
    if (value === 1 && plan.unit === t.presets.alcohol.unit) return t.drink
    if (value === 1 && plan.unit === t.presets.smoking.unit) return t.cigarette
    return plan.unit
  }
  const logLabel = formatMessage(hasEntry ? t.editDay : t.logDay, {
    date: endKey === todayKey ? dailyTracker.today : format(end, "d MMM", { locale: dateLocale }),
  })

  return (
    <Card role="group" aria-labelledby={plan.id} className="min-w-0 overflow-hidden rounded-2xl bg-card/90">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <h3 id={plan.id} className="min-w-0 break-words text-xl font-bold">{plan.name}</h3>
            <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={formatMessage(t.editNamed, { name: plan.name })}>
              <Pencil className="size-3.5 text-muted-foreground" aria-hidden />
            </Button>
          </div>
          {plan.replacement && (
            <p className="flex items-center gap-2 text-sm text-sleep">
              <ArrowRightLeft className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">{plan.replacement.name}</span>
            </p>
          )}
        </div>
        <Button variant={hasEntry ? "outline" : "default"} onClick={() => onLog(endKey)}>{logLabel}</Button>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pt-4 text-sm sm:px-6" aria-live="polite">
        {streak.current > 0 && endKey === todayKey && (
          <span className="min-w-0 break-words font-semibold text-success">
            {plural(t.streak, streak.current, { name: plan.name.toLocaleLowerCase(locale) })} {formatDateOnly(streak.through) !== todayKey && t.throughYesterday}
          </span>
        )}
        {streak.best > 0 && <span className="text-xs text-muted-foreground">{plural(t.best, streak.best)}</span>}
      </div>

      <div ref={chart} data-no-swipe className="lb-scroll-x custom-scrollbar mx-3 overflow-x-auto pb-1 sm:mx-5">
        <div role="group" aria-label={formatMessage(t.chart, { name: plan.name, unit: plan.unit })}
          className="grid gap-1" style={{ gridTemplateColumns: `repeat(${length}, minmax(max-content, 1fr))` }}>
          {period.dates.map(key => {
            const date = parseDateOnly(key)
            const { amount, swap } = plan.days[key] ?? {}
            const label = [
              format(date, "PPPP", { locale: dateLocale }),
              amount === undefined ? t.unknown : `${numbers.format(amount)} ${unit(amount)}`,
              swap && `${swap.name} · ${t.answers[swap.outcome]}`,
            ].filter(Boolean).join(" · ")
            return (
              <button type="button" key={key} title={label} aria-label={label} onClick={() => onLog(key)}
                className={cn("flex min-w-9 flex-col items-center gap-1 rounded-lg py-2 text-xs tabular-nums hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  key === todayKey && "bg-primary/10")}>
                <span className="flex h-20 w-full flex-col items-center justify-end gap-1 border-b border-border pb-1">
                  {amount === undefined ? (
                    <span className="text-muted-foreground">—</span>
                  ) : amount === 0 ? (
                    <span className="font-semibold text-success">0</span>
                  ) : (
                    <>
                      <span className="whitespace-nowrap px-1 font-medium">{numbers.format(amount)}</span>
                      <span className="w-1/2 max-w-8 rounded-t bg-chart-1" style={{ height: `${Math.max(3, 52 * amount / period.peak)}px` }} />
                    </>
                  )}
                </span>
                <span className={cn("text-muted-foreground", key === todayKey && "font-bold text-chart-1")}>
                  {format(date, "EEEEE d", { locale: dateLocale })}
                </span>
                {(plan.replacement || period.opportunities > 0) && (
                  <span className="grid h-4 place-items-center">
                    {swap?.outcome === "yes" && <Check className="size-4 text-sleep" aria-hidden />}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-2 space-y-2 border-t border-border bg-background/30 px-4 py-3 text-sm sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {period.logged > 0 && <>
            <span className="break-words font-semibold">{numbers.format(period.total)} {unit(period.total)}</span>
            <span>{plural(t.zeroDays, period.zeroes)}</span>
          </>}
          <span className="text-xs text-muted-foreground">{formatMessage(t.coverage, { logged: period.logged, length })}</span>
        </div>
        {period.opportunities > 0 && (
          <p className="flex items-center gap-1.5 text-sleep">
            <Check className="size-4 shrink-0" aria-hidden />
            {formatMessage(t.swaps, { swapped: period.swaps, count: period.opportunities })}
          </p>
        )}
        {period.averages && (
          <p className="break-words text-xs leading-relaxed text-muted-foreground">
            {formatMessage(t.averages, {
              yes: numbers.format(period.averages.withSwap), yesUnit: unit(period.averages.withSwap),
              no: numbers.format(period.averages.withoutSwap), noUnit: unit(period.averages.withoutSwap),
            })}
          </p>
        )}
        {period.change !== undefined && (
          <p className="text-xs text-muted-foreground">
            {formatMessage(period.change === 0 ? t.same : period.change < 0 ? t.less : t.more, {
              amount: numbers.format(Math.abs(period.change)), unit: unit(Math.abs(period.change)), length,
            })}
          </p>
        )}
      </div>
    </Card>
  )
}
