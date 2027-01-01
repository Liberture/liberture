import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextResponse } from "next/server"
import { callMcpTool, MCP_TOOLS } from "../mcp-tools"
import { compareSync } from "../connector-sync"
import { MCP_TOOL_NAMES } from "../operations"
import { buildSpokenSummary } from "../assistant"
import { balanceSchema, type Balance } from "../../balance"
import type { ApiPermissions, ApiScope } from "../../api-scopes"
import type { StorageData } from "../../types"

const state = vi.hoisted(() => ({ balance: [] as Balance, permissions: {} as ApiPermissions, writes: 0 }))

vi.mock("@/lib/habits/integration-auth", () => ({
  authorizeIntegration: async (_req: Request, scope: ApiScope) => state.permissions[scope] === false
    ? NextResponse.json({ code: "scope_disabled" }, { status: 403 })
    : { userId: 7, data: {
      balance: state.balance, habits: [{ id: "h1", name: "Walk" }],
      preferences: { timeZone: "America/Argentina/Buenos_Aires", language: "es" },
      integrationPermissions: state.permissions,
    } },
}))

vi.mock("@/lib/habits/db", () => ({
  getDb: () => ({
    begin: (run: (tx: unknown) => unknown) => run(async (sql: TemplateStringsArray, ...args: unknown[]) => {
      expect(args.at(-1)).toBe(7)
      if (sql.join("").includes("FOR UPDATE")) return [{ balance: state.balance }]
      expect(sql.join("")).toContain("UPDATE habit_users")
      state.balance = balanceSchema.parse(JSON.parse(String(args[0])))
      state.writes++
      return []
    }),
  }),
}))

const call = async (id: string, args: Record<string, unknown> = {}) =>
  (await callMcpTool(id, args, "hta_test", "https://liberture.test"))!
const goal = { limit: 10, daysPerWeek: 5, reduction: { by: 2, until: 4 } }
const create = { name: "Azúcar", unit: "g", goal, replacement: "Fruta" }
const today = "2026-03-08"

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-03-09T01:00:00Z"))
  state.balance = []
  state.permissions = {}
  state.writes = 0
})
afterEach(() => { vi.useRealTimers() })

describe("Balance over MCP", () => {
  it("shows new tools on an older connection and applies the four existing permissions", async () => {
    const names = ["get_balance", "create_balance_plan", "update_balance_plan", "log_balance"]
    const stale = compareSync({
      key: "conn:test", toolsVersion: "old", toolNames: MCP_TOOL_NAMES.filter(n => !names.includes(n)),
      toolCount: MCP_TOOL_NAMES.length - 4, syncCount: 1, syncedAt: "", firstSyncedAt: "",
    })
    expect(stale.newTools.sort()).toEqual([...names].sort())
    const scopes = ["read", "add_habits", "edit_habits", "log_completions"] as const
    for (const [index, id] of names.entries()) {
      const scope = scopes[index]
      expect(MCP_TOOLS.find(t => t.name === id)?.securitySchemes[0].scopes).toContain(scope)
      state.permissions = { [scope]: false }
      const result = await call(id)
      expect(result.isError).toBe(true)
      expect(result.content[0].text).toContain("scope_disabled")
    }
    expect(state.writes).toBe(0)
  })

  it("uses the saved local day, credits swaps separately, and replaces a day's total on retries", async () => {
    const result = await call("create_balance_plan", create)
    expect(result.structuredContent).toMatchObject({ date: today, plan: { name: "Azúcar", goal: { limit: 10, weekStart: today } } })
    expect(result.content[0].text).toContain("Equilibrio")
    const swap = await call("log_balance", { plan: "azucar", swap: "yes" })
    expect(swap.structuredContent).toMatchObject({ plan: { amount: null, goal: { within: 0, measured: 0 } } })
    for (let i = 0; i < 2; i++) await call("log_balance", { plan: "azucar", amount: 3.25, unit: "g" })
    await call("log_balance", { plan: "azucar", date: "2026-03-07", amount: 0, swap: "unneeded" })
    const report = await call("get_balance", { plan: "azucar", days: 30 })
    expect(report.structuredContent).toMatchObject({ plans: [{
      goal: { within: 1, remainingDays: 4 }, amount: 3.25, swap: { name: "Fruta", outcome: "yes" },
      period: { total: 3.25, days: 30, logged: 2, missing: 28, swaps: 1, opportunities: 1 },
    }] })
    const history = (report.structuredContent!.plans as { history: unknown[] }[])[0].history
    expect(history).toHaveLength(30)
    expect(history[0]).toMatchObject({ amount: null })
    expect((await call("get_today", { format: "json" })).structuredContent).toMatchObject({
      total: 1, balance: [{ name: "Azúcar", amount: 3.25 }],
    })
    expect(buildSpokenSummary({ balance: state.balance } as StorageData, today)).toContain("log_balance")
  })

  it("can change the replacement without rewriting a previous swap or resetting the week", async () => {
    await call("create_balance_plan", create)
    await call("log_balance", { plan: "azucar", swap: "yes", amount: 0 })
    const edit = await call("update_balance_plan", { plan: "azucar", replacementHabit: "walk", timeZone: "UTC" })
    expect(edit.structuredContent).toMatchObject({ date: "2026-03-09", plan: {
      replacement: { name: "Walk", habitId: "h1" }, goal: { weekStart: today, within: 1 },
    } })
    const removed = await call("update_balance_plan", { plan: "azucar", goal: null, timeZone: "UTC" })
    expect(removed.structuredContent).toMatchObject({ plan: { goal: null } })
    const report = await call("get_balance", { plan: "azucar", date: today })
    expect(report.structuredContent).toMatchObject({ plans: [{ daysWithout: 1, swap: { name: "Fruta" }, goal: { within: 1 } }] })
  })

  it("rejects invalid amounts, dates, goals, units and unknown or ambiguous plans without writing", async () => {
    await call("create_balance_plan", create)
    expect((await call("create_balance_plan", create)).isError).toBe(true)
    for (const body of [{}, { amount: -1 }, { amount: 1.234 }, { amount: 1, unit: "kg" },
      { amount: 0, date: "2026-02-30" }, { date: "2026-03-09", amount: 1 }, { swap: "maybe" }]) {
      expect((await call("log_balance", { plan: "azucar", ...body })).isError).toBe(true)
    }
    expect((await call("update_balance_plan", { plan: "azucar", goal: { ...goal, daysPerWeek: 9 } })).isError).toBe(true)
    expect((await call("get_balance", { days: 8 })).isError).toBe(true)
    expect((await call("log_balance", { plan: "azucar", amount: 0, timeZone: "not-a-zone" })).isError).toBe(true)
    expect((await call("log_balance", { plan: "missing", amount: 0 })).structuredContent).toMatchObject({ code: "not_found" })
    await call("create_balance_plan", { name: "Azúcar extra", unit: "g" })
    expect((await call("log_balance", { plan: "azu", amount: 0 })).structuredContent).toMatchObject({ code: "ambiguous" })
    expect((await call("log_balance", { plan: "Azúcar extra", swap: "yes" })).isError).toBe(true)
    expect(state.writes).toBe(2)
  })

  it("does not return prior measures in write responses with read permission off", async () => {
    await call("create_balance_plan", create)
    state.permissions.read = false
    const result = await call("log_balance", { plan: "azucar", amount: 4 })
    expect(result.structuredContent).toMatchObject({ ok: true })
    expect(result.structuredContent).not.toHaveProperty("plan")
    const missing = await call("log_balance", { plan: "missing", amount: 4 })
    expect(missing.isError).toBe(true)
    expect(JSON.stringify(missing)).not.toContain("Azúcar")
  })
})
