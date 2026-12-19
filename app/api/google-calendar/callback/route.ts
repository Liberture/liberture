import { NextRequest, NextResponse } from "next/server"
import { callback, configured, redirect_uri } from "@/lib/habits/google-availability"

export async function GET(request: NextRequest) {
  if (!configured) return new Response(null, { status: 404 })
  const params = request.nextUrl.searchParams
  const target = new URL("/tracker/calendar", redirect_uri)
  try {
    await callback(
      request.cookies.get("calendar-link")?.value ?? "",
      params.get("state") ?? "",
      params.get("code") ?? "",
    )
    target.searchParams.set("google", "connected")
  } catch {
    target.searchParams.set("google", "failed")
  }
  const response = NextResponse.redirect(target)
  response.cookies.set("calendar-link", "", { path: "/api/google-calendar/callback", maxAge: 0 })
  return response
}
