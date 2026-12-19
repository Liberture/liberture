import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { privateRecord } from "./private-record"
import { zonedToUtc } from "./api/time-zone"

const scope = "https://www.googleapis.com/auth/calendar.freebusy"
const key = Buffer.from(process.env.GOOGLE_CALENDAR_KEY ?? "", "base64")
const client_id = process.env.GOOGLE_CALENDAR_ID ?? ""
const client_secret = process.env.GOOGLE_CALENDAR_SECRET ?? ""
export const redirect_uri = process.env.GOOGLE_CALENDAR_CALLBACK ?? ""
export const configured = Boolean(client_id && client_secret && redirect_uri && key.length === 32)
const store = (owner: number, token?: string) =>
  privateRecord(
    owner,
    "google",
    { token: "" },
    (data) => {
      const previous = data.token
      if (token !== undefined) data.token = token
      return previous
    },
    token !== undefined,
  )

function seal(value: string, context: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  cipher.setAAD(Buffer.from(context))
  return Buffer.concat([iv, cipher.update(value), cipher.final(), cipher.getAuthTag()]).toString("base64url")
}
function open(value: string, context: string) {
  const data = Buffer.from(value, "base64url")
  const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12))
  cipher.setAAD(Buffer.from(context))
  cipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString()
}
async function exchange(params: Record<string, string>) {
  const result = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id, client_secret, ...params }),
    signal: AbortSignal.timeout(6000),
  })
  if (!result.ok) throw Error("oauth_failed")
  return result.json()
}
export function connect(owner: number) {
  const state = randomBytes(32).toString("hex")
  const cookie = seal(JSON.stringify({ owner, expires: Date.now() + 600000 }), state)
  const url =
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id,
      redirect_uri,
      state,
      scope,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
    })
  return { url, cookie }
}
export async function callback(cookie: string, state: string, code: string) {
  const { owner, expires } = JSON.parse(open(cookie, state))
  if (expires < Date.now()) throw Error("expired")
  const result = await exchange({ code, redirect_uri, grant_type: "authorization_code" })
  if (!result.refresh_token || !result.scope?.split(" ").includes(scope)) throw Error("missing_access")
  await store(owner, seal(result.refresh_token, `google:${owner}`))
}
export async function disconnect(owner: number) {
  const value = await store(owner, "")
  if (!value) return
  const token = open(value, `google:${owner}`)
  const result = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(6000),
  })
  if (!result.ok) throw Error("revocation_failed")
}
export async function availability(owner: number, date: string, timeZone?: string, days = 1) {
  const busy: { startsAt: string; endsAt: string }[] = []
  if (!configured) return { status: "disabled", busy }
  try {
    const value = await store(owner)
    if (!value) return { status: "disconnected", busy }
    const refresh_token = open(value, `google:${owner}`)
    const { access_token } = await exchange({ refresh_token, grant_type: "refresh_token" })
    const endDate = new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10)
    const response = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
      method: "POST",
      headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        timeMin: zonedToUtc(date + "T00:00", timeZone),
        timeMax: zonedToUtc(endDate + "T00:00", timeZone),
        items: [{ id: "primary" }],
      }),
    })
    if (!response.ok) throw Error()
    const calendar = (await response.json()).calendars.primary
    if (calendar.errors?.length) throw Error()
    for (const { start, end } of calendar.busy) busy.push({ startsAt: start, endsAt: end })
    return { status: "connected", busy }
  } catch {
    return { status: "unavailable", busy: [] }
  }
}
