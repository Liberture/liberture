import { describe, expect, it } from "vitest"
import { advance, type Pomodoro } from "../pomodoro"

function focusing(): Pomodoro {
  return {
    id: "timer", phase: "focus", focusMinutes: 25, breakMinutes: 5, tags: [], alerts: true,
    deadline: 1_800_000, pausedMs: null, focusMs: 300_000, focusSince: 600_000,
    startedAt: 0, endedAt: null, focusEndedAt: null, pushFocus: false, pushBreak: false,
  }
}

describe("Pomodoro interval reconciliation", () => {
  it("starts the break at the focus deadline and counts only the time spent focusing", () => {
    const timer = focusing()
    advance(timer, 1_810_000)
    expect(timer).toMatchObject({ phase: "break", focusMs: 1_500_000, deadline: 2_100_000 })
  })

  it("settles both phases at their deadlines when nobody checks the timer until later", () => {
    const timer = focusing()
    advance(timer, 3_000_000)
    advance(timer, 4_000_000)
    expect(timer).toMatchObject({ phase: "completed", endedAt: 2_100_000, deadline: null, focusMs: 1_500_000 })
  })

  it("does not advance a paused phase", () => {
    const timer = { ...focusing(), deadline: null, pausedMs: 1_200_000, focusSince: null }
    advance(timer, 4_000_000)
    expect(timer).toMatchObject({ phase: "focus", pausedMs: 1_200_000, focusMs: 300_000 })
  })
})
