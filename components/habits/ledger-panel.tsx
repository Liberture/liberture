import { useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { format, parseISO } from "date-fns"
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  Wallet,
  X,
  ReceiptText,
  Landmark,
  Pause,
  Play,
  Pencil,
  Trash2,
} from "lucide-react"
import type { Ledger } from "@/lib/habits/ledger"
import { useHabitsSession } from "./session-provider"
import { AppDialog } from "./ui/app-dialog"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import styles from "./ledger.module.css"

type Account = Ledger["accounts"][number]
type Schedule = Ledger["schedules"][number]
type Entry = Record<string, string | number>
const icons = {
  expense: ArrowUpRight,
  income: ArrowDownLeft,
  transfer: ArrowLeftRight,
  schedule: CalendarClock,
  account: Landmark,
  edit: Pencil,
}
type Action = keyof typeof icons
const digits = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2
const today = () => format(new Date(), "yyyy-MM-dd")

export default function LedgerPanel({ close }: { close: () => void }) {
  const t = useTranslations("ledger")
  const locale = useLocale()
  const { authHeaders } = useHabitsSession()
  const [book, setBook] = useState<Ledger>()
  const [selected, setSelected] = useState("")
  const [action, setAction] = useState<Action>()
  const [edit, setEdit] = useState<Schedule>()
  const [bills, setBills] = useState(false)
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [notice, setNotice] = useState("")
  const pending = useRef<Entry | undefined>(undefined)
  const lock = useRef(false)
  const account = book?.accounts.find((a) => a.id === selected) ?? book?.accounts[0]
  const movements = (book?.movements ?? [])
    .filter((m) => m.account === account?.id || m.destination === account?.id)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
  const schedules = (book?.schedules ?? []).filter((s) => s.account === account?.id)
  const upcoming = schedules.filter((s) => !s.paused)
  const month = today().slice(0, 7)
  const sum = (kind: "income" | "expense") =>
    movements.reduce((total, m) => total + (m.date.startsWith(month) && m.action === kind ? m.amount : 0), 0)
  const money = (amount: number) =>
    account
      ? new Intl.NumberFormat(locale, { style: "currency", currency: account.currency }).format(
          amount / 10 ** digits(account.currency),
        )
      : ""
  const date = (day: string) =>
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: day.slice(0, 4) !== month.slice(0, 4) ? "numeric" : undefined,
    }).format(parseISO(day))
  const filtered = movements.filter((m) =>
    m.name.toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)),
  )
  const accounts = book?.accounts ?? []
  function start(next?: Action, s?: Schedule) {
    setAction(next)
    setEdit(s)
    setNotice("")
    setError(false)
  }
  async function load(entry?: Entry) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError(false)
    setNotice("")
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
      start()
      if (entry) {
        setNotice(t(entry.action === "confirm" ? "paid" : "recorded"))
        if (entry.action === "account") setSelected(String(entry.requestId))
        else if (entry.account) setSelected(String(entry.account))
        if (entry.account || entry.action === "account")
          setBills(["edit", "schedule"].includes(String(entry.action)))
        setQuery("")
      }
    } catch {
      setError(true)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(""), 2500)
    return () => clearTimeout(timer)
  }, [notice])
  const header = (
    <header className={styles.header}>
      {action && account ? (
        <Button disabled={busy || !!pending.current} aria-label={t("back")} onClick={() => start()}>
          <ArrowLeft />
        </Button>
      ) : (
        <Wallet />
      )}
      <h2>{t(action ? "newEntry" : "title")}</h2>
      {!action && (
        <Button aria-label={t("refresh")} onClick={() => load()} disabled={busy}>
          <RefreshCw className={busy ? "animate-spin" : ""} />
        </Button>
      )}
      <Button aria-label={t("close")} onClick={close}>
        <X />
      </Button>
    </header>
  )
  return (
    <AppDialog
      open
      onClose={close}
      title={t("title")}
      header={header}
      className={styles.panel}
      bodyClassName={styles.body}
    >
      {error && (
        <div role="alert" className={styles.alert}>
          {t("error")}
          <Button onClick={() => load(pending.current)}>{t(pending.current ? "retry" : "refresh")}</Button>
        </div>
      )}
      {notice && (
        <div role="status" className={styles.notice}>
          <Check size={16} />
          {notice}
        </div>
      )}
      {!book && !error && (
        <div className={styles.empty}>
          <RefreshCw className="animate-spin" />
        </div>
      )}
      {book && (
        <fieldset className="min-w-0" disabled={busy || !!pending.current} aria-busy={busy}>
          {action || !account ? (
            <EntryForm
              key={action ?? "first"}
              action={action ?? "account"}
              accounts={accounts}
              current={account}
              edit={edit}
              submit={load}
              addAccount={() => start("account")}
            />
          ) : (
            <div className={styles.layout}>
              <aside>
                <div className={styles.balance}>
                  <div className={styles.picker}>
                    <Wallet size={18} />
                    <select
                      aria-label={t("choose")}
                      value={account.id}
                      onChange={(e) => {
                        setSelected(e.target.value)
                        setQuery("")
                      }}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} · {a.currency}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={16} />
                    <Button aria-label={t("add")} title={t("add")} onClick={() => start("account")}>
                      <Plus />
                    </Button>
                  </div>
                  <small>{t("balance")}</small>
                  <strong>{money(account.balance)}</strong>
                  <div className={styles.totals}>
                    {(["income", "expense"] as const).map((kind) => {
                      const Icon = icons[kind]
                      return (
                        <div key={kind}>
                          <small>
                            <Icon size={16} />
                            {t(kind)}
                          </small>
                          <b>{money(sum(kind))}</b>
                        </div>
                      )
                    })}
                  </div>
                  <small>
                    {t("monthlyStats")} ·{" "}
                    {new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(new Date())}
                  </small>
                </div>
                <div className={styles.actions}>
                  {(["expense", "income", "transfer", "schedule"] as const).map((kind) => {
                    const Icon = icons[kind]
                    return (
                      <Button key={kind} data-kind={kind} onClick={() => start(kind)}>
                        <i>
                          <Icon />
                        </i>
                        {t(kind === "schedule" ? "bill" : kind)}
                      </Button>
                    )
                  })}
                </div>
                {!bills && upcoming[0] && (
                  <button className={styles.next} onClick={() => setBills(true)}>
                    <CalendarClock />
                    <span>
                      <small>
                        {t("nextBill")} · {date(upcoming[0].date)}
                      </small>
                      {upcoming[0].name}
                    </span>
                    <b>{money(upcoming[0].amount)}</b>
                    <ChevronRight size={16} />
                  </button>
                )}
                <Button className={styles.add} onClick={() => start("account")}>
                  <Plus />
                  {t("add")}
                </Button>
              </aside>
              <div className={styles.activity}>
                <nav>
                  <Button aria-pressed={!bills} onClick={() => setBills(false)}>
                    {t("activity")}
                  </Button>
                  <Button aria-pressed={bills} onClick={() => setBills(true)}>
                    {t("upcoming")}
                    <span>{schedules.length}</span>
                  </Button>
                </nav>
                {bills ? (
                  <>
                    {!schedules.length && (
                      <div className={styles.empty}>
                        <CalendarClock />
                        <b>{t("noBills")}</b>
                        <p>{t("billHint")}</p>
                      </div>
                    )}
                    {schedules.map((s) => (
                      <div key={s.id} className={styles.bill}>
                        <div className={styles.row} data-kind="schedule">
                          <i>
                            <CalendarClock />
                          </i>
                          <span>
                            {s.name}
                            <small>
                              {t(s.frequency)} · {date(s.date)}{" "}
                              {s.paused
                                ? t("paused")
                                : s.date <= today()
                                  ? t(s.date === today() ? "today" : "overdue")
                                  : ""}
                            </small>
                          </span>
                          <b>{money(s.amount)}</b>
                        </div>
                        <div className={styles.controls}>
                          {!s.paused && (
                            <Button
                              className={styles.primary}
                              onClick={() =>
                                load({
                                  action: "confirm",
                                  schedule: s.id,
                                  version: s.version,
                                  date: s.date,
                                  requestId: crypto.randomUUID(),
                                })
                              }
                            >
                              <Check />
                              {t("confirm")}
                            </Button>
                          )}
                          <Button aria-label={t("edit")} title={t("edit")} onClick={() => start("edit", s)}>
                            <Pencil />
                          </Button>
                          <Button
                            title={t(s.paused ? "resume" : "pause")}
                            aria-label={t(s.paused ? "resume" : "pause")}
                            onClick={() =>
                              load({
                                action: s.paused ? "resume" : "pause",
                                schedule: s.id,
                                requestId: crypto.randomUUID(),
                              })
                            }
                          >
                            {s.paused ? (
                              <>
                                <Play />
                                {t("resume")}
                              </>
                            ) : (
                              <Pause />
                            )}
                          </Button>
                          <Button
                            title={t("cancel")}
                            aria-label={t("cancel")}
                            onClick={() => {
                              if (window.confirm(t("remove")))
                                void load({ action: "cancel", schedule: s.id, requestId: crypto.randomUUID() })
                            }}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </div>
                    ))}
                    <Button className={styles.add} onClick={() => start("schedule")}>
                      <Plus />
                      {t("schedule")}
                    </Button>
                  </>
                ) : (
                  <>
                    {!!movements.length && (
                      <div className={styles.search}>
                        <Search size={17} />
                        <Input
                          type="search"
                          aria-label={t("search")}
                          placeholder={t("search")}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </div>
                    )}
                    {!filtered.length && (
                      <div className={styles.empty}>
                        <ReceiptText />
                        <b>{t(query ? "noResults" : "empty")}</b>
                        {!query && <p>{t("emptyHint")}</p>}
                      </div>
                    )}
                    {filtered.map((m, i) => {
                      const Icon = icons[m.action],
                        incoming = m.action === "income" || m.destination === account.id
                      const other = accounts.find((a) => a.id === (incoming ? m.account : m.destination))
                      return (
                        <div key={i}>
                          {filtered[i - 1]?.date !== m.date && <h3>{date(m.date)}</h3>}
                          <div className={styles.row} data-kind={m.action}>
                            <i>
                              <Icon />
                            </i>
                            <span>
                              {m.name}
                              <small>
                                {t(m.action)}
                                {m.destination && ` · ${other?.name}`}
                              </small>
                            </span>
                            <b data-positive={incoming}>
                              {incoming ? "+" : "−"}
                              {money(m.amount)}
                            </b>
                          </div>
                        </div>
                      )
                    })}
                  </>
                )}
              </div>
            </div>
          )}
        </fieldset>
      )}
    </AppDialog>
  )
}

function EntryForm({
  action,
  accounts,
  current,
  edit,
  submit,
  addAccount,
}: {
  action: Action
  accounts: Account[]
  current?: Account
  edit?: Schedule
  submit: (entry: Entry) => void
  addAccount: () => void
}) {
  const t = useTranslations("ledger")
  const [source, setSource] = useState(edit?.account ?? current?.id)
  const [invalid, setInvalid] = useState(false)
  const opening = action === "account",
    recurring = action === "schedule" || action === "edit"
  const currency = accounts.find((a) => a.id === source)?.currency ?? "USD"
  const destinations = accounts.filter((a) => a.id !== source && a.currency === currency)
  const Icon = icons[action]
  const field = opening ? "opening" : "amount"
  const noDestination = action === "transfer" && !destinations.length
  function save(data: FormData) {
    const entry: Entry = {
      ...(Object.fromEntries(data) as Record<string, string>),
      action,
      requestId: crypto.randomUUID(),
    }
    if (opening) entry.currency = String(entry.currency).toUpperCase()
    const places = digits(opening ? String(entry.currency) : currency)
    const [whole, fraction = ""] = String(entry[field]).replace(",", ".").split(".")
    const amount = Number(whole + fraction.padEnd(places, "0"))
    if (fraction.length > places || !Number.isSafeInteger(amount) || (!opening && amount <= 0)) {
      setInvalid(true)
      return
    }
    entry[field] = amount
    setInvalid(false)
    if (edit) entry.schedule = edit.id
    submit(entry)
  }
  const options = (rows: Account[]) =>
    rows.map((a) => (
      <option key={a.id} value={a.id}>
        {a.name} · {a.currency}
      </option>
    ))
  return (
    <form
      className={styles.form}
      data-kind={action}
      onSubmit={(e) => {
        e.preventDefault()
        save(new FormData(e.currentTarget))
      }}
    >
      <div className={styles.formTitle}>
        <i>
          <Icon />
        </i>
        <h2>{t(!current ? "first" : opening ? "add" : action)}</h2>
        {!current && <p>{t("intro")}</p>}
      </div>
      <label>
        {t("name")}
        <Input
          name="name"
          required
          maxLength={100}
          data-autofocus
          placeholder={t(opening ? "accountHint" : "entryHint")}
          defaultValue={edit?.name}
        />
      </label>
      {opening ? (
        <label>
          {t("currency")}
          <Input
            name="currency"
            required
            defaultValue={currency}
            pattern="[a-zA-Z]{3}"
            maxLength={3}
            className="uppercase"
          />
        </label>
      ) : (
        <>
          <label>
            {t("account")}
            <select name="account" value={source} onChange={(e) => setSource(e.target.value)}>
              {options(accounts)}
            </select>
          </label>
          {action === "transfer" &&
            (destinations.length ? (
              <label>
                {t("destination")}
                <select name="destination" required>
                  {options(destinations)}
                </select>
              </label>
            ) : (
              <>
                <p>{t("transferHint")}</p>
                <Button type="button" className={styles.primary} onClick={addAccount}>
                  <Plus />
                  {t("add")}
                </Button>
              </>
            ))}
        </>
      )}
      {!noDestination && (
        <>
          <label>
            {t(field)}
            {!opening && ` · ${currency}`}
            <Input
              name={field}
              inputMode="decimal"
              required
              pattern="-?[0-9]+([.,][0-9]+)?"
              placeholder="0"
              defaultValue={edit ? edit.amount / 10 ** digits(currency) : opening ? "0" : undefined}
            />
          </label>
          {invalid && <p role="alert">{t("invalidAmount")}</p>}
          {!opening && (
            <label>
              {t(recurring ? "due" : "date")}
              <Input type="date" required name="date" defaultValue={edit?.date ?? today()} />
            </label>
          )}
          {recurring && (
            <label>
              {t("frequency")}
              <select name="frequency" defaultValue={edit?.frequency ?? "monthly"}>
                {(["weekly", "monthly", "yearly"] as const).map((f) => (
                  <option key={f} value={f}>
                    {t(f)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button type="submit" className={styles.primary}>
            <Check />
            {t(opening ? "add" : "save")}
          </Button>
        </>
      )}
    </form>
  )
}
