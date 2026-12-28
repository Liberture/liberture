import { NextResponse } from "next/server"
import { z } from "zod"
import { translations } from "@/lib/translations"
import { formatMessage, plural } from "@/lib/i18n-format"
import { authorizeIntegration, type IntegrationAuthResult } from "../integration-auth"
import { hasScope } from "../api-scopes"
import { getDb } from "../db"
import {
  activePlans, balanceAmount, balanceGoal, balanceQuantity, changeGoal,
  type Balance, type BalancePlan,
} from "../balance"
import { findItemByName } from "./find-item"
import { balanceReport, balanceSnapshot } from "./balance-summary"
import { isTimeZone, userToday } from "./time-zone"

const name = z.string().trim().min(1).max(80)
const unit = z.string().trim().min(1).max(24)
const settings = {
  goal: balanceGoal.nullable().optional(),
  replacement: name.nullable().optional(),
  replacementHabit: z.string().trim().min(1).optional(),
}
const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), name, unit, ...settings }),
  z.strictObject({ action: z.literal("update"), plan: name, ...settings }),
  z.strictObject({
    action: z.literal("log"), plan: name, date: z.iso.date().optional(), unit: unit.optional(),
    amount: balanceAmount.optional(), swap: z.enum(["yes", "no", "unneeded"]).optional(),
  }),
])

const invalid = (error: string) => NextResponse.json({ error }, { status: 400 })
const messages = (user: IntegrationAuthResult) => translations[user.data.preferences?.language === "es" ? "es" : "en"].habits.app.balance
const canRead = (user: IntegrationAuthResult) => hasScope((user.data as { integrationPermissions?: unknown }).integrationPermissions, "read")

async function read(request: Request) {
  const user = await authorizeIntegration(request, "read")
  if (user instanceof NextResponse) return user
  const params = new URL(request.url).searchParams
  if (params.has("timeZone") && !isTimeZone(params.get("timeZone"))) return invalid("invalid_time_zone")
  const today = userToday(request, user.data)
  const date = params.get("date") ?? today
  const days = Number(params.get("days") ?? 7)
  if (!z.iso.date().safeParse(date).success || date > today || (days !== 7 && days !== 30)) return invalid("invalid_period")
  let plans = activePlans(user.data.balance)
  const key = params.get("plan")
  if (key) {
    const selected = findItemByName(plans, key, row => row.name, "Balance plan")
    if (selected instanceof NextResponse) return selected
    plans = [selected]
  }
  const items = plans.map(plan => balanceReport(plan, date, days, !!key))
  const t = messages(user)
  const item = items[0]
  const say = items.length !== 1 ? plural(t.voice.plans, items.length)
    : item.goal ? formatMessage(t.voice.progress, {
      name: item.name, days: plural(t.days, item.goal.within), target: item.goal.daysPerWeek,
      limit: balanceQuantity(item.unit, user.data.preferences?.language ?? "en", t)(item.goal.limit),
    }) : item.daysWithout ? plural(t.streak, item.daysWithout, { name: item.name })
    : formatMessage(t.voice.measured, { name: item.name, logged: item.period.logged, days })
  return NextResponse.json({ date, plans: items, say })
}

type Command = z.infer<typeof command>

// Keep a later write distinct even if requests share a millisecond or the last
// check-in came from a device with a slightly faster clock.
function after(now: string, previous?: string) {
  return previous && previous >= now ? new Date(Date.parse(previous) + 1).toISOString() : now
}

function applyCommand(user: IntegrationAuthResult, rows: Balance, input: Command, today: string, now: string) {
  const plans = activePlans(rows)
  const plan = input.action === "create" ? undefined : findItemByName(plans, input.plan, row => row.name, "Balance plan")
  // The normal disambiguation response includes other plan names.
  if (plan instanceof NextResponse) return canRead(user) ? plan : invalid("plan_not_resolved")

  if (input.action === "log") {
    const date = input.date ?? today
    if (!plan || date > today || (input.amount === undefined && !input.swap)) return invalid("invalid_check_in")
    if (input.unit && input.unit.toLowerCase() !== plan.unit.toLowerCase()) return invalid("unit_mismatch")
    const old = plan.days[date]
    const replacement = old?.swap ?? plan.replacement
    if (input.swap && !replacement) return invalid("replacement_missing")
    const entry = {
      updatedAt: after(now, old?.updatedAt),
      amount: input.amount ?? old?.amount,
      swap: input.swap && replacement ? { ...replacement, outcome: input.swap } : old?.swap,
    }
    return { ...plan, days: { ...plan.days, [date]: entry } }
  }

  if (input.replacementHabit && input.replacement !== undefined) return invalid("choose_one_replacement")
  if (input.action === "update" && input.goal === undefined && input.replacement === undefined && !input.replacementHabit)
    return invalid("missing_change")
  let replacement = plan?.replacement
  if (input.replacement !== undefined) replacement = input.replacement ? { name: input.replacement } : undefined
  if (input.replacementHabit) {
    const habits = (user.data.habits ?? []).filter(h => !h.archived)
    const habit = findItemByName(habits, input.replacementHabit, h => h.name, "habit")
    if (habit instanceof NextResponse) return canRead(user) ? habit : invalid("habit_not_resolved")
    replacement = { habitId: habit.id, name: habit.name }
  }
  const current = input.action === "create" ? {
    id: crypto.randomUUID(), name: input.name, unit: input.unit, days: {},
  } : plan
  if (!current) return invalid("missing_plan")
  if (replacement?.name.toLowerCase() === current.name.toLowerCase()) return invalid("same_replacement")
  if (plans.some(row => row.id !== current.id && row.name.toLowerCase() === current.name.toLowerCase()))
    return invalid("duplicate_plan")
  const goals = input.goal === undefined ? plan?.goals : changeGoal(plan, today, input.goal)
  return { ...current, goals, replacement, updatedAt: after(now, plan?.updatedAt) } satisfies BalancePlan
}

const scopes = { create: "add_habits", update: "edit_habits", log: "log_completions" } as const

async function write(request: Request, action: keyof typeof scopes) {
  const user = await authorizeIntegration(request, scopes[action])
  if (user instanceof NextResponse) return user
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) return invalid("invalid_balance_input")
  const { timeZone, ...fields } = body
  if (timeZone !== undefined && !isTimeZone(timeZone)) return invalid("invalid_time_zone")
  const parsed = command.safeParse({ ...fields, action })
  if (!parsed.success) return invalid("invalid_balance_input")
  const input = parsed.data
  const today = userToday(request, user.data, undefined, timeZone)
  // Lock the same account row as tracker sync and touch only Balance + its sync timestamp.
  const result = await getDb().begin(async tx => {
    const [row] = await tx`SELECT data->'balance' AS balance FROM habit_users WHERE id = ${user.userId} FOR UPDATE`
    if (!row) return { response: NextResponse.json({ error: "missing_account" }, { status: 404 }) }
    const rows: Balance = row.balance ?? []
    const now = new Date().toISOString()
    const changed = applyCommand(user, rows, input, today, now)
    if (changed instanceof NextResponse) return { response: changed }
    const updated = input.action === "create" ? [...rows, changed] : rows.map(r => r.id === changed.id ? changed : r)
    await tx`UPDATE habit_users SET data = jsonb_set(
      jsonb_set(data, '{balance}', ${JSON.stringify(updated)}::jsonb), '{lastUpdated}', to_jsonb(${now}::text)
    ), updated_at = NOW() WHERE id = ${user.userId}`
    return { saved: changed }
  })
  if (result.response) return result.response
  const date = input.action === "log" ? input.date ?? today : today
  const t = messages(user)
  const readable = canRead(user)
  const say = formatMessage(t.voice[action], {
    name: readable || input.action === "create" ? result.saved.name : input.plan, date,
  })
  return NextResponse.json({
    ok: true, date, say,
    ...(readable && { plan: balanceSnapshot(result.saved, date) }),
  })
}

export const BALANCE_HANDLERS = {
  get_balance: read,
  create_balance_plan: (request: Request) => write(request, "create"),
  update_balance_plan: (request: Request) => write(request, "update"),
  log_balance: (request: Request) => write(request, "log"),
}
