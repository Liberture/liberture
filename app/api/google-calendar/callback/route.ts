import { NextRequest, NextResponse } from "next/server"
import { callback, configured, grantSeconds, redirect_uri } from "@/lib/habits/google-connection"

export async function GET(request: NextRequest) {
  if (!configured) return new Response(null, { status: 404 })
  const params = request.nextUrl.searchParams
  const target = new URL("/tracker/calendar", redirect_uri)
  let grant = ""
  try {
    grant = callback(
      request.cookies.get("calendar-link")?.value ?? "",
      params.get("state") ?? "",
      params.get("code") ?? "",
    )
    target.searchParams.set("google", "finish")
  } catch {
    target.searchParams.set("google", "failed")
  }
  const response = NextResponse.redirect(target)
  response.headers.set("Cache-Control", "private, no-store")
  response.headers.set("Referrer-Policy", "no-referrer")
  response.cookies.set("calendar-grant", grant, {
    path: "/api/google-calendar", httpOnly: true, secure: redirect_uri.startsWith("https:"), sameSite: "lax", maxAge: grant ? grantSeconds : 0,
  })
  response.cookies.set("calendar-link", "", { path: "/api/google-calendar/callback", maxAge: 0 })
  return response
}
