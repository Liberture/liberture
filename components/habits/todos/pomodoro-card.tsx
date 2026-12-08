"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { notify } from "@/components/habits/ui/toast"
import type { Pomodoro } from "@/lib/habits/pomodoro"

const endpoint = "/api/tracker/pomodoro"
type Snapshot = { session: Pomodoro | null; remainingMs: number; serverTime: number }

function playChime(context: AudioContext, focusEnded: boolean) {
  const notes = focusEnded ? [523.25, 659.25, 783.99] : [783.99, 659.25, 523.25]
  const start = context.currentTime
  for (const phraseOffset of [0, 2.4]) {
    notes.forEach((frequency, index) => {
      const at = start + phraseOffset + index * 0.42
      const tone = context.createOscillator()
      const envelope = context.createGain()
      tone.frequency.value = frequency
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(0.16, at + 0.025)
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + 1.5)
      tone.connect(envelope).connect(context.destination)
      tone.onended = () => {
        tone.disconnect()
        envelope.disconnect()
      }
      tone.start(at)
      tone.stop(at + 1.5)
    })
  }
}

export function PomodoroCard({ authHeaders, alertsEnabled = true }: { authHeaders?: HeadersInit; alertsEnabled?: boolean }) {
  const t = useTranslations("pomodoro")
  const locale = useLocale()
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [remaining, setRemaining] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const [dialog, setDialog] = useState<"settings" | "history" | null>(null)
  const [history, setHistory] = useState<Pomodoro[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [tag, setTag] = useState("")
  const [appliedTag, setAppliedTag] = useState("")
  const audio = useRef<AudioContext | null>(null)
  useEffect(() => {
    function unlockAudio() {
      if (!window.AudioContext) return
      audio.current ??= new AudioContext()
      if (audio.current.state === "suspended") void audio.current.resume().catch(() => {})
    }
    window.addEventListener("click", unlockAudio)
    window.addEventListener("keydown", unlockAudio)
    return () => {
      window.removeEventListener("click", unlockAudio)
      window.removeEventListener("keydown", unlockAudio)
      if (audio.current) void audio.current.close().catch(() => {})
      audio.current = null
    }
  }, [])
  const revision = useRef(0)
  const timer = snapshot?.session
  const canEditBreak = !timer || timer.phase === "draft" || timer.phase === "focus"

  const refresh = useCallback(async () => {
    const version = ++revision.current
    try {
      const response = await fetch(endpoint, { headers: authHeaders })
      if (!response.ok) throw new Error()
      const data: Snapshot = await response.json()
      if (revision.current === version) {
        setSnapshot(data)
        setError(false)
      }
    } catch {
      if (revision.current === version) setError(true)
    }
  }, [authHeaders])

  useEffect(() => {
    void refresh()
    window.addEventListener("focus", refresh)
    window.addEventListener("liberture:tracker-change", refresh)
    return () => {
      window.removeEventListener("focus", refresh)
      window.removeEventListener("liberture:tracker-change", refresh)
    }
  }, [refresh])

  useEffect(() => {
    if (!snapshot) return
    const deadline = Date.now() + snapshot.remainingMs
    setRemaining(snapshot.remainingMs)
    if (!timer?.deadline) return
    let alerted = false
    const interval = window.setInterval(() => {
      const left = Math.max(0, deadline - Date.now())
      setRemaining(left)
      if (left === 0 && !alerted) {
        alerted = true
        window.clearInterval(interval)
        if (alertsEnabled && timer.alerts && document.visibilityState === "visible") {
          notify.success(t(timer.phase === "focus" ? "focusEnded" : "breakEnded"), undefined, 15_000)
          const context = audio.current
          if (context?.state === "running") playChime(context, timer.phase === "focus")
        }
        void refresh()
      }
    }, 250)
    return () => window.clearInterval(interval)
  }, [alertsEnabled, refresh, snapshot, t, timer])

  async function command(action: string, options: Record<string, unknown> = {}) {
    setPending(true)
    setError(false)
    try {
      const headers = new Headers(authHeaders)
      headers.set("Content-Type", "application/json")
      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ action, id: timer?.id, ...options }),
      })
      if (!response.ok) throw new Error()
      const data: Snapshot = await response.json()
      revision.current++
      setSnapshot(data)
      setDialog(null)
      void refresh()
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  async function loadHistory(filter: string, next?: string) {
    setPending(true)
    setError(false)
    try {
      const params = new URLSearchParams({ history: "true" })
      if (filter) params.set("tag", filter)
      if (next) params.set("cursor", next)
      const response = await fetch(`${endpoint}?${params}`, { headers: authHeaders })
      if (!response.ok) throw new Error()
      const page: { sessions: Pomodoro[]; nextCursor: string | null } = await response.json()
      setHistory(previous => next ? [...previous, ...page.sessions] : page.sessions)
      setAppliedTag(filter)
      setCursor(page.nextCursor)
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  const seconds = Math.ceil(remaining / 1000)
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
  const running = timer && timer.phase !== "draft"
  return (
    <aside className="min-w-0 rounded-lg border border-border bg-card p-3 shadow-sm md:col-span-2 md:row-start-1 lg:col-span-1 lg:col-start-3">
      <div className="flex flex-wrap items-center justify-between gap-2 lg:block">
        <div>
          <h3 className="text-lg font-semibold">{t("title")}</h3>
          <p className="text-sm text-muted-foreground">{t(timer?.pausedMs != null ? "paused" : timer?.phase ?? "ready")}</p>
        </div>
        {running && <p className="text-3xl font-semibold tabular-nums lg:my-3">{clock}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending || !snapshot} onClick={() => void command(!timer ? "create" : !running ? "start" : timer.deadline ? "pause" : "resume")}>
            {t(!running ? "start" : timer.deadline ? "pause" : "resume")}
          </Button>
          <Button variant="ghost" disabled={pending || !snapshot} onClick={() => { setError(false); setDialog("settings") }}>{t("settings")}</Button>
          <Button variant="ghost" disabled={pending || !snapshot} onClick={() => { setDialog("history"); setTag(""); void loadHistory("") }}>{t("history")}</Button>
          {running && <Button variant="ghost" disabled={pending} onClick={() => void command("finish")}>{t("finish")}</Button>}
          {timer && <Button variant="ghost" disabled={pending} onClick={() => void command("cancel")}>{t("cancel")}</Button>}
          {error && !dialog && <Button variant="ghost" onClick={() => void refresh()}>{t("retry")}</Button>}
        </div>
      </div>
      {error && !dialog && <p role="alert" className="mt-2 text-sm">{t("error")}</p>}

      <AppDialog open={dialog === "settings"} onClose={() => setDialog(null)} title={t("settings")} size="sm">
        {dialog === "settings" && <form className="grid gap-3" onSubmit={event => {
          event.preventDefault()
          const values = new FormData(event.currentTarget)
          void command(timer ? "update" : "create", {
            start: false,
            ...(values.has("focus") && { focusMinutes: Number(values.get("focus")) }),
            ...(values.has("break") && { breakMinutes: Number(values.get("break")) }),
            tags: String(values.get("tags")).split(",").map(value => value.trim()).filter(Boolean),
            alerts: values.has("alerts"),
          })
        }}>
          <label>{t("focusMinutes")} <input className="w-full rounded border p-2" name="focus" type="number" min="1" max="1440" defaultValue={timer?.focusMinutes ?? 25} disabled={!!timer && timer.phase !== "draft"} required /></label>
          <label>{t("breakMinutes")} <input className="w-full rounded border p-2" name="break" type="number" min="1" max="1440" defaultValue={timer?.breakMinutes ?? 5} disabled={!canEditBreak} required /></label>
          <label>{t("tags")} <input className="w-full rounded border p-2" name="tags" defaultValue={timer?.tags.join(", ")} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" name="alerts" defaultChecked={timer?.alerts ?? true} />{t("alerts")}</label>
          {error && <p role="alert">{t("error")}</p>}
          <Button disabled={pending} type="submit">{t("save")}</Button>
        </form>}
      </AppDialog>
      <AppDialog open={dialog === "history"} onClose={() => setDialog(null)} title={t("history")} size="sm">
        <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); void loadHistory(tag.trim()) }}>
          <label className="min-w-0 flex-1">{t("filterTag")} <input className="w-full rounded border p-2" value={tag} onChange={event => setTag(event.target.value)} /></label>
          <Button disabled={pending} type="submit">{t("filter")}</Button>
        </form>
        {error && <p role="alert">{t("error")}</p>}
        {!pending && !error && !history.length && <p className="mt-3">{t("emptyHistory")}</p>}
        <ul className="mt-3 space-y-2">
          {history.map(item => <li key={item.id} className="border-b pb-2 text-sm">
            {t(item.phase)} · {t("focusTime", { minutes: Math.floor(item.focusMs / 60000), seconds: Math.floor(item.focusMs / 1000) % 60 })}
            {item.endedAt !== null && <time className="block text-muted-foreground" dateTime={new Date(item.endedAt).toISOString()}>{new Date(item.endedAt).toLocaleString(locale)}</time>}
            {item.tags.length > 0 && <p>{item.tags.join(", ")}</p>}
          </li>)}
        </ul>
        {cursor && <Button disabled={pending} variant="ghost" onClick={() => void loadHistory(appliedTag, cursor)}>{t("more")}</Button>}
      </AppDialog>
    </aside>
  )
}
