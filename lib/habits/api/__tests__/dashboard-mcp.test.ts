import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextResponse } from "next/server"
import { callMcpTool, MCP_TOOLS } from "../mcp-tools"
import { readResource } from "../mcp-resources"
import { buildSpokenSummary } from "../assistant"
import { freshStorageData } from "../../default-data"
import { activePlans } from "../../balance"
import type { ApiPermissions, ApiScope } from "../../api-scopes"
import type { StorageData } from "../../types"

const state = vi.hoisted(() => ({
  data: {} as StorageData & { integrationPermissions: ApiPermissions },
  writes: 0, habit: vi.fn(),
}))
vi.mock("@/lib/habits/integration-auth", () => ({
  authorizeIntegration: async (_req: Request, scope: ApiScope) => state.data.integrationPermissions[scope] === false
    ? NextResponse.json({ code: "scope_disabled" }, { status: 403 }) : { userId: 9, data: state.data },
}))
vi.mock("@/app/api/v1/completions/toggle/route", () => ({ POST: state.habit }))
vi.mock("@/app/api/v1/completions/log/route", () => ({ POST: state.habit }))
vi.mock("@/lib/habits/db", () => ({
  getDb: () => ({
    begin: (run: (tx: unknown) => unknown) => run(async (parts: TemplateStringsArray, ...args: unknown[]) => {
      const sql = parts.join("")
      expect(args.at(-1)).toBe(9)
      if (sql.includes("FOR UPDATE")) return [{ data: state.data, balance: state.data.balance }]
      expect(sql).toContain("UPDATE habit_users")
      const key = sql.includes("'{preferences}'") ? "preferences" : "balance"
      state.data[key] = JSON.parse(String(args[0]))
      state.writes++
      return []
    }),
  }),
}))

const call = async (id: string, args: Record<string, unknown> = {}) =>
  (await callMcpTool(id, args, "hta_test", "https://liberture.test"))!
const date = "2026-03-08"
const id = "bba3422c-97be-408e-88b2-0619769a91d6"
const widgets = [
  { kind: "replace", source: "azucar" }, { kind: "reduce", source: id }, { kind: "habit", source: "Walk" },
]
const replace = { position: 1, id, kind: "replace", replacement: "Fruta", swap: "yes" }
const reduce = { position: 2, id, kind: "reduce", amount: 0 }
const habit = { position: 3, id: "walk", kind: "habit", completed: true }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-03-09T01:00:00Z"))
  state.data = {
    ...freshStorageData(), integrationPermissions: {},
    preferences: { language: "es", weekStartsOn: 0, timeZone: "America/Argentina/Buenos_Aires" },
    habits: [{ id: "walk", name: "Walk", createdAt: "2026-01-01T00:00:00Z", color: "blue", time: "08:00", schedule: { type: "daily" } }],
    balance: [{ id, name: "Azúcar", unit: "g", updatedAt: new Date().toISOString(), days: {},
      goals: { [date]: { limit: 15, daysPerWeek: 5 } }, replacement: { name: "Fruta" } }],
  }
  state.writes = 0
  state.habit.mockReset().mockImplementation(async (request: Request) => NextResponse.json(await request.json()))
})
afterEach(() => vi.useRealTimers())

describe("dashboard MCP", () => {
  it("exposes a scoped interactive resource and a structured fallback", async () => {
    const uri = MCP_TOOLS.find(t => t.name === "get_dashboard")?._meta?.["openai/outputTemplate"]
    expect(uri).toBe("ui://widget/liberture-dashboard-v1.html")
    expect(MCP_TOOLS.find(t => t.name === "check_in_widget")?._meta?.["openai/widgetAccessible"]).toBe(true)
    const resource = await readResource(String(uri), "hta_test", "https://liberture.test")
    expect(resource).toMatchObject({ contents: [{ mimeType: "text/html+skybridge", text: expect.stringContaining("check_in_widget") }] })
    expect((await call("get_dashboard")).structuredContent).toMatchObject({ date, automatic: true, due: 3, checkedIn: 0 })
  })

  it("resolves names, stamps only changed settings and uses the ordered list for the daily briefing", async () => {
    const saved = await call("configure_dashboard", { widgets, makeDefault: true })
    expect(saved.isError).toBe(false)
    expect(state.data.preferences).toMatchObject({
      language: "es", weekStartsOn: 0, habitsLayout: "dashboard", fieldsUpdatedAt: { dashboard: expect.any(String) },
      dashboard: [{ id, kind: "replace" }, { id, kind: "reduce" }, { id: "walk", kind: "habit" }],
    })
    expect(buildSpokenSummary(state.data, date)).toContain("1. Azúcar → Fruta")
    expect((await call("configure_dashboard", { widgets: [] })).structuredContent).toMatchObject({ slots: [], automatic: false })
    expect((await call("configure_dashboard", { widgets: null })).structuredContent).toMatchObject({ automatic: true })
    expect(state.data.balance).toHaveLength(1)
  })

  it("keeps the amount unknown for a swap, preserves the swap on zero and uses explicit habit state", async () => {
    await call("configure_dashboard", { widgets })
    expect((await call("check_in_widget", replace)).isError).toBe(false)
    expect(activePlans(state.data.balance)[0].days[date]?.amount).toBeUndefined()
    expect((await call("check_in_widget", reduce)).isError).toBe(false)
    expect(activePlans(state.data.balance)[0].days[date]).toMatchObject({ amount: 0, swap: { outcome: "yes", name: "Fruta" } })
    expect((await call("get_dashboard")).structuredContent).toMatchObject({ checkedIn: 2 })
    expect((await call("check_in_widget", habit)).structuredContent).toMatchObject({ habitId: "walk", completed: true, date })
    expect((await call("check_in_widget", { ...habit, completed: false })).structuredContent).toMatchObject({ completed: false })
  })

  it("forwards a numeric increment to the regular habit logger", async () => {
    state.data.habits[0].dataEntry = { enabled: true, fields: [{ id: "steps", type: "number", label: "Steps", unit: "steps" }] }
    const result = await call("check_in_widget", { position: 1, kind: "habit", id: "walk", value: 20, unit: "steps" })
    expect(result.structuredContent).toMatchObject({ habit: "walk", value: 20, unit: "steps", date })
    expect(state.habit.mock.calls[0][0].url).toContain("/completions/log")
  })

  it("keeps a numeric check-in distinct from completing the habit", async () => {
    state.data.habits[0].dataEntry = { enabled: true, fields: [{ id: "steps", type: "number", label: "Steps", unit: "steps", goalValue: 50 }] }
    state.data.completions = [{ habitId: "walk", date, completed: false, data: { steps: 20 } }]
    const view = await call("get_dashboard")
    expect((view.structuredContent?.slots as unknown[])[0]).toMatchObject({ checkedIn: true, completed: false, progress: "20 / 50 steps" })
  })

  it("rejects stale order, changed replacements, missing answers, wrong units and future dates", async () => {
    await call("configure_dashboard", { widgets })
    for (const input of [
      { ...replace, position: 2 }, { ...replace, replacement: "Water" }, { ...replace, amount: 0 },
      { ...reduce, amount: undefined }, { ...reduce, unit: "oz" }, { ...reduce, date: "2026-03-09" },
      { ...habit, completed: undefined }, { ...habit, amount: 0 },
    ]) expect((await call("check_in_widget", input)).isError).toBe(true)
    expect(state.writes).toBe(1)
    expect(state.habit).not.toHaveBeenCalled()
  })

  it("rejects duplicate and oversized sets and asks for clarification on ambiguous names", async () => {
    state.data.habits.push({ ...state.data.habits[0], id: "other" })
    expect((await call("configure_dashboard", { widgets })).structuredContent).toMatchObject({ code: "ambiguous" })
    for (const list of [[widgets[0], widgets[0]], Array(7).fill(widgets[0])]) {
      expect((await call("configure_dashboard", { widgets: list })).isError).toBe(true)
    }
    expect(state.writes).toBe(0)
  })

  it("requires read plus the appropriate write permission", async () => {
    state.data.integrationPermissions = { read: false }
    expect((await call("get_dashboard")).isError).toBe(true)
    expect((await call("configure_dashboard", { widgets })).isError).toBe(true)
    expect((await call("check_in_widget", reduce)).isError).toBe(true)
    state.data.integrationPermissions = { settings: false, log_completions: false }
    expect((await call("configure_dashboard", { widgets })).isError).toBe(true)
    expect((await call("get_dashboard")).structuredContent?.canLog).toBe(false)
    expect((await call("check_in_widget", reduce)).isError).toBe(true)
    expect(state.writes).toBe(0)
  })
})
