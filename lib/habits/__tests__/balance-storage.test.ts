import { beforeEach, describe, expect, it, vi } from "vitest"
import { applyProfileUpdate } from "@/lib/habits/api/profile"
import { freshStorageData } from "@/lib/habits/default-data"
import type { StorageData } from "@/lib/habits/types"
import { POST } from "@/app/api/storage/route"

let local = false
let stored: StorageData

vi.mock("@/lib/habits/app-auth", () => ({ getAuthFromRequest: async () => ({ type: "api-key", apiKey: "owner" }) }))
vi.mock("@/lib/habits/local-storage", () => ({
  isLocalStorageMode: () => local,
  getLocalUser: async () => stored,
  updateLocalUser: async (_key: string, data: StorageData) => {
    stored = data
    return true
  },
}))
vi.mock("@/lib/habits/optimized-storage", () => ({
  ensureOptimizedStorageTables: vi.fn(),
  syncOptimizedStorageTables: vi.fn(),
}))
vi.mock("@/lib/habits/db", () => ({
  getDb: () => ({
    begin: (run: (tx: typeof query) => Promise<Response>) => run(query),
  }),
}))

async function query(parts: TemplateStringsArray, value: string) {
  if (parts[0].includes("UPDATE habit_users")) stored = JSON.parse(value)
  return [{ id: 1, data: stored }]
}

const updatedAt = "2026-10-12T11:00:00.000Z"
const plan = {
  id: "0dddb818-7ee1-47d2-846b-4d4f989b2411",
  name: "Sugar", unit: "g", updatedAt, days: { "2026-10-11": { amount: 0, updatedAt } },
}

function save(balance?: StorageData["balance"], preferences?: StorageData["preferences"]) {
  return POST(new Request("https://liberture.test/api/storage", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Merge-Strategy": "smart" },
    body: JSON.stringify({ ...freshStorageData(), balance, preferences }),
  }))
}

it("accepts Balance as the preferred habits layout", () => {
  const result = applyProfileUpdate({ profile: {}, preferences: {} }, { habitsLayout: "balance" }, [], updatedAt)
  expect(result).toMatchObject({ preferences: { habitsLayout: "balance" } })
})

describe.each(["local", "database"])("Balance smart saves in %s mode", mode => {
  beforeEach(() => {
    local = mode === "local"
    stored = { ...freshStorageData(), balance: [plan] }
  })

  it("preserves records on an old client save and merges a separate check-in without completions", async () => {
    expect((await save()).status).toBe(200)
    expect(stored.balance).toEqual([plan])
    const days = { "2026-10-12": { amount: 2.25, swap: { name: "Walk", outcome: "yes" as const }, updatedAt } }
    const response = await save([{ ...plan, days }])
    expect(response.status).toBe(200)
    expect((await response.json()).data.balance).toEqual([{ ...plan, days: { ...plan.days, ...days } }])
    expect(stored.habits).toEqual([])
    expect(stored.completions).toEqual([])
  })

  it("accepts ordered dashboard choices and rejects duplicates before changing storage", async () => {
    const item = { kind: "without" as const, id: plan.id }
    expect((await save([plan], { habitsLayout: "dashboard", dashboard: [item] })).status).toBe(200)
    expect(stored.preferences?.dashboard).toEqual([item])
    expect((await save([], { dashboard: [item, item] })).status).toBe(400)
    expect(stored.preferences?.dashboard).toEqual([item])
    expect(stored.balance).toEqual([plan])
  })

  it("rejects invalid amounts before persisting anything", async () => {
    expect((await save([{ ...plan, days: { "2026-10-11": { updatedAt, amount: -1 } } }])).status).toBe(400)
    expect(stored.balance).toEqual([plan])
  })
})
