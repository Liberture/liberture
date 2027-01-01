"use client"

import { useTranslations } from "@/components/i18n/locale-provider"
import { SettingsSegmented } from "@/components/habits/settings/settings-ui"
import { Input } from "@/components/habits/ui/input"
import { Switch } from "@/components/habits/ui/switch"
import { FieldOption, FieldSelect } from "@/components/ui/select"
import { balanceGoal, goalProgress, parseAmount, type BalancePlan } from "@/lib/habits/balance"
import { formatMessage } from "@/lib/i18n-format"

export function initialGoal(plan: BalancePlan | undefined, today: string) {
  const current = plan && goalProgress(plan, today)
  return {
    enabled: !!current,
    limit: current?.limit.toString() ?? "",
    days: current?.daysPerWeek.toString() ?? "5",
    gradual: !!current?.reduction && current.limit > current.reduction.until,
    by: current?.reduction?.by.toString() ?? "",
    until: current?.reduction?.until.toString() ?? "",
  }
}

type Draft = ReturnType<typeof initialGoal>

export function readGoal(draft: Draft) {
  if (!draft.enabled) return null
  return balanceGoal.safeParse({
    limit: parseAmount(draft.limit),
    daysPerWeek: Number(draft.days),
    reduction: draft.gradual ? { by: parseAmount(draft.by), until: parseAmount(draft.until) } : undefined,
  }).data
}

export function GoalFields({ draft, unit, onChange, requireGoal }: {
  requireGoal?: boolean
  draft: Draft
  unit: string
  onChange: (draft: Draft) => void
}) {
  const t = useTranslations().habits.app.balance.goal
  const update = (patch: Partial<Draft>) => onChange({ ...draft, ...patch })
  const limit = parseAmount(draft.limit)
  const by = parseAmount(draft.by)
  const until = parseAmount(draft.until)
  const invalidEnd = until === undefined || limit !== undefined && until >= limit
  const field = (key: "limit" | "by" | "until", bad: boolean) => (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="block break-words text-xs font-medium">{t[key]}{unit && ` (${unit})`}</span>
      <Input inputMode="decimal" value={draft[key]} maxLength={9} required placeholder="—"
        aria-invalid={!!draft[key] && bad} onChange={event => update({ [key]: event.target.value })} />
    </label>
  )
  return (
    <fieldset className="min-w-0 space-y-3">
      {!requireGoal && <SettingsSegmented label={t.mode} value={draft.enabled ? "reduce" : "track"}
        options={[{ value: "track", label: t.track }, { value: "reduce", label: t.reduce }]}
        onChange={value => update({ enabled: value === "reduce" })} />}
      {draft.enabled && <>
        <div className="grid grid-cols-2 items-end gap-3">
          {field("limit", limit === undefined)}
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="block text-xs font-medium">{t.days}</span>
            <FieldSelect className="h-9 w-full" aria-label={t.days} value={draft.days} onValueChange={days => update({ days })}>
              {[1, 2, 3, 4, 5, 6, 7].map(count => (
                <FieldOption key={count} value={String(count)}>{formatMessage(t.ofSeven, { count })}</FieldOption>
              ))}
            </FieldSelect>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t.hint}</p>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="balance-gradual">{t.gradual}</label>
          <Switch id="balance-gradual" checked={draft.gradual} onCheckedChange={gradual => update({ gradual })} />
        </div>
        {draft.gradual && <>
          <div className="grid grid-cols-2 items-end gap-3">
            {field("by", !by)}
            {field("until", invalidEnd)}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{t.rule}</p>
        </>}
        {draft.limit && (limit === undefined || draft.gradual && (draft.by && !by || draft.until && invalidEnd)) &&
          <p className="text-xs text-destructive" role="alert">{t.invalid}</p>}
      </>}
    </fieldset>
  )
}
