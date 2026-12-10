import { describe, expect, it, vi } from "vitest"
import { pomodoroRequest, type Pomodoro } from "../pomodoro"
import { getDb } from "../db"
import { sendPush } from "../push"

vi.mock("../db", () => ({ getDb: vi.fn() }))
vi.mock("../push", () => ({ sendPush: vi.fn(async () => ({ sent: 1, failed: 0, removed: 0 })) }))

function setup(notifications = true) {
  let state: Pomodoro | undefined
  const sql = async (parts: TemplateStringsArray, ...values: unknown[]) => {
    const query = parts.join("?")
    if (query.includes("FROM habit_users")) return [{ preferences: { language: "es", notifications } }]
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
    expect((await pomodoroRequest(42, request)).status).toBe(200)
  }
}

describe("Pomodoro start push", () => {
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
