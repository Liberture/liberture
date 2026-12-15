import { NextResponse } from "next/server"
import { z } from "zod"
import { withTrackerOwner } from "@/lib/habits/api/with-tracker-owner"
import { availability, configured, connect, disconnect, redirect_uri } from "@/lib/habits/google-availability"
import { isTimeZone } from "@/lib/habits/api/time-zone"

export const GET = withTrackerOwner(async (owner, request) => {
  const params = new URL(request.url).searchParams
  const date = z.iso.date().safeParse(params.get("date"))
  const zone = params.get("zone")
  if (!date.success || !isTimeZone(zone)) return new Response(null, { status: 400 })
  return NextResponse.json(await availability(owner, date.data, zone))
})
export const POST = withTrackerOwner(async (owner, request) => {
  if (!configured || request.headers.get("content-type") !== "application/json")
    return new Response(null, { status: 400 })
  if ((await request.json()).disconnect) {
    try {
      await disconnect(owner)
      return NextResponse.json({})
    } catch {
      return new Response(null, { status: 502 })
    }
  }
  const { url, cookie } = connect(owner)
  const response = NextResponse.json({ url })
  response.cookies.set("calendar-link", cookie, {
    path: "/api/google-calendar/callback",
    httpOnly: true,
    secure: redirect_uri.startsWith("https:"),
    sameSite: "lax",
    maxAge: 600,
  })
  return response
})
