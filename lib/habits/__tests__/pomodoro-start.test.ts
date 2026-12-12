import { describe, expect, it, vi } from "vitest"
import { pomodoroRequest, type Pomodoro } from "../pomodoro"
import { getDb } from "../db"
import { sendPush } from "../push"

vi.mock("next/server", async importOriginal => ({
  ...await importOriginal<typeof import("next/server")>(),
  after: (callback: () => void) => callback(),
}))
vi.mock("../db", () => ({ getDb: vi.fn() }))
vi.mock("../push", () => ({ sendPush: vi.fn(async () => ({ sent: 1, failed: 0, removed: 0 })) }))

function setup(notifications = true) {
  let state: Pomodoro | undefined
  const sql = async (parts: TemplateStringsArray, ...values: unknown[]) => {
    const query = parts.join("?")
    if (query.includes("FROM habit_users")) return [{ preferences: { language: "es", notifications } }]
    if (query.includes("FROM habit_todos")) return values[1] === "task" ? [{ id: "task" }] : []
    if (query.includes("SELECT state")) return state ? [{ state: structuredClone(state) }] : []
    if (query.includes("INSERT INTO habit_pomodoros")) state = JSON.parse(String(values[2]))
    return []
  }
  vi.clearAllMocks()
  vi.mocked(getDb).mockReturnValue({ begin: async (run: (transaction: typeof sql) => Promise<unknown>) => run(sql) } as unknown as ReturnType<typeof getDb>)
  return async (action: string, options = {}) => {
    const request = new Request("https://example.org/api/tracker/pomodoro", {
      method: "POST", body: JSON.stringify({ action, ...options }),
    })
    const response = await pomodoroRequest(42, request)
    expect(response.status).toBe(200)
    return response.json()
  }
}

describe("Pomodoro start push", () => {
  it("starts a linked session and preserves the task through pause and resume", async () => {
    const command = setup()
    expect((await command("start", { todoId: "task" })).session.todoId).toBe("task")
    await command("pause")
    expect((await command("resume")).session.todoId).toBe("task")
    expect(sendPush).toHaveBeenCalledTimes(1)
  })

  it("sends a localized push when creating a running timer", async () => {
    const command = setup()
    await command("create", { focusMinutes: 12 })
    expect(sendPush).toHaveBeenCalledExactlyOnceWith(42, expect.objectContaining({
      body: "Sesión de concentración iniciada · 12 min", url: "/tracker/todos",
    }))
  })

  it("waits for a draft to start and skips repeated starts and resumes", async () => {
    const command = setup()
    await command("create", { start: false })
    expect(sendPush).not.toHaveBeenCalled()
    await command("start")
    await command("start")
    await command("pause")
    await command("resume")
    expect(sendPush).toHaveBeenCalledTimes(1)
  })

  it.each([[false, true], [true, false]])("respects notification and timer settings (%s, %s)", async (notifications, alerts) => {
    const command = setup(notifications)
    await command("create", { alerts })
    expect(sendPush).not.toHaveBeenCalled()
  })
})
