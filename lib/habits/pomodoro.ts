import { after, NextResponse } from "next/server"
import { randomUUID } from "node:crypto"
import { isTimeZone } from "./api/time-zone"
import { getDb } from "@/lib/habits/db"

import en from "@/messages/ui/en.json"
import es from "@/messages/ui/es.json"
import { sendPush, type PushPayload } from "@/lib/habits/push"

export type Pomodoro = {
  id: string
  todoId?: string
  phase: "draft" | "focus" | "break" | "completed" | "cancelled"
  focusMinutes: number
  breakMinutes: number
  tags: string[]
  alerts: boolean
  deadline: number | null
  pausedMs: number | null
  focusMs: number
  focusSince: number | null
  startedAt: number | null
  endedAt: number | null
  focusEndedAt: number | null
  pushFocus: boolean
  pushBreak: boolean
}

export function advance(timer: Pomodoro, now: number) {
  if (timer.phase === "focus" && timer.deadline !== null && timer.deadline <= now) {
    timer.focusMs += timer.deadline - timer.focusSince!
    timer.focusSince = null
    timer.focusEndedAt = timer.deadline
    timer.phase = "break"
    timer.deadline += timer.breakMinutes * 60_000
  }
  if (timer.phase === "break" && timer.deadline !== null && timer.deadline <= now) {
    timer.phase = "completed"
    timer.endedAt = timer.deadline
    timer.deadline = null
  }
}

class TimerError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

const commands = ["create", "update", "start", "pause", "resume", "finish", "cancel"]
function configure(timer: Pomodoro, input: Record<string, unknown>) {
  for (const field of ["focusMinutes", "breakMinutes"] as const) {
    const value = input[field]
    if (value === undefined) continue
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 1440) {
      throw new TimerError(400, "invalid_duration")
    }
    if (value === timer[field]) continue
    if (timer.phase !== "draft" && !(field === "breakMinutes" && timer.phase === "focus")) {
      throw new TimerError(409, "phase_started")
    }
    timer[field] = value
  }
  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags) || input.tags.length > 20 ||
        input.tags.some(tag => typeof tag !== "string" || tag.length > 80)) {
      throw new TimerError(400, "invalid_tags")
    }
    timer.tags = [...new Set(input.tags.map((tag: string) => tag.trim()).filter(Boolean))]
  }
  if (input.alerts !== undefined) {
    if (typeof input.alerts !== "boolean") throw new TimerError(400, "invalid_alerts")
    timer.alerts = input.alerts
  }
}

function start(timer: Pomodoro, now: number) {
  timer.phase = "focus"
  timer.startedAt = now
  timer.focusSince = now
  timer.deadline = now + timer.focusMinutes * 60_000
}

function control(timer: Pomodoro, action: string, now: number) {
  switch (action) {
    case "start":
      if (timer.phase === "draft") start(timer, now)
      break
    case "pause":
      if (timer.phase === "draft") throw new TimerError(409, "not_started")
      if (timer.deadline === null) break
      timer.pausedMs = timer.deadline - now
      timer.deadline = null
      if (timer.focusSince !== null) timer.focusMs += now - timer.focusSince
      timer.focusSince = null
      if (timer.phase === "break") timer.pushFocus = true
      break
    case "resume":
      if (timer.phase === "draft") throw new TimerError(409, "not_started")
      if (timer.pausedMs === null) break
      timer.deadline = now + timer.pausedMs
      timer.pausedMs = null
      if (timer.phase === "focus") timer.focusSince = now
      break
    case "finish":
    case "cancel":
      if (action === "finish" && timer.phase === "draft") throw new TimerError(409, "not_started")
      if (timer.focusSince !== null) timer.focusMs += now - timer.focusSince
      timer.focusSince = null
      timer.deadline = null
      timer.pausedMs = null
      timer.phase = action === "finish" ? "completed" : "cancelled"
      timer.endedAt = now
      timer.pushFocus = true
      timer.pushBreak = true
  }
}

export async function pomodoroRequest(userId: number, request: Request, command?: string) {
  try {
    const input = request.method === "GET" ? {} : await request.json().catch(() => null)
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new TimerError(400, "invalid_command")
    const action = command === "control" || !command ? input.action : command
    if (request.method !== "GET" && (!commands.includes(action) ||
       (command === "control" && !["pause", "resume", "finish", "cancel"].includes(action)))) {
      throw new TimerError(400, "invalid_command")
    }
    if ((input.id !== undefined && typeof input.id !== "string") ||
        (input.start !== undefined && typeof input.start !== "boolean")) throw new TimerError(400, "invalid_command")
    const query = new URL(request.url).searchParams
    let startNotice: PushPayload | undefined
    const result = await getDb().begin(async sql => {
      const [account] = await sql`SELECT data->'preferences' AS preferences FROM habit_users WHERE id = ${userId} FOR UPDATE`
      const now = Date.now()
      const save = async (timer: Pomodoro) => {
        await sql`INSERT INTO habit_pomodoros (id, user_id, state)
          VALUES (${timer.id}, ${userId}, ${JSON.stringify(timer)}::jsonb)
          ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state`
        await sql`SELECT pg_notify('habit_changes', json_build_object('userId', ${userId}::integer, 'lastUpdated', NULL, 'pomodoro', true)::text)`
      }
      const [row] = await sql`SELECT state FROM habit_pomodoros WHERE user_id = ${userId} AND state->>'endedAt' IS NULL`
      let timer = row?.state as Pomodoro | undefined
      if (timer) {
        const phase = timer.phase
        advance(timer, now)
        if (phase !== timer.phase) await save(timer)
        if (timer.endedAt !== null) timer = undefined
      }
      if (request.method === "GET" && (command === "history" || query.has("history"))) {
        const tag = query.get("tag")
        const offset = Math.max(0, Math.min(1_000_000, Number.parseInt(query.get("cursor") ?? "", 10) || 0))
        const rows = await sql`SELECT state FROM habit_pomodoros WHERE user_id = ${userId}
          AND state->>'endedAt' IS NOT NULL AND (${tag}::text IS NULL OR (state->'tags') ? ${tag}::text)
          ORDER BY (state->>'endedAt')::bigint DESC, id DESC LIMIT 21 OFFSET ${offset}`
        return { sessions: rows.slice(0, 20).map(row => row.state), nextCursor: rows.length > 20 ? String(offset + 20) : null }
      }
      if (request.method === "GET" && query.has("id")) {
        const [requested] = await sql`SELECT state FROM habit_pomodoros WHERE user_id = ${userId} AND id = ${query.get("id")}`
        timer = requested?.state
        if (!timer) throw new TimerError(404, "session_missing")
      }
      if (request.method !== "GET") {
        if (input.todoId !== undefined) {
          if (typeof input.todoId !== "string" || !input.todoId.trim()) throw new TimerError(400, "invalid_todo")
          const [linked] = await sql`SELECT id FROM habit_todos WHERE user_id = ${userId} AND id = ${input.todoId}`
          if (!linked) throw new TimerError(404, "todo_missing")
        }
        const wasStarted = timer?.startedAt != null
        if (action === "create" || (action === "start" && input.todoId && !timer && !input.id)) {
          if (timer) throw new TimerError(409, "session_exists")
          timer = { id: randomUUID(), phase: "draft", focusMinutes: 25, breakMinutes: 5,
            tags: [], alerts: true, deadline: null, pausedMs: null, focusMs: 0, focusSince: null,
            startedAt: null, endedAt: null, focusEndedAt: null, pushFocus: false, pushBreak: false }
          configure(timer, input)
          if (input.start !== false) start(timer, now)
        } else {
          if (!timer || (input.id && timer.id !== input.id)) {
            const [previous] = input.id
              ? await sql`SELECT state FROM habit_pomodoros WHERE user_id = ${userId} AND id = ${input.id}`
              : []
            if ((action === "finish" && previous?.state.phase === "completed") ||
                (action === "cancel" && previous?.state.phase === "cancelled")) {
              return { session: previous.state, remainingMs: 0, serverTime: now }
            }
            throw new TimerError(409, "session_missing")
          }
          if (action === "update") {
            configure(timer, input)
            if (!timer.alerts && timer.focusEndedAt !== null) timer.pushFocus = true
          } else control(timer, action, now)
        }
        if (input.todoId && !wasStarted) timer.todoId = input.todoId
        if (input.todoId && timer.todoId !== input.todoId) throw new TimerError(409, "session_exists")
        await save(timer)
        if (!wasStarted && timer.phase === "focus" && timer.alerts && account?.preferences?.notifications !== false) {
          const t = (account?.preferences?.language === "es" ? es : en).pomodoro
          startNotice = {
            title: t.title,
            body: t.focusStarted.replace("{minutes}", String(timer.focusMinutes)),
            tag: `pomodoro-${timer.id}-start`,
            url: "/tracker/todos",
          }
        }
      }
      let today
      if (request.method === "GET" && query.has("summary")) {
        const zone = isTimeZone(account?.preferences?.timeZone) ? account.preferences.timeZone : "UTC"
        const [totals] = await sql`SELECT count(*) FILTER (WHERE state->>'phase'='completed')::int AS count,
          COALESCE(sum((state->>'focusMs')::bigint),0)::float8 AS ms FROM habit_pomodoros
          WHERE user_id=${userId} AND state->>'endedAt' IS NOT NULL
          AND (to_timestamp((state->>'endedAt')::double precision / 1000) AT TIME ZONE ${zone})::date =
            (now() AT TIME ZONE ${zone})::date`
        today = { count: totals.count, minutes: Math.floor(totals.ms / 60000) }
      }
      return {
        today,
        session: timer ?? null,
        remainingMs: timer ? timer.pausedMs ?? (timer.deadline === null ? 0 : timer.deadline - now) : 0,
        serverTime: now,
      }
    })
    if (startNotice) {
      const notice = startNotice
      after(() => sendPush(userId, notice).then(() => {}, () => console.warn("[pomodoro] start notification failed", userId)))
    }
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof TimerError) return NextResponse.json({ error: error.message }, { status: error.status })
    throw error
  }
}
