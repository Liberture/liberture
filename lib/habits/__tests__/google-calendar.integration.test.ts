import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { getDb } from "../db"
import { createNostrSessionsTable } from "../db-migrate"
import { createSession, SESSION_COOKIE_NAME } from "../nostr/session-store"

// A fresh, disposable database. Only the requests to Google are simulated.
const url = process.env.LIBERTURE_CALENDAR_TEST_URL
const origin = "http://localhost:3000"
const key = `ht_${randomBytes(32).toString("hex")}`
const pubkey = randomBytes(32).toString("hex")

describe.skipIf(!url)("calendar account isolation in PostgreSQL", () => {
  let sql: ReturnType<typeof getDb>
  beforeAll(async () => {
    const target = new URL(url!)
    if (!["localhost", "127.0.0.1"].includes(target.hostname) || !/^\/liberture_calendar_test_[a-z0-9_]+$/.test(target.pathname)) {
      throw Error("Expected a disposable local calendar database")
    }
    vi.stubEnv("DATABASE_URL", url!)
    vi.stubEnv("LIBERTURE_MANAGED_AUTH", "false")
    vi.stubEnv("GOOGLE_CALENDAR_CALLBACK", `${origin}/api/google-calendar/callback`)
    vi.stubEnv("GOOGLE_CALENDAR_ID", "test")
    vi.stubEnv("GOOGLE_CALENDAR_SECRET", "test")
    vi.stubEnv("GOOGLE_CALENDAR_KEY", randomBytes(32).toString("base64"))
    vi.stubEnv("GOOGLE_CALENDAR_SYNC", "on")
    sql = getDb()
    await sql`CREATE TABLE habit_users (id serial PRIMARY KEY, api_key text UNIQUE, nostr_pubkey text UNIQUE, data jsonb DEFAULT '{}')`
    await sql`CREATE TABLE tracker_private (owner int REFERENCES habit_users(id) ON DELETE CASCADE, kind text, value jsonb, PRIMARY KEY (owner,kind))`
    await sql`INSERT INTO habit_users(api_key, nostr_pubkey) VALUES (${key},NULL),('nostr_test',${pubkey})`
    await createNostrSessionsTable()
  })
  afterAll(async () => {
    if (sql) await sql.end()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("isolates a Nostr session from a legacy key, serializes setup and removes the link on deletion", async () => {
    const { GET } = await import("@/app/api/google-calendar/route")
    const { callback, connect, finishLink, googleAccount } = await import("../google-connection")
    const { chooseCalendar } = await import("../google-calendar")
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    const { cookie, url: consent } = await connect(2, "dedicated")
    const params = new URL(consent).searchParams
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ refresh_token: "test-credential", scope: params.get("scope") })))
    await finishLink(2, callback(cookie, params.get("state")!, "code"))
    const id = (await googleAccount(2)).connectionId!
    const read = (headers: HeadersInit) => GET(new Request(`${origin}/api/google-calendar?date=2026-12-30&zone=UTC`, { headers }))
    expect((await (await read({ authorization: `Bearer ${key}` })).json()).status).toBe("disconnected")
    expect((await read({ authorization: "Bearer hti_test" })).status).toBe(401)
    fetch.mockImplementation(async (url: string) => new Response(url.endsWith("/token") ? '{"access_token":"access"}' : '{"id":"dedicated"}'))
    const choose = () => chooseCalendar(2, id, "UTC", "Liberture")
    const results = await Promise.allSettled([choose(), choose()])
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1)
    expect(fetch.mock.calls.filter(([url]) => url.includes("/calendars?"))).toHaveLength(1)
    fetch.mockReset()
    fetch.mockResolvedValueOnce(new Response('{"access_token":"access"}')).mockResolvedValueOnce(new Response('{"items":[]}'))
      .mockResolvedValueOnce(new Response('{"calendars":{"primary":{"busy":[]}}}'))
    const session = await createSession(pubkey)
    const owner = await read({ cookie: `${SESSION_COOKIE_NAME}=${session}` })
    expect(await owner.json()).toMatchObject({ status: "connected", target: { connectionId: id, name: "Liberture" } })
    const [record] = await sql`SELECT value FROM tracker_private WHERE owner=2 AND kind='google'`
    expect(JSON.stringify(record.value)).not.toContain("test-credential")
    expect((await sql`SELECT data FROM habit_users WHERE id=2`)[0].data).toEqual({})
    await sql`DELETE FROM habit_users WHERE id=2`
    expect(await sql`SELECT 1 FROM tracker_private`).toHaveLength(0)
  })
})
