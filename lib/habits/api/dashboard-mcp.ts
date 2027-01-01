import { NextResponse } from "next/server"
import { z } from "zod"
import { POST as logHabit } from "@/app/api/v1/completions/toggle/route"
import { POST as logValue } from "@/app/api/v1/completions/log/route"
import { translations } from "@/lib/translations"
import { authorizeIntegration } from "../integration-auth"
import { hasScope, scopeDeniedMessage } from "../api-scopes"
import { getDb } from "../db"
import { stampChangedFields } from "../habit-sync"
import { balanceAmount } from "../balance"
import { DASHBOARD_SIZE, dashboardSchema, dashboardSnapshot, widgetChoices, widgetKinds, type Widget } from "../dashboard"
import type { StorageData } from "../types"
import { BALANCE_HANDLERS } from "./balance-mcp"
import { dashboardReport } from "./dashboard-summary"
import { findItemByName, forwardRequest } from "./find-item"
import { isTimeZone, userToday } from "./time-zone"

const configuration = z.strictObject({
  widgets: z.array(z.strictObject({
    kind: z.enum(widgetKinds), source: z.string().trim().min(1),
  })).max(DASHBOARD_SIZE).nullable(),
  makeDefault: z.boolean().optional(),
})
const checkIn = z.strictObject({
  position: z.number().int().min(1).max(DASHBOARD_SIZE), id: z.string().min(1), kind: z.enum(widgetKinds),
  date: z.iso.date().optional(), timeZone: z.string().refine(isTimeZone).optional(),
  completed: z.boolean().optional(), value: z.number().optional(), unit: z.string().trim().min(1).optional(),
  amount: balanceAmount.optional(), swap: z.enum(["yes", "no", "unneeded"]).optional(),
  replacement: z.string().optional(),
})

const permissions = (data: StorageData) => (data as { integrationPermissions?: unknown }).integrationPermissions
const invalid = () => NextResponse.json({ error: "invalid_dashboard_input" }, { status: 400 })
const stale = () => NextResponse.json({ error: "stale_widget" }, { status: 409 })

async function read(request: Request) {
  const user = await authorizeIntegration(request, "read")
  if (user instanceof NextResponse) return user
  const params = new URL(request.url).searchParams
  const zone = params.get("timeZone")
  if (zone && !isTimeZone(zone)) return invalid()
  const today = userToday(request, user.data, undefined, zone)
  const date = params.get("date") ?? today
  if (date > today || !z.iso.date().safeParse(date).success) return invalid()
  return NextResponse.json({
    ...dashboardReport(user.data, date, today), timeZone: zone ?? undefined,
    canLog: hasScope(permissions(user.data), "log_completions"),
  })
}

async function configure(request: Request) {
  const user = await authorizeIntegration(request, "settings")
  if (user instanceof NextResponse) return user
  if (!hasScope(permissions(user.data), "read")) {
    return NextResponse.json({ code: "scope_disabled", scope: "read", message: scopeDeniedMessage("read") }, { status: 403 })
  }
  const parsed = configuration.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return invalid()
  const { widgets, makeDefault } = parsed.data
  return getDb().begin(async tx => {
    const [row] = await tx`SELECT data FROM habit_users WHERE id = ${user.userId} FOR UPDATE`
    if (!row) return stale()
    const data: StorageData = row.data
    if (!hasScope(permissions(data), "settings") || !hasScope(permissions(data), "read")) {
      return NextResponse.json({ code: "scope_disabled" }, { status: 403 })
    }
    const today = userToday(request, data)
    const choices = widgetChoices(data, today)
    const items: Widget[] = []
    for (const { kind, source } of widgets ?? []) {
      const found = findItemByName<{ id: string; name: string }>(choices[kind], source, item => item.name,
        kind === "habit" ? "habit" : "Balance plan")
      if (found instanceof NextResponse) return found
      items.push({ id: found.id, kind })
    }
    const selected = dashboardSchema.safeParse(widgets === null ? null : items)
    if (!selected.success) return invalid()
    const now = new Date().toISOString()
    const preferences = stampChangedFields(data.preferences, {
      ...data.preferences, dashboard: selected.data, ...(makeDefault && { habitsLayout: "dashboard" as const }),
    }, now)
    await tx`UPDATE habit_users SET data = jsonb_set(
      jsonb_set(data, '{preferences}', ${JSON.stringify(preferences)}::jsonb), '{lastUpdated}', to_jsonb(${now}::text)
    ), updated_at = NOW() WHERE id = ${user.userId}`
    const report = dashboardReport({ ...data, preferences }, today)
    return NextResponse.json({ ...report, ok: true, say: translations[report.locale].habits.app.dashboard.saved })
  })
}

async function log(request: Request) {
  const user = await authorizeIntegration(request, "read")
  if (user instanceof NextResponse) return user
  const parsed = checkIn.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return invalid()
  const { position, id, kind, timeZone, completed, value, amount, unit, swap, replacement } = parsed.data
  const today = userToday(request, user.data, undefined, timeZone)
  const date = parsed.data.date ?? today
  if (date > today) return invalid()
  const slot = dashboardSnapshot(user.data, date, today).slots[position - 1]
  if (!slot?.available || !slot.due || slot.id !== id || slot.kind !== kind) return stale()

  // Delegate every write to the existing scoped handlers, including their own permission checks.
  if (slot.kind === "habit") {
    if (amount !== undefined || swap || replacement !== undefined) return invalid()
    if (value !== undefined && slot.input === "value") {
      const fields = slot.fields?.filter(f => f.type === "number" && (!unit || f.unit === unit))
      if (fields?.length !== 1) return invalid()
      return logValue(forwardRequest(request, "/api/v1/completions/log", "POST", { habit: id, date, timeZone, value, unit, completed }))
    }
    if (completed === undefined || value !== undefined || unit) return invalid()
    return logHabit(forwardRequest(request, "/api/v1/completions/toggle", "POST", { habitId: id, date, timeZone, completed }))
  }
  if (value !== undefined || completed !== undefined) return invalid()
  if (slot.kind === "replace") {
    if (amount !== undefined || !swap || unit) return invalid()
    if (replacement !== slot.replacement) return stale()
  } else if (amount === undefined || swap || replacement !== undefined) return invalid()
  return BALANCE_HANDLERS.log_balance(forwardRequest(request, "/balance/log", "POST", { plan: id, date, timeZone, amount, swap, unit }))
}

export const DASHBOARD_HANDLERS = { get_dashboard: read, configure_dashboard: configure, check_in_widget: log }
