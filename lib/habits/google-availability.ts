import { configured, googleAccount, googleRequest, syncEnabled, type GoogleRequest } from "./google-connection"
import { zonedToUtc } from "./api/time-zone"

export type BusyInterval = { startsAt: string; endsAt: string }

export function calendarRange(date: string, days: number, zone = "UTC") {
  const end = new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10)
  return { timeMin: zonedToUtc(date + "T00:00", zone), timeMax: zonedToUtc(end + "T00:00", zone) }
}

export async function busyTimes(request: GoogleRequest, range: ReturnType<typeof calendarRange>, secondary?: string) {
  const items = secondary ? [{ id: "primary" }, { id: secondary }] : [{ id: "primary" }]
  type Calendar = { errors?: unknown[]; busy: { start: string; end: string }[] }
  const { calendars } = await request<{ calendars: Record<string, Calendar> }>("freeBusy", {
    method: "POST", body: JSON.stringify({ ...range, items }),
  })
  return items.flatMap(({ id }) => {
    if (calendars[id].errors?.length) throw Error("calendar_unavailable")
    return calendars[id].busy.map(({ start, end }) => ({ startsAt: start, endsAt: end }))
  })
}

// The assistant planner only needs intervals. Never list events or return the
// owner's calendar name, event details or connection ID to an integration.
export async function availability(owner: number, date: string, timeZone?: string, days = 1) {
  const busy: BusyInterval[] = []
  if (!configured) return { status: "disabled", busy }
  try {
    const { token, calendar } = await googleAccount(owner)
    if (!token) return { status: "disconnected", busy }
    const request = await googleRequest(owner, token)
    const secondary = syncEnabled && calendar && !calendar.primary ? calendar.id : undefined
    return { status: "connected", busy: await busyTimes(request, calendarRange(date, days, timeZone), secondary) }
  } catch {
    return { status: "unavailable", busy }
  }
}
