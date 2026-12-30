import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto"
import { privateRecord } from "./private-record"

export type GoogleMode = "busy" | "dedicated" | "existing"
type Selection = { id: string; name: string; primary: boolean }
type Account = {
  token: string
  flow?: string
  mode?: GoogleMode
  connectionId?: string
  calendar?: Selection
  creating?: boolean
}

const scopes = {
  busy: ["freebusy"],
  dedicated: ["app.created", "freebusy"],
  existing: ["events", "calendarlist.readonly", "events.freebusy"],
}
const permissions = (mode: GoogleMode) => scopes[mode].map(s => `https://www.googleapis.com/auth/calendar.${s}`)
const key = Buffer.from(process.env.GOOGLE_CALENDAR_KEY ?? "", "base64")
const client_id = process.env.GOOGLE_CALENDAR_ID ?? ""
const client_secret = process.env.GOOGLE_CALENDAR_SECRET ?? ""
export const redirect_uri = process.env.GOOGLE_CALENDAR_CALLBACK ?? ""
function callbackOrigin(uri: string) {
  try {
    const { protocol, hostname, origin } = new URL(uri)
    const local = protocol === "http:" && (hostname === "localhost" || hostname === "127.0.0.1")
    if ((protocol === "https:" || local) && uri === `${origin}/api/google-calendar/callback`) return origin
  } catch { /* An invalid setting disables the integration. */ }
}
const origin = callbackOrigin(redirect_uri)
export const configured = Boolean(client_id && client_secret && key.length === 32 && origin)
export const syncEnabled = configured && process.env.GOOGLE_CALENDAR_SYNC === "on"
export const grantSeconds = 120

function account<T>(owner: number, action: (data: Account) => T, write = true) {
  return privateRecord<Account, T>(owner, "google", { token: "" }, action, write)
}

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
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
  })
  if (!result.ok) throw Error("oauth_failed")
  return result.json()
}

export class CalendarError extends Error {
  constructor(readonly status: number) { super("calendar_request_failed") }
}

export function validCalendarPost(request: Request) {
  return configured && request.headers.get("content-type")?.split(";")[0].trim() === "application/json" &&
    request.headers.get("origin") === origin && request.headers.get("sec-fetch-site") !== "cross-site"
}

export async function connect(owner: number, mode: GoogleMode = "busy") {
  if (!configured || (mode !== "busy" && !syncEnabled)) throw new CalendarError(403)
  const state = randomBytes(32).toString("hex")
  const verifier = randomBytes(32).toString("base64url")
  await account(owner, data => {
    if (data.token) throw new CalendarError(409)
    data.flow = state
  })
  const cookie = seal(JSON.stringify({ owner, mode, verifier, expires: Date.now() + 600_000 }), `link:${state}`)
  const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id, redirect_uri, state, scope: permissions(mode).join(" "), response_type: "code",
    access_type: "offline", prompt: "consent select_account", code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  })
  return { url, cookie }
}

// Google redirects cannot send a legacy user's Authorization header. Pass the code
// back in a short-lived HttpOnly cookie; only the original signed-in owner can redeem it.
export function callback(cookie: string, state: string, code: string) {
  const flow = JSON.parse(open(cookie, `link:${state}`))
  if (!code || flow.expires <= Date.now()) throw Error("invalid_callback")
  const expires = Math.min(flow.expires, Date.now() + grantSeconds * 1000)
  return seal(JSON.stringify({ ...flow, state, code, expires }), "google:finish")
}

export async function finishLink(owner: number, grant: string) {
  let flow: { mode: GoogleMode; owner: number; expires: number; state: string; verifier: string; code: string }
  try {
    flow = JSON.parse(open(grant, "google:finish"))
  } catch {
    throw new CalendarError(403)
  }
  const { mode } = flow
  if (flow.owner !== owner || flow.expires <= Date.now() || (mode !== "busy" && !syncEnabled)) throw new CalendarError(403)
  if (!await account(owner, data => data.flow === flow.state, false)) throw new CalendarError(409)
  const result = await exchange({ code: flow.code, code_verifier: flow.verifier, redirect_uri, grant_type: "authorization_code" })
  const granted = new Set(result.scope?.split(" "))
  if (!result.refresh_token || !permissions(mode).every(scope => granted.has(scope))) throw new CalendarError(403)
  await account(owner, data => {
    if (data.flow !== flow.state || data.token) throw new CalendarError(409)
    delete data.flow
    data.mode = mode
    data.connectionId = randomUUID()
    data.token = seal(result.refresh_token, `google:${owner}`)
  })
}

export async function disconnect(owner: number, connectionId?: string) {
  const value = await account(owner, data => {
    // Legacy availability-only rows predate connection IDs.
    if (data.connectionId !== connectionId) throw new CalendarError(409)
    const previous = data.token
    data.token = ""
    delete data.flow
    delete data.calendar
    delete data.connectionId
    delete data.mode
    delete data.creating
    return previous
  })
  if (!value) return
  const token = open(value, `google:${owner}`)
  const result = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST", body: new URLSearchParams({ token }), redirect: "error", signal: AbortSignal.timeout(6000),
  })
  if (!result.ok) throw Error("revocation_failed")
}

export const googleAccount = (owner: number) => account(owner, data => data, false)

// Calendar insertion has no idempotency key. Reserve one attempt per grant before
// asking Google: after a lost response, a retry could create a second calendar.
export function reserveCalendar(owner: number, connectionId: string) {
  return account(owner, data => {
    if (data.connectionId !== connectionId || data.mode !== "dedicated" || data.calendar || data.creating) throw new CalendarError(409)
    data.creating = true
  })
}

export function selectCalendar(owner: number, connectionId: string, calendar: Selection) {
  return account(owner, data => {
    if (data.connectionId !== connectionId || data.calendar) throw new CalendarError(409)
    data.calendar = calendar
    delete data.creating
  })
}

export type GoogleRequest = <T>(path: string, options?: RequestInit) => Promise<T>

export async function googleRequest(owner: number, token: string): Promise<GoogleRequest> {
  const refresh_token = open(token, `google:${owner}`)
  const { access_token } = await exchange({ refresh_token, grant_type: "refresh_token" })
  if (!access_token) throw Error("oauth_failed")
  return async (path, options = {}) => {
    const response = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
      ...options, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json", ...options.headers },
    })
    if (!response.ok) throw new CalendarError(response.status)
    return response.status === 204 ? undefined : response.json()
  }
}
