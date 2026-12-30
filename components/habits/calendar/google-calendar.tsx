"use client"

import { useEffect, useId, useState } from "react"
import { CalendarDays, CalendarCheck, RefreshCw } from "lucide-react"
import { useTranslations } from "next-intl"
import { FieldSelect, FieldOption } from "@/components/ui/select"
import type { GoogleMode } from "@/lib/habits/google-connection"
import type { GoogleTarget } from "@/lib/habits/google-calendar"
import { useHabitsSession } from "../session-provider"
import { Button } from "../ui/button"
import { Label } from "../ui/label"
import { AppDialog } from "../ui/app-dialog"
import { notify } from "../ui/toast"
import type { useGoogleCalendar } from "./use-google-calendar"

export function EventDestination({ target, synced, onChange }: {
  target: GoogleTarget; synced: boolean; onChange: (value: boolean) => void
}) {
  const t = useTranslations("planner")
  const id = useId()
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("eventCalendar")}</Label>
      <FieldSelect id={id} className="w-full" value={synced ? "google" : "local"} onValueChange={v => onChange(v === "google")}>
        <FieldOption value="google">{t("googleSource", { name: target.name })}</FieldOption>
        <FieldOption value="local">{t("libertureOnly")}</FieldOption>
      </FieldSelect>
    </div>
  )
}

export function GoogleCalendarControl({ current, refresh, zone }: ReturnType<typeof useGoogleCalendar>) {
  const t = useTranslations("planner")
  const { ownerRequest } = useHabitsSession()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<"failed" | "revokeFailed" | "connectionChanged" | null>(null)
  const [mode, setMode] = useState<GoogleMode>("dedicated")
  const [selection, setSelection] = useState<{ connectionId: string; id: string }>()
  const id = useId()
  const connected = current?.status === "connected"
  const choices = current?.choices ?? []
  const selected = selection && selection.connectionId === current?.connectionId && choices.some(c => c.id === selection.id) ? selection.id : ""
  const setup = connected && current.syncEnabled && current.mode !== "busy" && !current.target

  async function send(action: "connect" | "finish" | "disconnect" | "select") {
    setPending(true)
    setError(null)
    try {
      const body = action === "connect" ? { action, mode: current?.syncEnabled ? mode : "busy" }
        : action === "select" ? { action, connectionId: current?.connectionId, zone, calendarId: selected || undefined }
        : action === "disconnect" ? { action, connectionId: current?.connectionId }
        : { action }
      const response = await ownerRequest("/api/google-calendar", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      })
      if (response.status === 409) {
        setError("connectionChanged")
        refresh()
        return
      }
      if (!response.ok) throw Error()
      if (action === "connect") {
        window.location.assign((await response.json()).url)
        return
      }
      if (action === "select") {
        notify.success(t("syncStarted"))
        setOpen(false)
      }
      setSelection(undefined)
      refresh()
    } catch {
      setError(action === "disconnect" ? "revokeFailed" : "failed")
      refresh()
    } finally {
      setPending(false)
    }
  }

  useEffect(() => {
    const url = new URL(window.location.href)
    const result = url.searchParams.get("google")
    if (result !== "failed" && result !== "finish") return
    url.searchParams.delete("google")
    window.history.replaceState(window.history.state, "", url)
    setOpen(true)
    if (result === "failed") setError("failed")
    else void send("finish")
  }, [])

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} aria-haspopup="dialog">
        {connected ? <CalendarCheck className="text-nutrition" /> : <CalendarDays />}
        {t("google")}
      </Button>
      <AppDialog open={open} onClose={() => { setOpen(false); setError(null) }} title={t("google")} size="sm">
        <div className="space-y-4 text-sm">
          {error && <p role="alert" className="text-destructive">{t(error)}</p>}
          {!current || pending ? <p role="status">{t("checking")}</p>
            : current.status === "disabled" ? <p>{t("googleDisabled")}</p>
            : current.status === "disconnected" ? (
              <>
                {current.syncEnabled ? (
                  <fieldset className="space-y-2">
                    <legend className="mb-1 font-medium">{t("chooseMode")}</legend>
                    {(["dedicated", "existing", "busy"] as const).map(value => (
                      <label key={value} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                        <input type="radio" className="mt-1 accent-primary" name={id} checked={mode === value} onChange={() => setMode(value)} />
                        <span><strong className="block font-medium">{t(`modes.${value}`)}</strong>
                          <span className="mt-1 block text-xs leading-5 text-muted-foreground">{t(`help.${value}`)}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                ) : <p>{t("help.busy")}</p>}
                {current.syncEnabled && mode !== "busy" && <p>{t("syncPrivacy")}</p>}
                <Button className="w-full" onClick={() => send("connect")}>{t("connect")}</Button>
              </>
            ) : (
              <>
                {!connected ? <p role="alert">{t("unavailable")}</p> : setup && current.creating ? (
                  <p role="status">{t("checkDedicated")}</p>
                ) : setup ? (
                  <>
                    {current.mode === "existing" ? (
                      <div className="space-y-2">
                        <Label htmlFor={id}>{t("chooseExisting")}</Label>
                        {choices.length ? (
                          <FieldSelect id={id} className="w-full" value={selected} onValueChange={value => setSelection({ connectionId: current.connectionId!, id: value })}>
                            <FieldOption value="" disabled>{t("selectCalendar")}</FieldOption>
                            {choices.map(c => <FieldOption key={c.id} value={c.id}>{c.primary ? t("primaryCalendar", { name: c.name }) : c.name}</FieldOption>)}
                          </FieldSelect>
                        ) : <p>{t("noCalendars")}</p>}
                      </div>
                    ) : <p>{t("createDedicated")}</p>}
                    <p className="text-muted-foreground">{t("syncPrivacy")}</p>
                    <Button className="w-full" disabled={current.mode === "existing" && !selected} onClick={() => send("select")}>
                      {t(current.mode === "existing" ? "startSync" : "createAndSync")}
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="break-words font-semibold text-nutrition">{current.target ? t("syncingWith", { name: current.target.name }) : t("connected")}</p>
                    <p>{current.target ? t("syncDetails") : t("help.busy")}</p>
                    {current.syncEnabled && <p className="text-muted-foreground">{t("disconnectHelp")}</p>}
                  </>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={refresh}><RefreshCw />{t("refresh")}</Button>
                  {current.mode && <Button variant="ghost" onClick={() => send("disconnect")}>{t("disconnect")}</Button>}
                </div>
              </>
            )}
          {current && (!current.syncEnabled || current.mode === "busy") && <p className="border-t pt-3 text-muted-foreground">{t("googleCopy")}</p>}
        </div>
      </AppDialog>
    </>
  )
}
