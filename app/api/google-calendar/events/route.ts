import { withTrackerOwner } from "@/lib/habits/api/with-tracker-owner"
import { CalendarError, validCalendarPost } from "@/lib/habits/google-connection"
import { changeEvent, eventChange } from "@/lib/habits/google-calendar"

export const POST = withTrackerOwner(async (owner, request) => {
  if (!validCalendarPost(request)) return new Response(null, { status: 403 })
  const body = eventChange.safeParse(await request.json().catch(() => null))
  if (!body.success) return new Response(null, { status: 400 })
  try {
    await changeEvent(owner, body.data)
    return new Response(null, { status: 204 })
  } catch (error) {
    if (error instanceof CalendarError) {
      if ([404, 409, 410, 412].includes(error.status)) return new Response(null, { status: 409 })
      if ([400, 403].includes(error.status)) return new Response(null, { status: error.status })
    }
    return new Response(null, { status: 502 })
  }
})
