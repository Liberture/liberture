import { activePlans, balancePeriod, balanceQuantity, goalProgress, zeroStreaks, type BalancePlan } from "../balance"
import { translations } from "@/lib/translations"
import { formatMessage, plural } from "@/lib/i18n-format"
import { formatDateOnly, parseDateOnly } from "../date-utils"
import type { StorageData } from "../types"

export function balanceSnapshot(plan: BalancePlan, date: string) {
  const streak = zeroStreaks(plan.days, parseDateOnly(date))
  const entry = plan.days[date]
  return {
    id: plan.id, name: plan.name, unit: plan.unit, replacement: plan.replacement ?? null,
    amount: entry?.amount ?? null, swap: entry?.swap ?? null, goal: goalProgress(plan, date),
    daysWithout: streak.current, bestDaysWithout: streak.best,
    streakThrough: streak.current ? formatDateOnly(streak.through) : null,
  }
}

export function balanceForDay(data: StorageData, date: string) {
  return activePlans(data.balance).map(plan => balanceSnapshot(plan, date))
}

export function balanceDigest(data: StorageData, date: string) {
  const plans = balanceForDay(data, date)
  if (!plans.length) return []
  const locale = data.preferences?.language === "es" ? "es" : "en"
  const { balance: t, habitTracker } = translations[locale].habits.app
  const lines = [`## ${habitTracker.layouts.balance} (get_balance / log_balance)`]
  for (const { name, unit, amount, goal, daysWithout, swap } of plans) {
    const quantity = balanceQuantity(unit, locale, t)
    const total = amount === null ? t.voice.unmeasured : quantity(amount)
    const progress = goal
      ? formatMessage(t.voice.summary, { days: plural(t.days, goal.within), limit: quantity(goal.limit), target: goal.daysPerWeek })
      : formatMessage(t.voice.run, { days: plural(t.days, daysWithout) })
    lines.push(`- ${name} · ${total} · ${progress}${swap ? ` · ${swap.name} · ${t.answers[swap.outcome]}` : ""}`)
  }
  return lines
}

export function balanceReport(plan: BalancePlan, date: string, length: number, detail: boolean) {
  const { dates, total, averages, ...period } = balancePeriod(plan.days, parseDateOnly(date), length)
  const rounded = (value: number) => Math.round(value * 100) / 100
  return {
    ...balanceSnapshot(plan, date),
    period: {
      ...period, start: dates[0], end: date, days: length, missing: length - period.logged,
      total: period.logged ? rounded(total) : null,
      averages: averages && { withSwap: rounded(averages.withSwap), withoutSwap: rounded(averages.withoutSwap) },
    },
    ...(detail && { history: dates.map(key => ({
      date: key, amount: plan.days[key]?.amount ?? null, swap: plan.days[key]?.swap ?? null,
    })) }),
  }
}
