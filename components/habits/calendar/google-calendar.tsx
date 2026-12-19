"use client"

import { useEffect, useState } from "react"
import { CalendarDays, CalendarCheck, RefreshCw } from "lucide-react"
import { useTranslations } from "next-intl"
import { useHabitsSession } from "../session-provider"
import { Button } from "../ui/button"
import { AppDialog } from "../ui/app-dialog"
import { notify } from "../ui/toast"
import type { BusyTime } from "./calendar-utils"

type Availability = {
  status: "disabled" | "disconnected" | "connected" | "unavailable"
  busy: BusyTime[]
}

export function useGoogleCalendar(date: string, days: number, zone: string) {
  const { authHeaders } = useHabitsSession()
  const [result, setResult] = useState<Availability & { key: string }>()
  const [revision, setRevision] = useState(0)
  const query = new URLSearchParams({ date, days: String(days), zone }).toString()
  const key = `${query}:${revision}`
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/google-calendar?${query}`, { headers: authHeaders, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error()
        const data: Availability = await response.json()
        if (!controller.signal.aborted) setResult({ ...data, key })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, status: "unavailable", busy: [] })
      })
    return () => controller.abort()
  }, [key, query, authHeaders])
  return { current: result?.key === key ? result : undefined, refresh: () => setRevision((n) => n + 1) }
}

export function GoogleCalendarControl({ current, refresh }: ReturnType<typeof useGoogleCalendar>) {
  const t = useTranslations("planner")
  const { authHeaders } = useHabitsSession()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const status = current?.status
  const connected = status === "connected"

  useEffect(() => {
    const url = new URL(window.location.href)
    const result = url.searchParams.get("google")
    if (result !== "failed" && result !== "connected") return
    if (result === "connected" && !status) return
    if (result === "failed") {
      setFailed(true)
      setOpen(true)
    } else if (connected) notify.success(t("connected"))
    url.searchParams.delete("google")
    window.history.replaceState(window.history.state, "", url)
  }, [t, status, connected])

  async function link(disconnect: boolean) {
    setFailed(false)
    setPending(true)
    try {
      const response = await fetch("/api/google-calendar", {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ disconnect }),
      })
      if (!response.ok) throw Error()
      if (!disconnect) {
        window.location.assign((await response.json()).url)
        return
      }
      setOpen(false)
      refresh()
    } catch {
      setFailed(true)
      if (disconnect) refresh()
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} aria-haspopup="dialog">
        {connected ? <CalendarCheck className="text-nutrition" /> : <CalendarDays />}
        {t("google")}
      </Button>
      <AppDialog open={open} onClose={() => setOpen(false)} title={t("google")} size="sm">
        <div className="space-y-4 text-sm">
          {failed && (
            <p role="alert" className="text-destructive">
              {t("failed")}
            </p>
          )}
          {!status ? (
            <p role="status">{t("checking")}</p>
          ) : status === "disabled" ? (
            <p>{t("googleDisabled")}</p>
          ) : (
            <>
              {connected && <p className="font-medium text-nutrition">{t("connected")}</p>}
              {status === "unavailable" && <p role="alert">{t("unavailable")}</p>}
              <p>{t("googlePrivacy")}</p>
              <div className="flex flex-wrap gap-2">
                {status !== "disconnected" && (
                  <Button disabled={pending} onClick={refresh}>
                    <RefreshCw />
                    {t("refresh")}
                  </Button>
                )}
                {status === "disconnected" ? (
                  <Button disabled={pending} onClick={() => link(false)}>
                    {t("connect")}
                  </Button>
                ) : (
                  <Button variant="outline" disabled={pending} onClick={() => link(true)}>
                    {t("disconnect")}
                  </Button>
                )}
                {status === "unavailable" && (
                  <Button variant="outline" disabled={pending} onClick={() => link(false)}>
                    {t("reconnect")}
                  </Button>
                )}
              </div>
            </>
          )}
          <p className="border-t pt-3 text-muted-foreground">{t("googleCopy")}</p>
        </div>
      </AppDialog>
    </>
  )
}
