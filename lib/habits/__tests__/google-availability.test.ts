import { expect, it, vi, afterEach } from "vitest"
import { planDay } from "../planner"

const tokens = vi.hoisted(() => new Map<number, { token: string }>())
vi.mock("../private-record", () => ({
  privateRecord: (
    owner: number,
    _: string,
    initial: { token: string },
    action: (record: { token: string }) => unknown,
  ) => {
    if (!tokens.has(owner)) tokens.set(owner, initial)
    return action(tokens.get(owner)!)
  },
}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
  tokens.clear()
})

it("binds Google credentials to the owner, subtracts busy time, and degrades on refresh failure", async () => {
  for (const field of ["ID", "SECRET"]) vi.stubEnv("GOOGLE_CALENDAR_" + field, "test")
  vi.stubEnv("GOOGLE_CALENDAR_CALLBACK", "https://example.org/api/google-calendar/callback")
  vi.stubEnv("GOOGLE_CALENDAR_KEY", Buffer.alloc(32, 11).toString("base64"))
  const { connect, callback, finishLink, disconnect, googleAccount } = await import("../google-connection")
  const { availability } = await import("../google-availability")
  const { cookie, url } = await connect(1)
  const params = new URL(url).searchParams
  expect(params.get("scope")).toBe("https://www.googleapis.com/auth/calendar.freebusy")
  const json = (body: unknown) => new Response(JSON.stringify(body))
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json({ refresh_token: "secret-token", scope: params.get("scope") }))
    .mockResolvedValueOnce(json({ access_token: "access" }))
    .mockResolvedValueOnce(
      json({ calendars: { primary: { busy: [{ start: "2030-05-01T09:00Z", end: "2030-05-01T11:00Z" }] } } }),
    )
    .mockResolvedValueOnce(json({ access_token: "access" }))
    .mockResolvedValueOnce(json({ calendars: { primary: { busy: [] } } }))
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(new Response())
  vi.stubGlobal("fetch", fetch)
  expect(() => callback(cookie, "other", "code")).toThrow()
  const grant = callback(cookie, params.get("state")!, "code")
  await expect(finishLink(2, grant)).rejects.toThrow()
  await finishLink(1, grant)
  await expect(finishLink(1, grant)).rejects.toThrow()
  expect(tokens.get(1)?.token).not.toContain("secret-token")
  expect((await availability(2, "2030-05-01", "UTC")).status).toBe("disconnected")
  tokens.set(2, { token: tokens.get(1)!.token })
  expect((await availability(2, "2030-05-01", "UTC")).status).toBe("unavailable")
  const { busy } = await availability(1, "2030-05-01", "UTC")
  expect(JSON.parse(fetch.mock.calls.at(-1)?.[1].body).timeMax).toBe("2030-05-02T00:00:00.000Z")
  expect(planDay("2030-05-01", [], busy, { timeZone: "UTC" }, 0).slots[0].startsAt).toBe(
    "2030-05-01T11:00:00.000Z",
  )
  // A six-week board spanning daylight saving time still ends at local midnight.
  await availability(1, "2026-03-01", "America/New_York", 42)
  expect(JSON.parse(fetch.mock.calls.at(-1)?.[1].body)).toEqual({
    timeMin: "2026-03-01T05:00:00.000Z",
    timeMax: "2026-04-12T04:00:00.000Z",
    items: [{ id: "primary" }],
  })
  expect((await availability(1, "2030-05-01", "UTC")).status).toBe("unavailable")
  await disconnect(1, (await googleAccount(1)).connectionId)
  expect(fetch.mock.calls.at(-1)?.[0]).toBe("https://oauth2.googleapis.com/revoke")
  expect(tokens.get(1)?.token).toBe("")
})
