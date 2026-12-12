import { expect, it, vi } from "vitest"
import { plannerRead, rescheduleTodo } from "../api/planner-mcp"
import { PUT } from "@/app/api/v1/calendar/[id]/route"

vi.mock("../integration-auth", () => ({
  authorizeIntegration: async () => ({ data: {
    preferences: { timeZone: "America/Argentina/Buenos_Aires" },
    todos: [{ id: "one", title: "Write" }, { id: "two", title: "Read" }],
    calendarEvents: [
      { id: "block", todoId: "one", startsAt: "2090-04-05T12:00Z", endsAt: "2090-04-05T13:00Z" },
      { id: "meeting", startsAt: "2090-04-05T14:00Z", endsAt: "2090-04-05T15:00Z" },
    ],
  } }),
}))
vi.mock("@/app/api/v1/calendar/[id]/route", () => ({
  PUT: vi.fn(async (request: Request) => new Response(await request.text())),
}))

it("returns free slots and adds proposals only for plan_day", async () => {
  for (const tool of ["find_free_slots", "plan_day"]) {
    const response = await plannerRead(new Request("https://example.org/calendar/" + tool + "?date=2090-04-05"))
    const result = await response.json()
    expect(result.slots[0].startsAt).toBe("2090-04-05T13:00:00.000Z")
    if (tool === "plan_day") expect(result.suggestions[0].todoId).toBe("two")
    else expect(result.suggestions).toBeUndefined()
  }
  expect(PUT).not.toHaveBeenCalled()
})

it("rejects overlapping moves and reuses the linked event ID for a free slot", async () => {
  const move = (time: string) => rescheduleTodo(new Request("https://example.org/calendar/reschedule", {
    method: "POST", body: JSON.stringify({ todo: "Write", startsAt: "2090-04-05T" + time }),
  }))
  expect((await move("11:00")).status).toBe(409)
  const response = await move("10:00")
  expect(await response.json()).toEqual({ startsAt: "2090-04-05T13:00:00.000Z" })
  expect(PUT).toHaveBeenCalledTimes(1)
  expect(vi.mocked(PUT).mock.calls[0][0].url).toContain("/calendar/block")
})
