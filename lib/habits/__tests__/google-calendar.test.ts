import { createHash } from "node:crypto"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { NextRequest, NextResponse } from "next/server"
import { calendarItems, googleDraft } from "@/components/habits/calendar/calendar-utils"
import type { GoogleMode } from "../google-connection"

const { accounts, identity } = vi.hoisted(() => ({
  accounts: new Map<number, { token: string; connectionId?: string }>(),
  identity: { owner: 1 as number | null },
}))
vi.mock("../app-auth", () => ({ verifiedTrackerUserId: async () => identity.owner }))
vi.mock("../integration-auth", () => ({
  authorizeIntegration: async () => ({ userId: 1, data: { preferences: { timeZone: "UTC" } } }),
}))
vi.mock("next-intl/server", () => ({ getTranslations: async () => () => "Liberture" }))
vi.mock("../private-record", () => ({
  privateRecord: async (owner: number, kind: string, initial: { token: string }, action: (data: unknown) => unknown, write: boolean) => {
    expect(kind).toBe("google")
    const data = structuredClone(accounts.get(owner) ?? initial)
    const result = action(data)
    if (write) accounts.set(owner, data)
    return result
  },
}))

const origin = "https://example.org"
const endpoint = `${origin}/api/google-calendar`
const query = `${endpoint}?date=2026-03-08&zone=America%2FNew_York&days=7`
const api = vi.fn()
const json = (body: unknown) => new Response(JSON.stringify(body))
const token = () => json({ access_token: "access" })
const free = () => json({ calendars: { primary: { busy: [] } } })
const choices = () => json({ items: [
  { id: "read", summary: "Read", accessRole: "reader" },
  { id: "me@example.org", summary: "Mine", primary: true, accessRole: "owner" },
  { id: "team@example.org", summary: "Team", accessRole: "writer" },
] })
const remote = {
  id: "event123", etag: '"123"', eventType: "default", summary: "Dentist", organizer: { self: true },
  start: { dateTime: "2026-03-08T11:00:00-04:00" }, end: { dateTime: "2026-03-08T12:00:00-04:00" },
}
const draft = { title: "Lunch", location: "A", start: "2026-03-08T15:00:00.000Z", end: "2026-03-08T16:00:00.000Z" }
const post = (body: unknown, headers: Record<string, string> = {}) => new Request(endpoint, {
  method: "POST", headers: { origin, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
})

beforeEach(() => {
  vi.stubEnv("GOOGLE_CALENDAR_CALLBACK", `${endpoint}/callback`)
  vi.stubEnv("GOOGLE_CALENDAR_ID", "client")
  vi.stubEnv("GOOGLE_CALENDAR_SECRET", "test-secret")
  vi.stubEnv("GOOGLE_CALENDAR_KEY", Buffer.alloc(32, 7).toString("base64"))
  vi.stubEnv("GOOGLE_CALENDAR_SYNC", "on")
  vi.stubGlobal("fetch", api)
  identity.owner = 1
})

afterEach(() => {
  vi.useRealTimers()
  accounts.clear()
  api.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function authorize(mode: GoogleMode = "existing") {
  const { connect, callback, finishLink } = await import("../google-connection")
  const { cookie, url } = await connect(1, mode)
  const params = new URL(url).searchParams
  const scope = params.get("scope")!
  expect(params.get("code_challenge_method")).toBe("S256")
  expect(scope.split(" ").map(s => s.split("/auth/calendar.")[1])).toEqual(mode === "existing"
    ? ["events", "calendarlist.readonly", "events.freebusy"] : mode === "dedicated" ? ["app.created", "freebusy"] : ["freebusy"])
  api.mockResolvedValueOnce(json({ scope, refresh_token: "refresh" }))
  await finishLink(1, callback(cookie, params.get("state")!, "code"))
  const verifier = api.mock.calls.at(-1)![1].body.get("code_verifier")
  expect(createHash("sha256").update(verifier).digest("base64url")).toBe(params.get("code_challenge"))
  return accounts.get(1)!.connectionId!
}

async function selected() {
  const connectionId = await authorize()
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(choices())
  const { POST } = await import("@/app/api/google-calendar/route")
  expect((await POST(post({ action: "select", connectionId, zone: "UTC", calendarId: "me@example.org" }))).status).toBe(200)
  return connectionId
}

it("requires an authenticated tracker owner, same-origin JSON and an explicit server opt-in", async () => {
  vi.stubEnv("GOOGLE_CALENDAR_SYNC", "off")
  const { GET, POST } = await import("@/app/api/google-calendar/route")
  const events = await import("@/app/api/google-calendar/events/route")
  const body = { action: "connect", mode: "existing" }
  identity.owner = null
  expect((await GET(new Request(query))).status).toBe(401)
  expect((await POST(post(body))).status).toBe(401)
  expect((await events.POST(post({}))).status).toBe(401)
  identity.owner = 1
  expect((await GET(new Request(query.replace("days=7", "days=43")))).status).toBe(400)
  expect((await POST(post(body))).status).toBe(403)
  expect((await POST(post({ ...body, mode: "busy" }, { origin: "https://other.example" }))).status).toBe(403)
  expect((await POST(post({ ...body, mode: "busy" }, { origin: "" }))).status).toBe(403)
  expect((await POST(post({ ...body, mode: "busy" }, { "Content-Type": "text/plain" }))).status).toBe(403)
  expect((await POST(post({ ...body, mode: "busy" }))).status).toBe(200)
  expect(api).not.toHaveBeenCalled()
})

it("leaves previously linked calendars in primary availability mode when two-way sync is turned off", async () => {
  const connectionId = await selected()
  vi.stubEnv("GOOGLE_CALENDAR_SYNC", "off")
  vi.resetModules()
  const { GET } = await import("@/app/api/google-calendar/route")
  const { POST } = await import("@/app/api/google-calendar/events/route")
  api.mockClear().mockResolvedValueOnce(token()).mockResolvedValueOnce(free())
  const board = await (await GET(new Request(query))).json()
  expect(board).toMatchObject({ status: "connected", syncEnabled: false, events: [], busy: [] })
  expect(board.target).toBeUndefined()
  expect((await POST(post({ action: "create", connectionId, requestId: crypto.randomUUID(), draft }))).status).toBe(403)
  expect(api).toHaveBeenCalledTimes(2)
  expect(api.mock.calls[1][0]).toMatch(/\/freeBusy$/)
})

it("rejects the consent flow after ten minutes and a returned grant after two minutes, even if cookies are retained", async () => {
  const { connect, callback, finishLink } = await import("../google-connection")
  vi.useFakeTimers()
  const now = Date.now()
  const { cookie, url } = await connect(1, "dedicated")
  const state = new URL(url).searchParams.get("state")!
  const grant = callback(cookie, state, "code")
  vi.setSystemTime(now + 120_000)
  await expect(finishLink(1, grant)).rejects.toMatchObject({ status: 403 })
  await expect(finishLink(1, "")).rejects.toMatchObject({ status: 403 })
  vi.setSystemTime(now + 600_000)
  expect(() => callback(cookie, state, "code")).toThrow()
  expect(api).not.toHaveBeenCalled()
})

it("redirects without credentials, then requires the initiating owner and every requested scope", async () => {
  const { POST } = await import("@/app/api/google-calendar/route")
  const { GET } = await import("@/app/api/google-calendar/callback/route")
  const response = await POST(post({ action: "connect", mode: "existing" }))
  const params = new URL((await response.json()).url).searchParams
  const cookie = response.headers.get("set-cookie")!.split(";")[0]
  const back = await GET(new NextRequest(`${endpoint}/callback?state=${params.get("state")}&code=testcode`, { headers: { cookie } }))
  expect(back.headers.get("location")).toBe(`${origin}/tracker/calendar?google=finish`)
  if (!(back instanceof NextResponse)) throw Error("Expected a redirect")
  const grant = back.cookies.get("calendar-grant")!
  expect(grant).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", maxAge: 120 })
  expect(grant.value).not.toContain("testcode")
  const finish = () => POST(post({ action: "finish" }, { cookie: `calendar-grant=${grant.value}` }))
  identity.owner = 2
  expect((await finish()).status).toBe(403)
  expect(api).not.toHaveBeenCalled()
  identity.owner = 1
  api.mockResolvedValueOnce(json({ scope: "https://www.googleapis.com/auth/calendar.events", refresh_token: "partial" }))
  expect((await finish()).status).toBe(403)
  expect(accounts.get(1)?.token).toBe("")
})

it("invalidates an unfinished authorization when a newer one starts or the owner disconnects", async () => {
  const { connect, callback, disconnect, finishLink } = await import("../google-connection")
  async function begin() {
    const { cookie, url } = await connect(1)
    return callback(cookie, new URL(url).searchParams.get("state")!, "code")
  }
  const first = await begin()
  const next = await begin()
  await expect(finishLink(1, first)).rejects.toMatchObject({ status: 409 })
  await disconnect(1)
  await expect(finishLink(1, next)).rejects.toMatchObject({ status: 409 })
  expect(api).not.toHaveBeenCalled()
})

it("creates a dedicated calendar once, with no calendar list or access to other appointments", async () => {
  const connectionId = await authorize("dedicated")
  const { chooseCalendar, calendarBoard } = await import("../google-calendar")
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ id: "new@group.calendar.google.com" }))
  const choose = () => chooseCalendar(1, connectionId, "Europe/Rome", "Liberture")
  await choose()
  expect(api.mock.calls.at(-1)![0]).toContain("/calendars?fields=id")
  expect(JSON.parse(api.mock.calls.at(-1)![1].body)).toEqual({ summary: "Liberture", timeZone: "Europe/Rome" })
  await expect(choose()).rejects.toMatchObject({ status: 409 })
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ items: [] })).mockResolvedValueOnce(free())
  const board = await calendarBoard(1, "2026-03-08", 7, "Europe/Rome")
  expect(board.target).toEqual({ connectionId, name: "Liberture" })
  expect(api.mock.calls.at(-2)![0]).toContain("/calendars/new%40group.calendar.google.com/events?")
  expect(api.mock.calls.some(([url]) => url.includes("calendarList"))).toBe(false)
})

it("prevents duplicate calendar creation after an ambiguous response and allows disconnect for recovery", async () => {
  const connectionId = await authorize("dedicated")
  const { chooseCalendar, calendarBoard } = await import("../google-calendar")
  const choose = () => chooseCalendar(1, connectionId, "UTC", "Liberture")
  api.mockResolvedValueOnce(token()).mockRejectedValueOnce(Error("timeout"))
  await expect(choose()).rejects.toThrow()
  await expect(choose()).rejects.toMatchObject({ status: 409 })
  expect(api.mock.calls.filter(([url]) => url.includes("/calendars?"))).toHaveLength(1)
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(free())
  expect(await calendarBoard(1, "2026-03-08", 1, "UTC")).toMatchObject({ creating: true, events: [] })
  const { POST } = await import("@/app/api/google-calendar/route")
  api.mockResolvedValueOnce(new Response())
  expect((await POST(post({ action: "disconnect", connectionId }))).status).toBe(200)
  expect(accounts.get(1)).toEqual({ token: "" })
})

it("offers writable calendars only and checks the selection again against Google", async () => {
  const connectionId = await authorize()
  const { chooseCalendar, calendarBoard } = await import("../google-calendar")
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(choices()).mockResolvedValueOnce(free())
  const board = await calendarBoard(1, "2026-03-08", 7, "UTC")
  expect(board.choices?.map(c => c.id)).toEqual(["me@example.org", "team@example.org"])
  expect(board.events).toEqual([])
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(choices())
  await expect(chooseCalendar(1, connectionId, "UTC", "Liberture", "read")).rejects.toMatchObject({ status: 403 })
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(choices())
  await chooseCalendar(1, connectionId, "UTC", "Liberture", "team@example.org")
  const { availability } = await import("../google-availability")
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ calendars: {
    primary: { busy: [] }, "team@example.org": { busy: [{ start: draft.start, end: draft.end }] },
  } }))
  expect(await availability(1, "2026-03-08", "UTC")).toEqual({
    status: "connected", busy: [{ startsAt: draft.start, endsAt: draft.end }],
  })
  expect(api.mock.calls.at(-1)![0]).toMatch(/\/freeBusy$/)
})

it("uses Google availability for assistant planning without sending event details or raw intervals to the assistant", async () => {
  const connectionId = await selected()
  const { plannerRead } = await import("../api/planner-mcp")
  api.mockClear()
  for (const tool of ["plan_day", "find_free_slots"]) {
    api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ calendars: { primary: {
      busy: [{ start: "2090-04-05T08:00:00Z", end: "2090-04-05T11:00:00Z" }],
    } } }))
    const result = await (await plannerRead(new Request(`${origin}/calendar/${tool}?date=2090-04-05`))).json()
    expect(result.googleAvailability).toBe("connected")
    expect(result.slots).toEqual([{ startsAt: "2090-04-05T11:00:00.000Z", endsAt: "2090-04-05T18:00:00.000Z" }])
    expect(JSON.stringify(result)).not.toMatch(/08:00:00|me@example|Mine|busy|token/)
    expect(JSON.stringify(result)).not.toContain(connectionId)
  }
  expect(api.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    "/token", "/calendar/v3/freeBusy", "/token", "/calendar/v3/freeBusy",
  ])
})

it("refreshes a complete range across DST, hides cancelled and declined items and keeps event details out of storage", async () => {
  await selected()
  const { GET } = await import("@/app/api/google-calendar/route")
  const meeting = { ...remote, id: "meeting", attendees: [{ email: "private@example.org" }], description: "private notes" }
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ nextPageToken: "next", items: [remote, meeting,
    { id: "cancelled", status: "cancelled" }, { ...remote, attendees: [{ self: true, responseStatus: "declined" }] },
  ] })).mockResolvedValueOnce(json({ items: [
    { ...remote, id: "allday", start: { date: "2026-03-08" }, end: { date: "2026-03-09" }, transparency: "transparent" },
    { ...remote, id: "repeat", recurringEventId: "series" },
  ] }))
  const response = await GET(new Request(query))
  expect(response.headers.get("cache-control")).toBe("private, no-store")
  const result = await response.json()
  expect(result.events).toMatchObject([
    { id: "event123", readOnly: false, startsAt: draft.start }, { id: "meeting", readOnly: true },
    { id: "allday", free: true, allDay: true, startsAt: "2026-03-08T00:00:00" }, { id: "repeat", readOnly: true },
  ])
  expect(JSON.stringify(result)).not.toMatch(/private notes|private@|refresh|access_token/)
  expect(JSON.stringify(accounts.get(1))).not.toContain("Dentist")
  const params = new URL(api.mock.calls.at(-1)![0]).searchParams
  expect(Object.fromEntries(params)).toMatchObject({ timeMin: "2026-03-08T05:00:00.000Z", timeMax: "2026-03-15T04:00:00.000Z", pageToken: "next", singleEvents: "true" })
  const items = calendarItems([], result.events, result.target, "Untitled")
  expect(googleDraft(items.find(i => i.google?.allDay)!, true)).toMatchObject({ start: "2026-03-08", end: "2026-03-09" })
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ items: [] }))
  expect((await (await GET(new Request(query))).json()).events).toEqual([])
})

it("keeps event writes on the selected calendar and makes retries after a lost create response idempotent", async () => {
  const connectionId = await selected()
  const { POST } = await import("@/app/api/google-calendar/events/route")
  const create = { action: "create", connectionId, requestId: crypto.randomUUID(), draft }
  const id = create.requestId.replaceAll("-", "")
  for (const invalid of [{ ...create, calendarId: "other" }, { ...create, draft: { ...draft, todoId: "x" } },
    { ...create, draft: { ...draft, start: draft.end } }, { ...create, draft: { ...draft, start: "2026-03-08" } }]) {
    expect((await POST(post(invalid))).status).toBe(400)
  }
  identity.owner = 2
  expect((await POST(post(create))).status).toBe(409)
  identity.owner = 1
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ id }))
  expect((await POST(post(create))).status).toBe(204)
  const [url, opts] = api.mock.calls.at(-1)!
  expect(url).toContain("/calendars/me%40example.org/events?")
  expect(JSON.parse(opts.body)).toEqual({ id, summary: "Lunch", location: "A", start: { dateTime: draft.start }, end: { dateTime: draft.end } })
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(json({ ...remote, id, summary: draft.title, location: draft.location }))
  expect((await POST(post(create))).status).toBe(204)
  expect(api.mock.calls.at(-1)![0]).toContain(`/events/${id}?`)
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(json({ ...remote, id, summary: "A different event" }))
  expect((await POST(post(create))).status).toBe(409)
})

it("drops partial ranges when a page fails, the role changes or the page limit is exceeded", async () => {
  await selected()
  const { calendarBoard } = await import("../google-calendar")
  const read = () => calendarBoard(1, "2026-03-08", 42, "UTC")
  const incomplete = () => json({ items: [remote], nextPageToken: "next" })
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(incomplete()).mockResolvedValueOnce(new Response(null, { status: 429 }))
  await expect(read()).resolves.toMatchObject({ status: "unavailable", events: [] })
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ accessRole: "reader", items: [remote] }))
  await expect(read()).resolves.toMatchObject({ status: "unavailable", events: [] })
  api.mockClear().mockResolvedValueOnce(token()).mockImplementation(async () => incomplete())
  await expect(read()).resolves.toMatchObject({ status: "unavailable", events: [] })
  expect(api).toHaveBeenCalledTimes(11)
})

it("edits all-day events as exclusive calendar dates and rejects an implicit time conversion", async () => {
  const connectionId = await selected()
  const { POST } = await import("@/app/api/google-calendar/events/route")
  const edit = { action: "update", connectionId, id: remote.id, etag: remote.etag, draft }
  const event = { ...remote, start: { date: "2026-03-08" }, end: { date: "2026-03-09" } }
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json(event))
  expect((await POST(post(edit))).status).toBe(400)
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json(event)).mockResolvedValueOnce(json({ id: event.id }))
  const dates = { ...draft, start: "2026-03-09", end: "2026-03-11" }
  expect((await POST(post({ ...edit, draft: dates }))).status).toBe(204)
  expect(JSON.parse(api.mock.calls.at(-1)![1].body)).toMatchObject({ start: { date: dates.start }, end: { date: dates.end } })
})

it("checks the current event and sends conditional edits and deletes without overwriting unrelated Google fields", async () => {
  const connectionId = await selected()
  const { POST } = await import("@/app/api/google-calendar/events/route")
  const remove = { action: "delete", connectionId, id: remote.id, etag: remote.etag }
  const edit = { ...remove, action: "update", draft }
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json(remote)).mockResolvedValueOnce(json({ id: remote.id }))
  expect((await POST(post(edit))).status).toBe(204)
  const patch = api.mock.calls.at(-1)![1]
  expect(patch).toMatchObject({ method: "PATCH", headers: { "If-Match": remote.etag } })
  expect(Object.keys(JSON.parse(patch.body)).sort()).toEqual(["end", "location", "start", "summary"])
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json(remote)).mockResolvedValueOnce(new Response(null, { status: 204 }))
  expect((await POST(post(remove))).status).toBe(204)
  expect(api.mock.calls.at(-1)![1]).toMatchObject({ method: "DELETE", headers: { "If-Match": remote.etag } })
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json(remote)).mockResolvedValueOnce(new Response(null, { status: 412 }))
  expect((await POST(post(edit))).status).toBe(409)
})

it("refuses protected events, stale versions and stale connections, including when revocation fails", async () => {
  const connectionId = await selected()
  const { POST } = await import("@/app/api/google-calendar/events/route")
  const remove = { action: "delete", connectionId, id: remote.id, etag: remote.etag }
  for (const protectedFields of [{ attendees: [{ self: true }] }, { organizer: { self: false } }, { recurrence: ["series"] },
    { recurringEventId: "series" }, { locked: true }, { eventType: "birthday" }]) {
    api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ ...remote, ...protectedFields }))
    expect((await POST(post(remove))).status).toBe(403)
  }
  api.mockResolvedValueOnce(token()).mockResolvedValueOnce(json({ ...remote, etag: '"124"' }))
  expect((await POST(post(remove))).status).toBe(409)
  expect((await POST(post({ ...remove, etag: "*" }))).status).toBe(400)
  expect(api.mock.calls.some(([, init]) => init.method === "DELETE")).toBe(false)
  const { disconnect } = await import("../google-connection")
  api.mockResolvedValueOnce(new Response(null, { status: 500 }))
  await expect(disconnect(1, connectionId)).rejects.toThrow()
  expect(accounts.get(1)).toEqual({ token: "" })
  await selected()
  await expect(disconnect(1, connectionId)).rejects.toMatchObject({ status: 409 })
  expect((await POST(post(remove))).status).toBe(409)
})
