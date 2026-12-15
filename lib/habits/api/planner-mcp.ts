import { availability } from '../google-availability'
import { NextResponse } from "next/server"
import { authorizeIntegration } from "../integration-auth"
import { overlaps, planDay } from "../planner"
import { findItemByName, forwardRequest } from "./find-item"
import { userTimeZone, userToday, zonedToUtc } from "./time-zone"
import { PUT } from "@/app/api/v1/calendar/[id]/route"

export async function plannerRead(request: Request) {
  const user = await authorizeIntegration(request, "read")
  if (user instanceof NextResponse) return user
  const url = new URL(request.url)
  const date = url.searchParams.get("date") ?? userToday(request, user.data)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) return NextResponse.json({ error: "invalid_date" }, { status: 400 })
  const timeZone = userTimeZone(request, user.data)
  const google = await availability(user.userId,date,timeZone)
  const { slots, suggestions } = planDay(date, user.data.todos ?? [], [...user.data.calendarEvents ?? [], ...google.busy], {
    ...user.data.preferences, timeZone,
  })
  return NextResponse.json({ date, timeZone, googleAvailability:google.status, slots, suggestions: url.pathname.endsWith("/plan_day") ? suggestions : undefined })
}

export async function rescheduleTodo(request: Request) {
  const user = await authorizeIntegration(request, "calendar")
  if (user instanceof NextResponse) return user
  const body = await request.json().catch(() => null)
  if (typeof body?.startsAt !== "string") return NextResponse.json({ error: "invalid_start" }, { status: 400 })
  const todo = findItemByName(user.data.todos ?? [], body.todo, t => t.title, "todo")
  if (todo instanceof NextResponse) return todo
  const events = user.data.calendarEvents ?? []
  const blocks = events.filter(e => e.todoId === todo.id &&
    (body.eventId ? e.id === body.eventId : Date.parse(e.endsAt) > Date.now()))
  if (blocks.length !== 1) return NextResponse.json({
    error: blocks.length ? "ambiguous" : "not_found", options: blocks.map(e => ({ eventId: e.id, startsAt: e.startsAt })),
  }, { status: blocks.length ? 409 : 404 })
  const block = blocks[0]
  const startsAt = zonedToUtc(body.startsAt, userTimeZone(request, user.data))
  const start = Date.parse(startsAt)
  if (!Number.isFinite(start)) return NextResponse.json({ error: "invalid_start" }, { status: 400 })
  const end = start + Date.parse(block.endsAt) - Date.parse(block.startsAt)
  if (overlaps(events, start, end, block.id)) return NextResponse.json({ error: "calendar_conflict" }, { status: 409 })
  return PUT(forwardRequest(request, "/api/v1/calendar/" + block.id, "PUT", { startsAt }), {
    params: Promise.resolve({ id: block.id }),
  })
}
