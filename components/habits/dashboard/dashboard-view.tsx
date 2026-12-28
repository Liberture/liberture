"use client"

import { useState } from "react"
import { addDays, format, subDays } from "date-fns"
import { Check, ChevronLeft, ChevronRight, CircleCheck, PanelsTopLeft, Pencil, Plus, SlidersHorizontal } from "lucide-react"
import { Button } from "@/components/habits/ui/button"
import { Card } from "@/components/habits/ui/card"
import { CheckInDialog, SwapButtons } from "@/components/habits/balance/check-in-dialog"
import { ConfirmDialog } from "@/components/habits/todos/confirm-dialog"
import { useDateLocale, useLocale, useTranslations } from "@/components/i18n/locale-provider"
import { activePlans, type BalanceDay, type BalancePlan } from "@/lib/habits/balance"
import { dashboardSnapshot, describeWidget, widgetKey, type DashboardSlot } from "@/lib/habits/dashboard"
import { formatDateOnly } from "@/lib/habits/date-utils"
import { formatMessage } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"
import { DashboardEditor, type EditorProps } from "./dashboard-editor"
import { widgetStyle } from "./widget-style"

interface Props extends EditorProps {
  onLogHabit: (id: string, date: Date) => void
}

export default function DashboardView(props: Props) {
  const { data, today, onSave, onLogHabit } = props
  const { dashboard: t, dailyTracker, habitTracker, balance } = useTranslations().habits.app
  const locale = useDateLocale()
  const [past, setPast] = useState<Date>()
  const [editing, setEditing] = useState(false)
  const [dialog, setDialog] = useState<{ id: string; clear?: boolean }>()
  const end = past && past < today ? past : today
  const date = formatDateOnly(end)
  const view = dashboardSnapshot(data, date, formatDateOnly(today))
  const plans = activePlans(data.balance)
  const selected = plans.find(plan => plan.id === dialog?.id)
  const close = () => setDialog(undefined)
  const save = (plan: BalancePlan, entry: BalanceDay) => {
    onSave({ ...plan, days: { [date]: entry } })
    close()
  }
  const customize = () => setEditing(true)

  return (
    <section className="relative mx-auto w-full max-w-5xl space-y-5 py-5 sm:px-4 sm:py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{habitTracker.layouts.dashboard}</h2>
        <Button variant="outline" className="rounded-xl" onClick={customize}><SlidersHorizontal aria-hidden />{t.customize}</Button>
      </header>
      {view.slots.length ? <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <Button size="icon-sm" variant="outline" aria-label={dailyTracker.previousDay} onClick={() => setPast(subDays(end, 1))}><ChevronLeft aria-hidden /></Button>
            <span className="px-2 text-sm font-medium">{end === today ? dailyTracker.today : format(end, "EEE", { locale })} · {format(end, "d MMM", { locale })}</span>
            <Button size="icon-sm" variant="outline" aria-label={dailyTracker.nextDay} disabled={end === today} onClick={() => setPast(addDays(end, 1))}><ChevronRight aria-hidden /></Button>
            {end !== today && <Button size="sm" variant="ghost" onClick={() => setPast(undefined)}>{dailyTracker.jumpToToday}</Button>}
          </div>
          <div className="flex items-center gap-3 text-sm tabular-nums text-muted-foreground" role="status">
            <span>{view.due ? formatMessage(t.checked, { count: view.checkedIn, total: view.due }) : t.rest}</span>
            <span aria-hidden className="flex gap-1">{Array.from({ length: view.due }, (_, i) =>
              <span key={i} className={cn("h-2 w-4 rounded-full", i < view.checkedIn ? "bg-success" : "bg-muted-foreground/25")} />
            )}</span>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {view.slots.map(slot => {
            const plan = slot.kind === "habit" ? undefined : plans.find(p => p.id === slot.id)
            const entry = plan?.days[date]
            const replacement = entry?.swap ?? plan?.replacement
            return <WidgetCard key={widgetKey(slot)} slot={slot} onEdit={() => {
              if (!slot.available) customize()
              else if (plan) setDialog({ id: slot.id })
              else onLogHabit(slot.id, end)
            }} onQuick={outcome => {
              if (!plan || !slot.available) return
              const updatedAt = new Date().toISOString()
              if (outcome && replacement) save(plan, { ...entry, updatedAt, swap: { ...replacement, outcome } })
              else if (!outcome && entry?.amount === undefined) save(plan, { ...entry, updatedAt, amount: 0 })
            }} />
          })}
        </div>
      </> : (
        <Card className="flex flex-col items-center gap-3 rounded-2xl px-5 py-12 text-center">
          <PanelsTopLeft aria-hidden className="size-8 text-chart-1" />
          <h3 className="text-xl font-semibold">{t.empty}</h3>
          <p className="max-w-sm text-sm text-muted-foreground">{t.intro}</p>
          <Button className="mt-2" onClick={customize}><Plus aria-hidden />{t.add}</Button>
        </Card>
      )}
      {editing && <DashboardEditor {...props} onClose={() => setEditing(false)} />}
      {selected && (dialog?.clear
        ? <ConfirmDialog open title={balance.clearTitle} onClose={close} onConfirm={() => save(selected, { updatedAt: new Date().toISOString() })} />
        : <CheckInDialog plan={selected} date={date} completions={data.completions} onClose={close}
          onClear={() => setDialog({ id: selected.id, clear: true })} onSave={day => save(selected, day)} />)}
    </section>
  )
}

function WidgetCard({ slot, onEdit, onQuick }: {
  slot: DashboardSlot
  onEdit: () => void
  onQuick: (outcome?: "yes" | "no" | "unneeded") => void
}) {
  const locale = useLocale()
  const app = useTranslations().habits.app
  const { dashboard: t, balance } = app
  const { icon: Icon, ink, tint } = widgetStyle[slot.kind]
  const { title, detail, total, next, progress } = describeWidget(slot, locale, app)
  const editLabel = formatMessage(balance.editNamed, { name: title })
  return (
    <Card role="group" aria-label={title} className="flex min-w-0 flex-col rounded-2xl bg-card/95 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className={cn("flex items-center gap-2 text-xs font-semibold", ink)}>
          <span className={cn("grid size-8 place-items-center rounded-xl", tint)}><Icon className="size-4" aria-hidden /></span>
          {t.kinds[slot.kind]}
        </div>
        <div className="flex items-center gap-1">
          {slot.checkedIn && <CircleCheck aria-hidden className="size-4 text-success" />}
          {slot.available && slot.kind === "replace" && <Button variant="ghost" size="icon-sm" aria-label={editLabel} onClick={onEdit}><Pencil aria-hidden className="size-3.5 text-muted-foreground" /></Button>}
        </div>
      </div>
      <h3 className="mt-4 break-words text-xl font-semibold leading-tight tracking-tight">{title}</h3>
      <p className="mt-1 break-words text-sm leading-5 text-muted-foreground">{detail}</p>
      {progress && <p className="mt-1 break-words text-sm font-medium tabular-nums">{progress}</p>}
      {next && <p className="mt-1 text-xs text-muted-foreground">{next}</p>}
      {slot.available && slot.kind === "replace" && <p className="mt-1 text-xs text-muted-foreground">{t.ask}</p>}
      <div className="mt-auto pt-5">
        {slot.available && <div className="mb-4 flex items-center justify-between gap-4">
          <span className="text-xs text-muted-foreground">{t.history}</span>
          <div className={cn("flex gap-1", ink)} aria-hidden>
            {slot.history.map((value, i) => <span key={i} className={cn("h-2 w-3 rounded-sm",
              value === null ? "bg-muted-foreground/15" : value ? "bg-current" : "border border-muted-foreground/60")} />)}
          </div>
        </div>}
        {!slot.available ? <Button variant="outline" className="w-full" onClick={onEdit}>{t.customize}</Button>
          : slot.kind === "habit" ? (
            <Button disabled={!slot.due} variant="outline" aria-pressed={slot.input === "check" ? slot.completed : undefined} onClick={onEdit}
              className={cn("w-full rounded-lg", slot.completed ? "border-success/30 bg-success/10 text-success" : "text-foreground")}>
              {slot.completed && <Check aria-hidden />}
              {!slot.due ? t.off : slot.completed ? t.done : slot.input === "value" ? t.data : slot.input === "reading" ? t.read : t.complete}
            </Button>
          ) : slot.kind === "replace" ? (
            <SwapButtons outcome={slot.outcome} onSelect={onQuick} />
          ) : (
            <div className="flex gap-2">
              {!slot.checkedIn && <Button variant="outline" className="grow rounded-lg px-2" onClick={() => onQuick()}>{balance.none}</Button>}
              <Button variant="outline" className="min-w-0 flex-1 basis-auto rounded-lg px-2" onClick={onEdit}>
                {total ? <Pencil aria-hidden /> : <Plus aria-hidden />}<span className="truncate">{total ?? t.amount}</span>
              </Button>
            </div>
          )}
      </div>
    </Card>
  )
}
