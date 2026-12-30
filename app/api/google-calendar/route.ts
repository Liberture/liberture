import { NextResponse } from "next/server"
import { getTranslations } from "next-intl/server"
import { parse } from "cookie"
import { z } from "zod"
import { withTrackerOwner } from "@/lib/habits/api/with-tracker-owner"
import { CalendarError, connect, disconnect, finishLink, redirect_uri, validCalendarPost } from "@/lib/habits/google-connection"
import { calendarBoard, chooseCalendar } from "@/lib/habits/google-calendar"
import { isTimeZone } from "@/lib/habits/api/time-zone"

export const GET = withTrackerOwner(async (owner, request) => {
  const params = new URL(request.url).searchParams
  const date = z.iso.date().safeParse(params.get("date"))
  const zone = params.get("zone")
  const days = z.coerce.number().int().min(1).max(42).safeParse(params.get("days") ?? 1)
  if (!date.success || !days.success || !isTimeZone(zone)) return new Response(null, { status: 400 })
  return NextResponse.json(await calendarBoard(owner, date.data, days.data, zone))
})

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), mode: z.enum(["busy", "dedicated", "existing"]) }).strict(),
  z.object({ action: z.literal("finish") }).strict(),
  z.object({ action: z.literal("disconnect"), connectionId: z.uuid().optional() }).strict(),
  z.object({
    action: z.literal("select"), connectionId: z.uuid(), zone: z.string().refine(isTimeZone),
    calendarId: z.string().min(1).max(1024).optional(),
  }).strict(),
])

export const POST = withTrackerOwner(async (owner, request) => {
  if (!validCalendarPost(request)) return new Response(null, { status: 403 })
  const parsed = command.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 400 })
  const body = parsed.data
  try {
    if (body.action === "connect") {
      const { url, cookie } = await connect(owner, body.mode)
      const response = NextResponse.json({ url })
      response.cookies.set("calendar-link", cookie, {
        path: "/api/google-calendar/callback", httpOnly: true, secure: redirect_uri.startsWith("https:"), sameSite: "lax", maxAge: 600,
      })
      return response
    }
    if (body.action === "finish") {
      await finishLink(owner, parse(request.headers.get("cookie") ?? "")["calendar-grant"] ?? "")
    } else if (body.action === "select") {
      const t = await getTranslations("planner")
      await chooseCalendar(owner, body.connectionId, body.zone, t("dedicatedName"), body.calendarId)
    } else {
      await disconnect(owner, body.connectionId)
    }
    const response = NextResponse.json({})
    response.cookies.set("calendar-grant", "", { path: "/api/google-calendar", maxAge: 0 })
    return response
  } catch (error) {
    const status = error instanceof CalendarError && [400, 403, 409].includes(error.status) ? error.status : 502
    const response = new NextResponse(null, { status })
    if (body.action === "finish") response.cookies.set("calendar-grant", "", { path: "/api/google-calendar", maxAge: 0 })
    return response
  }
})
