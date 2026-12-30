"use client"

import { createContext, useContext, type ReactNode, useCallback, useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { ChevronDown, Timer } from "lucide-react"
import { cn } from "@/lib/utils"
import { AppDialog } from "@/components/habits/ui/app-dialog"
import { Button } from "@/components/habits/ui/button"
import { notify } from "@/components/habits/ui/toast"
import type { Pomodoro } from "@/lib/habits/pomodoro"

const endpoint = "/api/tracker/pomodoro"
type Snapshot = { today?: { count: number; minutes: number }; session: Pomodoro | null; remainingMs: number; serverTime: number }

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

const TimerCard = createContext<ReactNode>(null)
const StartFocus = createContext<(id: string) => void>(() => {})
export const useFocusTimer = () => useContext(StartFocus)
export const PomodoroCard = () => <>{useContext(TimerCard)}</>

export function TimerProvider({ children, authHeaders, alertsEnabled = true, todos, compact, openTodos }: {
  children: ReactNode
  authHeaders?: HeadersInit
  alertsEnabled?: boolean
  todos: { id: string; title: string }[]
  compact: boolean
  openTodos: () => void
}) {
  const p = useTranslations("planner")
  const [preset, setPreset] = useState(25)
  const [expanded, setExpanded] = useState(false)
  const [invalidTags, setInvalidTags] = useState(false)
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
  const timer = snapshot?.session?.endedAt == null ? snapshot?.session : null
  const previous = useRef<Pomodoro | null>(null)
  const announced = useRef("")
  const announce = useCallback((session: Pomodoro) => {
    const key = session.id + session.phase
    if (announced.current === key || !alertsEnabled || !session.alerts || document.visibilityState !== "visible") return
    announced.current = key
    notify.success(t(session.phase === "focus" ? "focusEnded" : "breakEnded"), undefined, 15_000)
    if (audio.current?.state === "running") playChime(audio.current, session.phase === "focus")
  }, [alertsEnabled, t])
  const canEditBreak = !timer || timer.phase === "draft" || timer.phase === "focus"

  const refresh = useCallback(async () => {
    const version = ++revision.current
    try {
      const response = await fetch(endpoint + "?summary=1", { headers: authHeaders })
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
    const last = previous.current
    previous.current = timer ?? null
    if (last?.deadline && last.deadline <= snapshot.serverTime && snapshot.serverTime - last.deadline < 120000 &&
      ((last.phase === "focus" && timer?.id === last.id && timer.phase === "break" && timer.alerts) ||
       (last.phase === "break" && !snapshot.session))) announce(last)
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
        announce(timer)
        void refresh()
      }
    }, 250)
    return () => window.clearInterval(interval)
  }, [announce, refresh, snapshot, timer])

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
      setSnapshot(current => ({ ...data, today: current?.today }))
      setDialog(null)
      void refresh()
    } catch {
      setError(true)
      notify.error(t("error"))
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

  const running = timer && timer.phase !== "draft"
  const minutes = timer?.phase === "break" ? timer.breakMinutes : timer?.focusMinutes ?? preset
  const seconds = running ? Math.ceil(remaining / 1000) : minutes * 60
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
  const phase = t(timer?.pausedMs != null ? "paused" : timer?.phase ?? "ready")
  const linked = todos.find(todo => todo.id === timer?.todoId)
  const primary = <Button disabled={pending || !snapshot} onClick={() => void command(
    !timer ? "create" : !running ? "start" : timer.deadline ? "pause" : "resume",
    !timer ? { focusMinutes: preset } : {},
  )}>{t(!running ? "start" : timer.deadline ? "pause" : "resume")}</Button>

  function focus(todoId: string) {
    if (running || pending) return notify.info(p("busy"))
    void command(timer ? "start" : "create", { todoId, focusMinutes: preset })
  }
  const card = <>
    <Button variant="outline" className={cn("h-10 gap-1.5 bg-card px-2 tabular-nums lg:hidden", running && "border-work/40 text-work")}
      aria-expanded={expanded} aria-label={`${t("title")}: ${phase} ${clock}`} onClick={() => setExpanded(value => !value)}>
      <Timer aria-hidden />{clock}<ChevronDown aria-hidden className={cn("size-3", expanded && "rotate-180")} />
    </Button>
    <aside className={cn("col-span-full min-w-0 rounded-xl border bg-card p-4 text-center shadow-sm lg:sticky lg:top-0 lg:col-span-1 lg:col-start-3 lg:row-start-1", !expanded && "hidden lg:block")}>
    <h3 className="font-semibold">{t("title")}</h3>
    {linked && <p className="truncate text-sm">{linked.title}</p>}
    <div className="mx-auto my-3 size-36 rounded-full p-1.5"
      style={{ background: `conic-gradient(var(--primary) ${seconds / (minutes * 60) * 100}%, var(--muted) 0)` }}>
      <div className="flex size-full flex-col items-center justify-center rounded-full bg-card">
        <strong className="text-3xl tabular-nums">{clock}</strong>
        <span className="text-xs text-muted-foreground">{phase}</span>
      </div>
    </div>
    {!timer && <div className="mb-3 flex justify-center gap-1">
      {[15, 25, 45, 60].map(value => <button key={value} aria-pressed={preset === value}
        className="rounded-md px-2 py-1 text-sm hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"
        aria-label={p("minutes", { minutes: value })} onClick={() => setPreset(value)}>{value}</button>)}
    </div>}
    <div className="flex flex-wrap justify-center gap-1">
      {primary}
      {running && <Button variant="outline" disabled={pending} onClick={() => void command("finish")}>{t("finish")}</Button>}
      {timer && <Button variant="ghost" disabled={pending} onClick={() => void command("cancel")}>{t("cancel")}</Button>}
    </div>
    {snapshot?.today && <p className="my-3 text-xs text-muted-foreground">{p("today", snapshot.today)}</p>}
    <div className="flex flex-wrap justify-center">
      <Button size="sm" variant="ghost" disabled={pending || !snapshot} onClick={() => { setInvalidTags(false); setDialog("settings") }}>{t("settings")}</Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => { setDialog("history"); setTag(""); void loadHistory("") }}>{t("history")}</Button>
    </div>
    {error && !dialog && <Button variant="ghost" onClick={() => void refresh()}>{t("retry")}</Button>}
    </aside>
  </>

  return <StartFocus.Provider value={focus}>
    <TimerCard.Provider value={card}>{children}</TimerCard.Provider>
    {compact && running && <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border bg-card px-4 py-2 shadow-lg lg:bottom-5">
      <button className="whitespace-nowrap text-sm tabular-nums" onClick={openTodos}>{phase} · {clock}</button>
      {primary}
    </div>}
      <AppDialog open={dialog === "settings"} onClose={() => setDialog(null)} title={t("settings")} size="sm">
        {dialog === "settings" && <form className="grid gap-3" onSubmit={event => {
          event.preventDefault()
          const values = new FormData(event.currentTarget)
          const tags = String(values.get("tags")).split(",").map(value => value.trim()).filter(Boolean)
          if (tags.length > 20 || tags.some(tag => tag.length > 80)) return setInvalidTags(true)
          setInvalidTags(false)
          void command(timer ? "update" : "create", {
            start: false,
            ...(values.has("focus") && { focusMinutes: Number(values.get("focus")) }),
            ...(values.has("break") && { breakMinutes: Number(values.get("break")) }),
            tags,
            alerts: values.has("alerts"),
          })
        }}>
          <label>{t("focusMinutes")} <input className="w-full rounded border p-2" name="focus" type="number" min="1" max="1440" defaultValue={timer?.focusMinutes ?? preset} disabled={!!timer && timer.phase !== "draft"} required /></label>
          <label>{t("breakMinutes")} <input className="w-full rounded border p-2" name="break" type="number" min="1" max="1440" defaultValue={timer?.breakMinutes ?? 5} disabled={!canEditBreak} required /></label>
          <label>{t("tags")} <input className="w-full rounded border p-2" name="tags" defaultValue={timer?.tags.join(", ")} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" name="alerts" defaultChecked={timer?.alerts ?? true} />{t("alerts")}</label>
          {invalidTags && <p role="alert">{p("tagsError")}</p>}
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
            {item.todoId && <p>{todos.find(todo => todo.id === item.todoId)?.title}</p>}
            {item.endedAt !== null && <time className="block text-muted-foreground" dateTime={new Date(item.endedAt).toISOString()}>{new Date(item.endedAt).toLocaleString(locale)}</time>}
            {item.tags.length > 0 && <p>{item.tags.join(", ")}</p>}
          </li>)}
        </ul>
        {cursor && <Button disabled={pending} variant="ghost" onClick={() => void loadHistory(appliedTag, cursor)}>{t("more")}</Button>}
      </AppDialog>
  </StartFocus.Provider>
}
