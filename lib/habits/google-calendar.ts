import { z } from "zod"
import { busyTimes, calendarRange, type BusyInterval } from "./google-availability"
import {
  CalendarError, configured, googleAccount, googleRequest, reserveCalendar, selectCalendar, syncEnabled,
  type GoogleMode, type GoogleRequest,
} from "./google-connection"

type Choice = { id: string; name: string; primary: boolean }
export type GoogleTarget = { connectionId: string; name: string }
export type GoogleEvent = {
  id: string
  etag: string
  title: string
  location?: string
  startsAt: string
  endsAt: string
  allDay: boolean
  readOnly: boolean
  free: boolean
  href?: string
}
export type GoogleBoard = {
  status: "disabled" | "disconnected" | "connected" | "unavailable"
  syncEnabled: boolean
  mode?: GoogleMode
  connectionId?: string
  creating?: boolean
  target?: GoogleTarget
  choices?: Choice[]
  events: GoogleEvent[]
  busy: BusyInterval[]
}

// A complete replacement for just the displayed range, including recurring
// instances. Never persist a second copy of a Google appointment in StorageData.
async function pages<T>(request: GoogleRequest, path: string, params: Record<string, string>) {
  const query = new URLSearchParams(params)
  const items: T[] = []
  for (let page = 0; page < 10; page++) {
    const result = await request<{ items?: T[]; nextPageToken?: string; accessRole?: string }>(`${path}?${query}`)
    if (result.accessRole && !writable(result.accessRole)) throw new CalendarError(403)
    items.push(...result.items ?? [])
    if (!result.nextPageToken) return items
    query.set("pageToken", result.nextPageToken)
  }
  throw Error("incomplete_calendar")
}

const writable = (role: string) => role === "owner" || role === "writer"

async function writableCalendars(request: GoogleRequest): Promise<Choice[]> {
  type Entry = { id: string; summary: string; summaryOverride?: string; primary?: boolean; accessRole: string }
  const entries = await pages<Entry>(request, "users/me/calendarList", {
    fields: "nextPageToken,items(id,summary,summaryOverride,primary,accessRole)", minAccessRole: "writer", maxResults: "250",
  })
  return entries.filter(e => writable(e.accessRole))
    .map(e => ({ id: e.id, name: e.summaryOverride || e.summary || e.id, primary: Boolean(e.primary) }))
}

export async function chooseCalendar(owner: number, connectionId: string, zone: string, name: string, calendarId?: string) {
  const data = await googleAccount(owner)
  if (!syncEnabled || !data.token || data.connectionId !== connectionId || data.calendar || data.creating) throw new CalendarError(409)
  if (data.mode === "dedicated" && !calendarId) {
    const request = await googleRequest(owner, data.token)
    await reserveCalendar(owner, connectionId)
    const result = await request<{ id: string }>("calendars?fields=id", {
      method: "POST", body: JSON.stringify({ summary: name, timeZone: zone }),
    })
    if (!result.id) throw Error("missing_calendar")
    return selectCalendar(owner, connectionId, { id: result.id, name, primary: false })
  }
  if (data.mode !== "existing" || !calendarId) throw new CalendarError(400)
  const request = await googleRequest(owner, data.token)
  const chosen = (await writableCalendars(request)).find(c => c.id === calendarId)
  if (!chosen) throw new CalendarError(403)
  return selectCalendar(owner, connectionId, chosen)
}

type When = { date?: string; dateTime?: string; timeZone?: string }
type Remote = {
  id: string; etag: string; status?: string; summary?: string; location?: string; start: When; end: When
  organizer?: { self?: boolean }; recurringEventId?: string; recurrence?: string[]; eventType?: string
  attendees?: { self?: boolean; responseStatus?: string }[]; attendeesOmitted?: boolean; locked?: boolean
  transparency?: string; htmlLink?: string
}
const fields = "id,etag,status,summary,location,start,end,organizer(self),recurringEventId,recurrence,eventType,attendees(self,responseStatus),attendeesOmitted,locked,transparency,htmlLink"
const pathFor = (id: string) => `calendars/${encodeURIComponent(id)}/events`
const visible = (e: Remote) => e.status !== "cancelled" && !e.attendees?.some(a => a.self && a.responseStatus === "declined")

function editable(e: Remote) {
  return visible(e) && e.eventType === "default" && e.organizer?.self === true && !e.locked &&
    !e.recurringEventId && !e.recurrence?.length && !e.attendees?.length && !e.attendeesOmitted
}

function displayEvent(e: Remote): GoogleEvent {
  const time = (when: When) => when.date ? `${when.date}T00:00:00` : new Date(when.dateTime!).toISOString()
  return {
    id: e.id, etag: e.etag, title: e.summary ?? "", location: e.location,
    startsAt: time(e.start), endsAt: time(e.end), allDay: Boolean(e.start.date),
    readOnly: !editable(e), free: e.transparency === "transparent",
    href: /^https:\/\/(calendar\.google\.com\/|www\.google\.com\/calendar\/)/.test(e.htmlLink ?? "") ? e.htmlLink : undefined,
  }
}

export async function calendarBoard(owner: number, date: string, days: number, zone: string): Promise<GoogleBoard> {
  const board: GoogleBoard = { status: "disabled", syncEnabled, busy: [], events: [] }
  if (!configured) return board
  try {
    const data = await googleAccount(owner)
    if (!data.token) return { ...board, status: "disconnected" }
    board.mode = data.mode ?? "busy"
    board.connectionId = data.connectionId
    board.creating = data.creating
    const request = await googleRequest(owner, data.token)
    const range = calendarRange(date, days, zone)
    const calendar = syncEnabled ? data.calendar : undefined
    if (calendar && data.connectionId) {
      const target = { connectionId: data.connectionId, name: calendar.name }
      const [items, busy] = await Promise.all([
        pages<Remote>(request, pathFor(calendar.id), {
          ...range, timeZone: zone, singleEvents: "true", maxResults: "1000", fields: `accessRole,nextPageToken,items(${fields})`,
        }),
        calendar.primary ? [] : busyTimes(request, range),
      ])
      return { ...board, status: "connected", target, events: items.filter(visible).map(displayEvent), busy }
    }
    if (syncEnabled && data.mode === "existing") board.choices = await writableCalendars(request)
    return { ...board, status: "connected", busy: await busyTimes(request, range) }
  } catch {
    return { ...board, choices: undefined, status: "unavailable" }
  }
}

const time = z.union([z.iso.datetime(), z.iso.date()])
const draft = z.object({
  title: z.string().trim().min(1).max(1024), location: z.string().trim().max(2048), start: time, end: time,
}).strict().refine(d => d.start.includes("T") === d.end.includes("T") && Date.parse(d.start) < Date.parse(d.end))
const link = { connectionId: z.uuid() }
const version = { ...link, id: z.string().regex(/^[a-zA-Z0-9_-]{1,1024}$/), etag: z.string().regex(/^"[\w-]{1,200}"$/) }
export const eventChange = z.discriminatedUnion("action", [
  z.object({ ...link, action: z.literal("create"), requestId: z.uuid(), draft }).strict(),
  z.object({ ...version, action: z.literal("update"), draft }).strict(),
  z.object({ ...version, action: z.literal("delete") }).strict(),
])
export type GoogleChange = z.infer<typeof eventChange>

function eventFields(d: z.infer<typeof draft>, previous?: Remote) {
  const when = (date: string, prior?: When) => date.includes("T")
    ? { dateTime: date, timeZone: prior?.timeZone } : { date }
  return { summary: d.title, location: d.location, start: when(d.start, previous?.start), end: when(d.end, previous?.end) }
}

export async function changeEvent(owner: number, change: GoogleChange) {
  if (!syncEnabled) throw new CalendarError(403)
  const data = await googleAccount(owner)
  if (!data.token || !data.calendar || data.connectionId !== change.connectionId ||
    (data.mode !== "dedicated" && data.mode !== "existing")) throw new CalendarError(409)
  const request = await googleRequest(owner, data.token)
  const path = pathFor(data.calendar.id)
  if (change.action === "create") {
    // A retry after a lost response must not insert the same draft twice.
    const id = change.requestId.replaceAll("-", "")
    try {
      await request(`${path}?fields=id`, { method: "POST", body: JSON.stringify({ id, ...eventFields(change.draft) }) })
    } catch (error) {
      if (!(error instanceof CalendarError) || error.status !== 409) throw error
      const found = await request<Remote>(`${path}/${id}?fields=${fields}`)
      const d = change.draft
      const matches = (when: When, date: string) => when.date ? when.date === date : date.includes("T") && Date.parse(when.dateTime!) === Date.parse(date)
      if (!editable(found) || found.summary !== d.title || (found.location ?? "") !== d.location ||
        !matches(found.start, d.start) || !matches(found.end, d.end)) throw error
    }
    return
  }
  const pathWithId = `${path}/${change.id}`
  const current = await request<Remote>(`${pathWithId}?fields=${fields}`)
  if (current.etag !== change.etag || !visible(current)) throw new CalendarError(409)
  if (!editable(current)) throw new CalendarError(403)
  const headers = { "If-Match": current.etag }
  if (change.action === "delete") {
    await request(pathWithId, { method: "DELETE", headers })
  } else {
    if (Boolean(current.start.date) !== !change.draft.start.includes("T")) throw new CalendarError(400)
    await request(`${pathWithId}?fields=id`, {
      method: "PATCH", headers, body: JSON.stringify(eventFields(change.draft, current)),
    })
  }
}
