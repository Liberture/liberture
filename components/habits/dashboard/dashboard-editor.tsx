"use client"

import { useState } from "react"
import { ArrowDown, ArrowLeft, ArrowUp, Plus, X } from "lucide-react"
import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { PlanChoices, PlanDialog, type Starter } from "@/components/habits/balance/plan-dialog"
import { useTranslations } from "@/components/i18n/locale-provider"
import { DASHBOARD_SIZE, suggestedWidgets, widgetChoices, widgetKey, widgetKinds, type DashboardData, type Widget, type WidgetKind } from "@/lib/habits/dashboard"
import type { BalancePlan } from "@/lib/habits/balance"
import { formatDateOnly } from "@/lib/habits/date-utils"
import { formatMessage } from "@/lib/i18n-format"
import { cn } from "@/lib/utils"
import { widgetStyle } from "./widget-style"

export interface EditorProps {
  data: DashboardData
  today: Date
  onConfigure: (widgets: Widget[] | null) => void
  onSave: (plan: BalancePlan) => void
  onCreateHabit: (onCreated: (id: string) => void, onClosed: () => void) => void
}

export function DashboardEditor({ data, today, onClose, onConfigure, onCreateHabit, onSave }: EditorProps & { onClose: () => void }) {
  const { dashboard: t, common, balance, dailyTracker } = useTranslations().habits.app
  const day = formatDateOnly(today)
  const choices = widgetChoices(data, day)
  const [draft, setDraft] = useState(data.preferences?.dashboard ?? null)
  const [kind, setKind] = useState<WidgetKind>()
  const [creatingHabit, setCreatingHabit] = useState(false)
  const [plan, setPlan] = useState<{ starter: Starter; edit?: BalancePlan }>()
  const [starters, setStarters] = useState(false)
  const items = draft ?? suggestedWidgets(data, day)
  const move = (index: number, delta: number) => {
    const copy = [...items]
    copy.splice(index + delta, 0, ...copy.splice(index, 1))
    setDraft(copy)
  }
  const add = (id: string) => {
    if (kind) setDraft([...items, { kind, id }])
    setKind(undefined)
  }
  const has = (id: string) => items.some(item => item.kind === kind && item.id === id)
  const back = <Button variant="ghost" className="mr-auto" onClick={() => setKind(undefined)}><ArrowLeft aria-hidden />{t.back}</Button>

  if (creatingHabit) return null
  if (starters) return <AppDialog open title={balance.add} onClose={() => setStarters(false)}>
    <PlanChoices onChoose={starter => { setStarters(false); setPlan({ starter }) }} />
  </AppDialog>
  if (kind && kind !== "habit" && plan) return (
    <PlanDialog today={today} starter={plan.starter} plan={plan.edit} mode={kind} plans={choices.without}
      habits={data.habits} onSave={row => { onSave(row); add(row.id); setPlan(undefined) }} onClose={() => setPlan(undefined)} />
  )
  if (kind) {
    const options = kind === "habit" ? choices.habit : choices.without
    return (
      <AppDialog open title={t.kinds[kind]} description={kind === "habit" ? t.choose : t.choosePlan}
        onClose={() => setKind(undefined)} footer={<>
          {back}
          <Button onClick={() => {
            if (kind !== "habit") return setStarters(true)
            setCreatingHabit(true)
            onCreateHabit(add, () => setCreatingHabit(false))
          }}><Plus aria-hidden />{kind === "habit" ? dailyTracker.addHabit : balance.add}</Button>
        </>}>
        <div className="divide-y divide-border">
          {options.filter(row => !has(row.id)).map(row => {
            const eligible = choices[kind].some(choice => choice.id === row.id)
            const source = "days" in row ? row : undefined
            return (
              <button key={row.id} type="button" className="flex w-full items-center gap-3 rounded-lg p-3 text-left text-sm hover:bg-muted"
                onClick={() => eligible ? add(row.id) : setPlan({ starter: "custom", edit: source })}>
                <span className="min-w-0 flex-1 break-words font-semibold">
                  {row.name}{kind === "replace" && source?.replacement && " → " + source.replacement.name}
                </span>
                {!eligible && <span className="text-xs text-chart-1">{kind === "reduce" ? t.setGoal : t.setSwap}</span>}
                <Plus className="size-4 shrink-0" aria-hidden />
              </button>
            )
          })}
        </div>
      </AppDialog>
    )
  }
  return (
    <AppDialog open title={t.settings} description={t.description} onClose={onClose}
      dirty={JSON.stringify(draft) !== JSON.stringify(data.preferences?.dashboard ?? null)}
      footer={<>
        {draft && <Button size="sm" variant="ghost" className="mr-auto" onClick={() => setDraft(null)}>{t.automatic}</Button>}
        <Button size="sm" variant="ghost" onClick={onClose}>{common.cancel}</Button>
        <Button size="sm" onClick={() => { onConfigure(draft); onClose() }}>{common.save}</Button>
      </>}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{draft ? null : t.automaticHint}</span><span className="tabular-nums">{items.length} / {DASHBOARD_SIZE}</span>
      </div>
      <ol className="mt-1 divide-y divide-border">
        {items.map(({ kind, id }, index) => {
          const { icon: Icon, ink } = widgetStyle[kind]
          const row = choices[kind].find(item => item.id === id)
          const name = row ? row.name + (kind === "replace" && "days" in row ? " → " + row.replacement?.name : "") : t.unavailable
          return (
            <li key={widgetKey({ kind, id })} className="flex items-center gap-1 py-2">
              <Icon aria-hidden className={cn("mr-2 size-4 shrink-0", ink)} />
              <span className="min-w-0 flex-1 text-sm font-medium">
                <span title={name} className="block truncate">{name}</span>
                <span className="block text-xs text-muted-foreground">{t.kinds[kind]}</span>
              </span>
              <Button size="icon-sm" variant="ghost" disabled={!index} aria-label={formatMessage(t.up, { name })} onClick={() => move(index, -1)}><ArrowUp aria-hidden /></Button>
              <Button size="icon-sm" variant="ghost" disabled={index === items.length - 1} aria-label={formatMessage(t.down, { name })} onClick={() => move(index, 1)}><ArrowDown aria-hidden /></Button>
              <Button size="icon-sm" variant="ghost" aria-label={formatMessage(t.remove, { name })} onClick={() => setDraft(items.filter((_, i) => index !== i))}><X aria-hidden /></Button>
            </li>
          )
        })}
      </ol>
      {items.length === DASHBOARD_SIZE ? <p className="mt-4 text-xs text-muted-foreground">{t.full}</p> : (
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="mb-3 text-sm font-semibold">{t.add}</h3>
          <div className="grid grid-cols-2 gap-2">
            {widgetKinds.map(type => {
              const { icon: Icon, ink } = widgetStyle[type]
              return <button key={type} type="button" onClick={() => setKind(type)} className="rounded-xl border border-border p-3 text-left hover:bg-muted">
                <span className="flex items-center gap-2 text-sm font-semibold"><Icon className={cn("size-4 shrink-0", ink)} aria-hidden />{t.kinds[type]}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{t.hints[type]}</span>
              </button>
            })}
          </div>
        </div>
      )}
    </AppDialog>
  )
}
