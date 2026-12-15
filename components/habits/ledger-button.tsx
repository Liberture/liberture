import { useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { format } from "date-fns"
import type { Ledger } from "@/lib/habits/ledger"
import { useHabitsSession } from "./session-provider"
import { AppDialog } from "./ui/app-dialog"
import { Button } from "./ui/button"
import { Input } from "./ui/input"

type Schedule = Ledger["schedules"][number]
type Entry = Record<string, string | number>
const actions = ["account", "income", "expense", "transfer", "schedule", "edit"] as const
const digits = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2

export function LedgerButton() {
  const t = useTranslations("ledger")
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("title")}
      </Button>
      {open && (
        <AppDialog open title={t("title")} onClose={() => setOpen(false)}>
          <LedgerPanel />
        </AppDialog>
      )}
    </>
  )
}

function LedgerPanel() {
  const t = useTranslations("ledger")
  const locale = useLocale()
  const { authHeaders } = useHabitsSession()
  const [book, setBook] = useState<Ledger>()
  const [action, setAction] = useState<string>("account")
  const [edit, setEdit] = useState<Schedule>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const pending = useRef<Entry | undefined>(undefined)
  const form = useRef<HTMLFormElement>(null)
  async function load(entry?: Entry) {
    if (busy) return
    setBusy(true)
    setError(false)
    pending.current = entry
    try {
      const response = await fetch("/api/ledger", {
        headers: { ...authHeaders, "Content-Type": "application/json" },
        method: entry ? "POST" : "GET",
        body: JSON.stringify(entry),
      })
      if (!response.ok) {
        if (response.status < 500) pending.current = undefined
        throw Error()
      }
      const next: Ledger = await response.json()
      pending.current = undefined
      setBook(next)
      setEdit(undefined)
      setAction(next.accounts.length ? "expense" : "account")
      form.current?.reset()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  const account = (id: string) => book!.accounts.find((a) => a.id === id)!
  function money(id: string, value: number) {
    const { currency } = account(id)
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(value / 10 ** digits(currency))
  }
  const options = book?.accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name} · {a.currency}
    </option>
  ))
  function submit(data: FormData) {
    const entry: Entry = {
      ...(Object.fromEntries(data) as Record<string, string>),
      action,
      requestId: crypto.randomUUID(),
    }
    const opening = action === "account"
    const field = opening ? "opening" : "amount"
    try {
      const currency = opening ? String(entry.currency).toUpperCase() : account(String(entry.account)).currency
      if (opening) entry.currency = currency
      const precision = digits(currency)
      const [whole, fraction = ""] = String(entry[field]).replace(",", ".").split(".")
      if (fraction.length > precision) throw Error()
      entry[field] = Number(whole + fraction.padEnd(precision, "0"))
      if (edit) entry.schedule = edit.id
      void load(entry)
    } catch {
      setError(true)
    }
  }
  return (
    <div className="space-y-4" aria-busy={busy}>
      <Button variant="outline" disabled={busy} onClick={() => load()}>
        {t("refresh")}
      </Button>
      {error && (
        <p role="alert">
          {t("error")} {pending.current && <Button onClick={() => load(pending.current)}>{t("retry")}</Button>}
        </p>
      )}
      {book && (
        <fieldset disabled={busy || !!pending.current} className="space-y-4">
          {book.accounts.map((a) => (
            <div key={a.id} className="flex justify-between rounded-lg bg-secondary p-3">
              <strong>{a.name}</strong>
              {money(a.id, a.balance)}
            </div>
          ))}
          <form
            ref={form}
            key={edit?.id ?? action}
            className="grid gap-3 sm:grid-cols-2 [&_select]:rounded-md [&_select]:border [&_select]:bg-background [&_select]:p-2"
            onSubmit={(e) => {
              e.preventDefault()
              submit(new FormData(e.currentTarget))
            }}
          >
            <select
              aria-label={t("action")}
              value={action}
              onChange={(e) => {
                setEdit(undefined)
                setAction(e.target.value)
              }}
            >
              {actions
                .filter((a) => a === "account" || (book.accounts.length && (a !== "edit" || edit)))
                .map((a) => (
                  <option key={a} value={a}>
                    {t(a)}
                  </option>
                ))}
            </select>
            <Input required name="name" placeholder={t("name")} aria-label={t("name")} defaultValue={edit?.name} />
            {action === "account" ? (
              <Input
                required
                name="currency"
                placeholder={t("currency")}
                aria-label={t("currency")}
                pattern="[a-zA-Z]{3}"
              />
            ) : (
              <>
                <select required name="account" aria-label={t("account")} defaultValue={edit?.account}>
                  {options}
                </select>
                {action === "transfer" && (
                  <select name="destination" aria-label={t("destination")}>
                    {options}
                  </select>
                )}
                <Input
                  required
                  name="date"
                  type="date"
                  aria-label={t("date")}
                  defaultValue={edit?.date ?? format(new Date(), "yyyy-MM-dd")}
                />
                {["schedule", "edit"].includes(action) && (
                  <select name="frequency" aria-label={t("frequency")} defaultValue={edit?.frequency ?? "monthly"}>
                    {(["weekly", "monthly", "yearly"] as const).map((f) => (
                      <option key={f} value={f}>
                        {t(f)}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}
            <Input
              required
              inputMode="decimal"
              pattern="-?[0-9]+([.,][0-9]+)?"
              name={action === "account" ? "opening" : "amount"}
              placeholder={t(action === "account" ? "opening" : "amount")}
              aria-label={t(action === "account" ? "opening" : "amount")}
              defaultValue={edit ? edit.amount / 10 ** digits(account(edit.account).currency) : undefined}
            />
            <Button type="submit">{t("save")}</Button>
          </form>
          <h3 className="font-semibold">{t("planned")}</h3>
          {book.schedules.map((s) => (
            <div key={s.id} className="space-y-2 border-b pb-3">
              <p>
                {s.date} · {s.name} · {account(s.account).name} · {money(s.account, s.amount)} · {t(s.frequency)}
              </p>
              <div className="flex flex-wrap gap-2">
                {(["confirm", "edit", s.paused ? "resume" : "pause", "cancel"] as const).map((a) => (
                  <Button
                    key={a}
                    size="sm"
                    variant={a === "confirm" ? "default" : "outline"}
                    disabled={a === "confirm" && s.paused}
                    onClick={() => {
                      if (a === "edit") {
                        setEdit(s)
                        setAction(a)
                        requestAnimationFrame(() => form.current?.scrollIntoView())
                        return
                      }
                      if (a === "cancel" && !window.confirm(t("remove"))) return
                      void load({
                        action: a,
                        requestId: crypto.randomUUID(),
                        schedule: s.id,
                        ...(a === "confirm" ? { date: s.date, version: s.version } : {}),
                      })
                    }}
                  >
                    {t(a)}
                  </Button>
                ))}
              </div>
            </div>
          ))}
          <h3 className="font-semibold">{t("posted")}</h3>
          {book.movements
            .slice()
            .reverse()
            .map((m, i) => (
              <p key={i}>
                {m.date} · {t(m.action)} · {m.name} · {account(m.account).name}
                {m.destination && ` → ${account(m.destination).name}`} · {money(m.account, m.amount)}
              </p>
            ))}
        </fieldset>
      )}
    </div>
  )
}
