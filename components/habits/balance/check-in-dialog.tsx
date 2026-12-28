"use client"

import { useState } from "react"
import { format, subDays } from "date-fns"
import { ArrowRightLeft, Check } from "lucide-react"
import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { Input } from "@/components/habits/ui/input"
import { useDateLocale, useLocale, useTranslations } from "@/components/i18n/locale-provider"
import { balanceQuantity, goalProgress, parseAmount, type BalanceDay, type BalancePlan, type SwapOutcome } from "@/lib/habits/balance"
import { formatDateOnly, parseDateOnly } from "@/lib/habits/date-utils"
import type { HabitCompletion } from "@/lib/habits/types"
import { formatMessage } from "@/lib/i18n-format"

interface CheckInProps {
  plan: BalancePlan
  date: string
  completions: HabitCompletion[]
  onSave: (day: BalanceDay) => void
  onClear: () => void
  onClose: () => void
}

export function CheckInDialog({ plan, date, completions, onSave, onClear, onClose }: CheckInProps) {
  const { common, balance: t } = useTranslations().habits.app
  const locale = useDateLocale()
  const entry = plan.days[date]
  const language = useLocale()
  const goal = goalProgress(plan, date)
  const previous = plan.days[formatDateOnly(subDays(parseDateOnly(date), 1))]?.amount
  const quantityLabel = balanceQuantity(plan.unit, language, t)
  const replacement = entry?.swap ?? plan.replacement
  const completed = replacement?.habitId && completions.some(c => c.habitId === replacement.habitId && c.date === date && c.completed)
  const initial = entry?.amount?.toString() ?? ""
  const [value, setValue] = useState(initial)
  const [outcome, setOutcome] = useState<SwapOutcome | undefined>(entry?.swap?.outcome)
  const amount = parseAmount(value)
  const invalid = !!value.trim() && amount === undefined
  const dirty = initial !== value || outcome !== entry?.swap?.outcome
  const valid = !invalid && (amount !== undefined || outcome !== undefined)
  const quantity = formatMessage(t.dailyTotal, { unit: plan.unit })

  return (
    <AppDialog open size="sm" title={plan.name} description={format(parseDateOnly(date), "PPPP", { locale })}
      dirty={dirty} onClose={onClose}
      footer={<>
        {(entry?.amount !== undefined || entry?.swap) && (
          <Button type="button" variant="ghost" size="sm" className="mr-auto text-muted-foreground" onClick={onClear}>{t.clear}</Button>
        )}
        <Button type="button" variant="ghost" onClick={onClose}>{common.cancel}</Button>
        <Button type="submit" form="balance-log" disabled={!valid || !dirty}>{common.save}</Button>
      </>}>
      <form id="balance-log" className="space-y-5" onSubmit={event => {
        event.preventDefault()
        if (!valid || !dirty) return
        onSave({
          updatedAt: new Date().toISOString(),
          amount,
          swap: replacement && outcome ? { ...replacement, outcome } : undefined,
        })
      }}>
        <div className="space-y-2">
          <label className="block break-words text-sm font-medium" htmlFor="balance-total">{quantity}</label>
          <div className="flex gap-2">
            <Button type="button" variant={amount === 0 ? "default" : "outline"} onClick={() => setValue("0")}>
              {amount === 0 && <Check aria-hidden />}{t.none}
            </Button>
            <Input id="balance-total" inputMode="decimal" value={value} maxLength={9} placeholder={t.amount}
              aria-invalid={invalid} onChange={event => setValue(event.target.value)} />
            <Button type="button" variant="outline" disabled={invalid || (amount ?? 0) > 999998}
              onClick={() => setValue(String(Math.round(((amount ?? 0) + 1) * 100) / 100))}>+1</Button>
          </div>
          {(goal || !!previous) && <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {goal && <span className="min-w-0 break-words text-chart-1" aria-live="polite">
              {formatMessage(amount === undefined ? t.goal.cap : amount <= goal.limit ? t.goal.within : t.goal.above,
                { limit: quantityLabel(goal.limit) })}
            </span>}
            {!!previous && <Button type="button" size="sm" variant="secondary" className="max-w-full text-xs"
              onClick={() => setValue(String(previous))}>
              <span className="truncate">{formatMessage(t.goal.repeat, { amount: quantityLabel(previous) })}</span>
            </Button>}
          </div>}
          <p className="text-xs leading-relaxed text-muted-foreground" aria-live="polite">{invalid ? t.invalid : replacement ? t.unknownHint : t.noneHint}</p>
        </div>

        {replacement && (
          <fieldset className="min-w-0 space-y-3 border-t border-border pt-4">
            <div className="flex items-start gap-2">
              <ArrowRightLeft className="mt-0.5 size-4 shrink-0 text-sleep" aria-hidden />
              <div className="min-w-0">
                <p id="balance-swap" className="break-words text-sm font-medium">
                  {t.didSwap} <span className="block text-sleep">{replacement.name}</span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{completed ? t.alreadyDone : t.swapHelp}</p>
              </div>
            </div>
            <SwapButtons outcome={outcome} onSelect={key => setOutcome(outcome === key ? undefined : key)} />
          </fieldset>
        )}
      </form>
    </AppDialog>
  )
}

export function SwapButtons({ outcome, onSelect }: {
  outcome?: SwapOutcome
  onSelect: (value: SwapOutcome) => void
}) {
  const { dashboard, balance } = useTranslations().habits.app
  return (
    <div role="group" aria-label={dashboard.ask} className="flex flex-wrap gap-1.5">
      {(["yes", "no", "unneeded"] as const).map(key => (
        <Button key={key} type="button" aria-pressed={outcome === key} className="grow rounded-lg px-2"
          variant={outcome === key ? "default" : "outline"}
          onClick={() => onSelect(key)}>{balance.answers[key]}</Button>
      ))}
    </div>
  )
}
