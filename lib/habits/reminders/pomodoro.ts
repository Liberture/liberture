import en from "@/messages/ui/en.json"
import es from "@/messages/ui/es.json"
import { sendPush } from "@/lib/habits/push"
import { advance, type Pomodoro } from "@/lib/habits/pomodoro"
import { registerTickHandler } from "./scheduler"

registerTickHandler(async ({ sql, userId, data }) => {
  const alerts = await sql.begin(async transaction => {
    // Share the timer command lock so a pause, cancellation or mute wins if
    // it commits before the scheduler claims the interval.
    const [account] = await transaction`SELECT data FROM habit_users WHERE id = ${userId} FOR UPDATE`
    if (!account || account.data?.preferences?.notifications === false) return []
    const now = Date.now()
    const cutoff = now - 120_000
    const rows = await transaction`SELECT state FROM habit_pomodoros WHERE user_id = ${userId}
      AND (
        ((state->>'deadline')::bigint <= ${now} AND state->>'endedAt' IS NULL)
        OR ((state->>'focusEndedAt')::bigint >= ${cutoff} AND state->>'pushFocus' = 'false')
        OR ((state->>'endedAt')::bigint >= ${cutoff} AND state->>'pushBreak' = 'false')
      )`
    const claimed: { id: string; phase: "focus" | "break" }[] = []
    for (const row of rows) {
      const timer = row.state as Pomodoro
      const previousPhase = timer.phase
      advance(timer, now)
      if (!timer.pushFocus && timer.focusEndedAt !== null) {
        timer.pushFocus = true
        if (timer.alerts && timer.phase === "break" && timer.pausedMs === null && timer.focusEndedAt >= cutoff) {
          claimed.push({ id: timer.id, phase: "focus" })
        }
      }
      if (!timer.pushBreak && timer.endedAt !== null) {
        timer.pushBreak = true
        if (timer.alerts && timer.phase === "completed" && timer.endedAt >= cutoff) {
          claimed.push({ id: timer.id, phase: "break" })
        }
      }
      await transaction`UPDATE habit_pomodoros SET state = ${JSON.stringify(timer)}::jsonb WHERE id = ${timer.id}`
      if (previousPhase !== timer.phase) {
        await transaction`SELECT pg_notify('habit_changes', json_build_object('userId', ${userId}::integer, 'pomodoro', true)::text)`
      }
    }
    return claimed
  })
  const t = (data.preferences?.language === "es" ? es : en).pomodoro
  for (const alert of alerts) {
    await sendPush(userId, {
      title: t.title,
      body: alert.phase === "focus" ? t.focusEnded : t.breakEnded,
      tag: `pomodoro-${alert.id}-${alert.phase}`,
      requireInteraction: true,
      vibrate: [220, 160, 220, 600, 320],
      url: "/tracker/todos",
    })
  }
})
