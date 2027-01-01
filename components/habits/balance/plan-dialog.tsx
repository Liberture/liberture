"use client"

import { useState } from "react"
import { ArrowRight, Candy, ChevronRight, Cigarette, Plus, Trash2, Wine } from "lucide-react"
import { useTranslations } from "@/components/i18n/locale-provider"
import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { Input } from "@/components/habits/ui/input"
import { FieldOption, FieldSelect } from "@/components/ui/select"
import { formatMessage } from "@/lib/i18n-format"
import { changeGoal, MAX_START_DAYS, startingDays, type BalancePlan } from "@/lib/habits/balance"
import { formatDateOnly } from "@/lib/habits/date-utils"
import type { Habit } from "@/lib/habits/types"
import { GoalFields, initialGoal, readGoal } from "./goal-fields"

const starters = { sugar: Candy, alcohol: Wine, smoking: Cigarette, custom: Plus }
export type Starter = keyof typeof starters

export function PlanChoices({ onChoose }: { onChoose: (key: Starter) => void }) {
  const t = useTranslations().habits.app.balance
  return (
    <div className="divide-y divide-border">
      {(Object.keys(starters) as Starter[]).map(key => {
        const Icon = starters[key]
        const preset = t.presets[key]
        return (
          <button type="button" key={key} onClick={() => onChoose(key)}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-4 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:px-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-chart-1">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col items-start gap-x-4 gap-y-1 sm:flex-row sm:items-center">
              <span className="font-semibold sm:min-w-28">{preset.name}</span>
              {preset.swap && (
                <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                  <ArrowRight className="size-4 text-sleep" aria-hidden />{preset.swap}
                </span>
              )}
            </span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          </button>
        )
      })}
    </div>
  )
}

interface PlanDialogProps {
  today: Date
  plan?: BalancePlan
  starter: Starter
  plans: BalancePlan[]
  habits: Habit[]
  onSave: (plan: BalancePlan) => void
  onDelete?: () => void
  mode?: "without" | "replace" | "reduce"
  onClose: () => void
}

export function PlanDialog({ today, plan, starter, plans, habits, onSave, onDelete, onClose, mode }: PlanDialogProps) {
  const { common, balance: t, dashboard } = useTranslations().habits.app
  const preset = t.presets[starter]
  const [name, setName] = useState(plan?.name ?? (starter === "custom" ? "" : preset.name))
  const [unit, setUnit] = useState(plan?.unit ?? preset.unit)
  const [habitId, setHabitId] = useState(plan?.replacement?.habitId ?? "")
  const [custom, setCustom] = useState(plan ? plan.replacement?.name ?? "" : preset.swap)
  const [run, setRun] = useState("")
  const date = formatDateOnly(today)
  const [draft, setDraft] = useState(() => {
    const goal = initialGoal(plan, date)
    return mode === "reduce" ? { ...goal, enabled: true } : goal
  })
  const goal = readGoal(draft)
  const [dirty, setDirty] = useState(false)
  const choices = habits.filter(habit => !habit.archived)
  const linked = choices.find(habit => habit.id === habitId)
  const swap = linked?.name ?? custom.trim()
  const duplicate = plans.some(row => row.id !== plan?.id && row.name.toLowerCase() === name.trim().toLowerCase())
  const validRun = draft.enabled || /^\d*$/.test(run) && Number(run) <= MAX_START_DAYS
  const replacementLabel = mode === "replace" ? dashboard.replacement : t.replacement
  const valid = (mode !== "replace" || swap) && (mode !== "reduce" || draft.enabled) &&
    goal !== undefined && validRun && name.trim() && unit.trim() && !duplicate && swap.toLowerCase() !== name.trim().toLowerCase()

  return (
    <AppDialog open size="sm" title={plan ? t.edit : t.add} onClose={onClose} dirty={dirty}
      footer={<>
        {plan && onDelete && <Button type="button" className="mr-auto" variant="ghost" onClick={onDelete} aria-label={common.delete}>
          <Trash2 className="size-4 text-destructive" />
        </Button>}
        <Button type="button" variant="ghost" onClick={onClose}>{common.cancel}</Button>
        <Button type="submit" form="balance-plan" disabled={!valid}>{plan ? common.save : t.start}</Button>
      </>}>
      <form id="balance-plan" className="space-y-5 text-sm" onChange={() => setDirty(true)}
        onSubmit={event => {
          event.preventDefault()
          if (!valid || goal === undefined) return
          const updatedAt = new Date().toISOString()
          onSave({
            id: plan?.id ?? crypto.randomUUID(),
            updatedAt,
            name: name.trim(),
            unit: unit.trim(),
            replacement: swap ? { name: swap, habitId: linked?.id } : undefined,
            goals: changeGoal(plan, date, goal),
            days: plan?.days ?? startingDays(today, goal ? 0 : Number(run), updatedAt),
          })
        }}>
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
          <label className="space-y-2">
            <span>{t.name}</span>
            <Input required maxLength={80} value={name} placeholder={t.nameHint} onChange={event => setName(event.target.value)} />
          </label>
          <label className="space-y-2">
            <span>{t.unit}</span>
            <Input required maxLength={24} value={unit} disabled={!!plan} placeholder={t.unitHint} onChange={event => setUnit(event.target.value)} />
          </label>
        </div>
        {duplicate && <p role="alert">{formatMessage(t.duplicate, { name: name.trim() })}</p>}
        <GoalFields requireGoal={mode === "reduce"} draft={draft} unit={unit.trim()} onChange={next => { setDraft(next); setDirty(true) }} />
        {plan ? <p className="text-xs text-muted-foreground">{t.unitLocked} {t.goal.edit}</p> : !draft.enabled && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="balance-run">{t.startRun}</label>
              <Input id="balance-run" className="w-20 shrink-0" inputMode="numeric" placeholder="0" maxLength={5}
                value={run} aria-invalid={!validRun} onChange={event => setRun(event.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {validRun ? t.runHint : formatMessage(t.invalidRun, { max: MAX_START_DAYS })}
            </p>
          </div>
        )}
        <div className="space-y-2 border-t border-border pt-4">
          <p className="font-semibold">{replacementLabel}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">{mode === "replace" ? dashboard.requireSwap : t.replaceHint}</p>
          {choices.length > 0 && (
            <FieldSelect aria-label={t.chooseHabit} value={linked?.id ?? ""} onValueChange={value => {
              setDirty(true)
              setHabitId(value)
            }}>
              <FieldOption value="">{t.writeOwn}</FieldOption>
              {choices.map(habit => <FieldOption key={habit.id} value={habit.id}>{habit.name}</FieldOption>)}
            </FieldSelect>
          )}
          {!linked && <Input required={mode === "replace"} aria-label={replacementLabel} placeholder={t.swapHint} value={custom} maxLength={80}
            onChange={event => setCustom(event.target.value)} />}
          {swap && swap.toLowerCase() === name.trim().toLowerCase() && <p role="alert">{t.different}</p>}
        </div>
      </form>
    </AppDialog>
  )
}
