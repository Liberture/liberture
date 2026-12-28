"use client"

import { useState } from "react"
import { addDays, format, subDays } from "date-fns"
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { SettingsSegmented } from "@/components/habits/settings/settings-ui"
import { ConfirmDialog } from "@/components/habits/todos/confirm-dialog"
import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { Calendar } from "@/components/habits/ui/calendar"
import { Card } from "@/components/habits/ui/card"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/habits/ui/popover"
import { useDateLocale, useTranslations } from "@/components/i18n/locale-provider"
import { activePlans, type Balance, type BalanceDay } from "@/lib/habits/balance"
import { formatDateOnly } from "@/lib/habits/date-utils"
import type { Habit, HabitCompletion } from "@/lib/habits/types"
import { formatMessage, plural } from "@/lib/i18n-format"
import { BalanceCard } from "./balance-card"
import { CheckInDialog } from "./check-in-dialog"
import { PlanChoices, PlanDialog, type Starter } from "./plan-dialog"

type Dialog =
  | { kind: "choose" }
  | { kind: "create"; starter: Starter }
  | { kind: "edit" | "delete"; id: string }
  | { kind: "log" | "clear"; id: string; date: string }

interface BalanceViewProps {
  balance?: Balance
  habits: Habit[]
  completions: HabitCompletion[]
  today: Date
  weekStartsOn: 0 | 1
  onSave: (row: Balance[number]) => void
}

export default function BalanceView({ balance, habits, completions, today, weekStartsOn, onSave }: BalanceViewProps) {
  const { balance: t, habitTracker, dateRangeFilter: range, dailyTracker } = useTranslations().habits.app
  const locale = useDateLocale()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [span, setSpan] = useState("7")
  const [until, setUntil] = useState<Date | null>(null)
  const [calendar, setCalendar] = useState(false)
  const length = Number(span)
  const end = until && until < today ? until : today
  const start = subDays(end, length - 1)
  const plans = activePlans(balance)
  const selected = dialog && "id" in dialog ? plans.find(plan => plan.id === dialog.id) : undefined
  const choose = (starter: Starter) => setDialog({ kind: "create", starter })
  const close = () => setDialog(null)
  const saveDay = (entry: BalanceDay) => {
    if (!selected || !dialog || !("date" in dialog) || dialog.date > formatDateOnly(today)) return
    onSave({ ...selected, days: { [dialog.date]: entry } })
    close()
  }

  return (
    <section className="relative mx-auto w-full max-w-3xl space-y-5 py-5 sm:px-4 sm:py-9">
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-3xl font-bold">{habitTracker.layouts.balance}</h2>
        {plans.length > 0 && <Button onClick={() => setDialog({ kind: "choose" })}><Plus aria-hidden />{t.add}</Button>}
      </header>

      {plans.length === 0 ? (
        <Card className="space-y-4 rounded-2xl bg-card/90 p-4 sm:p-6">
          <div className="space-y-2">
            <h3 className="text-xl font-semibold">{t.intro}</h3>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{t.description}</p>
          </div>
          <PlanChoices onChoose={choose} />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SettingsSegmented label={range.pickPeriod} value={span} onChange={setSpan}
              options={[{ value: "7", label: range.presets["7d"] }, { value: "30", label: range.presets["30d"] }]} />
            <div className="flex flex-wrap items-center gap-1">
              <Button size="icon-sm" variant="ghost" aria-label={plural(range.previousDays, length)} onClick={() => setUntil(subDays(end, length))}>
                <ChevronLeft aria-hidden />
              </Button>
              <Popover open={calendar} onOpenChange={setCalendar}>
                <PopoverTrigger asChild>
                  <Button size="sm" variant="outline" aria-label={dailyTracker.pickDate}>
                    <CalendarDays aria-hidden />
                    {format(start, "d MMM", { locale })} – {format(end, "d MMM yyyy", { locale })}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-3" aria-label={dailyTracker.pickDate}>
                  <Calendar mode="single" required autoFocus selected={end} defaultMonth={end} endMonth={today}
                    disabled={{ after: today }} weekStartsOn={weekStartsOn} onSelect={date => {
                      setUntil(date < today ? date : null)
                      setCalendar(false)
                    }} />
                </PopoverContent>
              </Popover>
              <Button size="icon-sm" variant="ghost" aria-label={plural(range.nextDays, length)} disabled={end >= today}
                onClick={() => setUntil(addDays(end, length) >= today ? null : addDays(end, length))}>
                <ChevronRight aria-hidden />
              </Button>
              {end < today && <Button size="sm" variant="ghost" onClick={() => setUntil(null)}>{dailyTracker.jumpToToday}</Button>}
            </div>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{t.chartHint}</p>
          {plans.map(plan => (
            <BalanceCard key={plan.id} plan={plan} today={today} end={end} length={length}
              onEdit={() => setDialog({ kind: "edit", id: plan.id })}
              onLog={date => setDialog({ kind: "log", id: plan.id, date })} />
          ))}
        </>
      )}

      {dialog?.kind === "choose" && <AppDialog open title={t.add} onClose={close}><PlanChoices onChoose={choose} /></AppDialog>}
      {(dialog?.kind === "create" || (dialog?.kind === "edit" && selected)) && (
        <PlanDialog today={today} starter={dialog.kind === "create" ? dialog.starter : "custom"} plan={selected} plans={plans} habits={habits}
          onSave={plan => {
            onSave(plan)
            if (!selected) setUntil(null)
            close()
          }} onClose={close}
          onDelete={() => selected && setDialog({ kind: "delete", id: selected.id })} />
      )}
      {dialog?.kind === "log" && selected && (
        <CheckInDialog date={dialog.date} plan={selected} completions={completions}
          onClose={close} onSave={saveDay} onClear={() => setDialog({ ...dialog, kind: "clear" })} />
      )}
      {dialog?.kind === "clear" && selected && (
        <ConfirmDialog open title={t.clearTitle} onClose={close} onConfirm={() => saveDay({ updatedAt: new Date().toISOString() })} />
      )}
      {dialog?.kind === "delete" && selected && (
        <ConfirmDialog open title={formatMessage(t.deleteTitle, { name: selected.name })} body={t.deleteBody}
          onClose={close} onConfirm={() => onSave({ id: selected.id, deleted: true, updatedAt: new Date().toISOString() })} />
      )}
    </section>
  )
}
