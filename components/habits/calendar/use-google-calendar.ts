"use client"

import { useCallback, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import type { GoogleBoard, GoogleChange } from "@/lib/habits/google-calendar"
import { useHabitsSession } from "../session-provider"
import { notify } from "../ui/toast"

export function useGoogleCalendar(active: boolean, date: string, days: number, zone: string) {
  const { ownerRequest, auth } = useHabitsSession()
  const t = useTranslations("planner")
  const [result, setResult] = useState<{ board: GoogleBoard; query: string; owner: typeof auth }>()
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision(n => n + 1), [])
  const query = new URLSearchParams({ date, days: String(days), zone }).toString()
  const current = result?.query === query && result.owner === auth ? result.board : undefined

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    const { signal } = controller
    const set = (board: GoogleBoard) => { if (!signal.aborted) setResult({ query, board, owner: auth }) }
    ownerRequest(`/api/google-calendar?${query}`, { signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw Error()
        set(await response.json())
      })
      .catch(() => set({ status: "unavailable", syncEnabled: false, busy: [], events: [] }))
    return () => controller.abort()
  }, [active, query, auth, revision, ownerRequest])

  useEffect(() => {
    if (!active || !current || current.status === "disabled") return
    const wake = () => { if (document.visibilityState === "visible") refresh() }
    const timer = current.status === "disconnected" ? undefined : window.setInterval(wake, 60_000)
    window.addEventListener("focus", wake)
    window.addEventListener("online", wake)
    document.addEventListener("visibilitychange", wake)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", wake)
      window.removeEventListener("online", wake)
      document.removeEventListener("visibilitychange", wake)
    }
  }, [active, current, refresh])

  async function change(body: GoogleChange) {
    try {
      const response = await ownerRequest("/api/google-calendar/events", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      })
      if (response.status === 409) {
        notify.error(t("googleConflict"))
        return false
      }
      if (!response.ok) throw Error()
      return true
    } catch {
      notify.error(t("googleSaveFailed"))
      return false
    } finally {
      refresh()
    }
  }

  return { current, refresh, change, zone }
}
