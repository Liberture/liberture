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
  ChevronLeft,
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
import { decimalAmount, formatMoney, minorUnits, ledgerCurrencies } from "@/lib/habits/ledger-money"
import { BalanceEquivalents, BitcoinUnit, CurrencyConverter, ReceivedAmount } from "./ledger-converter"
import dynamic from "next/dynamic"
import { LedgerSelect } from "./ledger-select"
import { CategoryField, useCategoryLabel } from "./ledger-category"
import { nextPillarHex } from "@/lib/habits/pillars"
import { useHabitsSession } from "./session-provider"
import { AppDialog } from "./ui/app-dialog"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import styles from "./ledger.module.css"

const Portfolio = dynamic(() => import("./ledger-portfolio"), {
  loading: () => (
    <div className={styles.empty}>
      <RefreshCw className="animate-spin" />
    </div>
  ),
})

type Account = Ledger["accounts"][number]
type Schedule = Ledger["schedules"][number]
type Correction = { posting: Ledger["movements"][number]; index: number }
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
const today = () => format(new Date(), "yyyy-MM-dd")

export default function LedgerPanel({ close }: { close: () => void }) {
  const t = useTranslations("ledger")
  const locale = useLocale()
  const { authHeaders } = useHabitsSession()
  const [book, setBook] = useState<Ledger>()
  const [selected, setSelected] = useState("")
  const [overview, setOverview] = useState(false)
  const [action, setAction] = useState<Action>()
  const [converting, setConverting] = useState(false)
  const [edit, setEdit] = useState<Schedule>()
  const [correction, setCorrection] = useState<Correction>()
  const categoryLabel = useCategoryLabel()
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
  const [bitcoin, setBitcoin] = useState("BTC")
  const display = (currency: string) => (currency === "BTC" ? bitcoin : currency)
  const money = (amount: number, code = account?.currency) =>
    code ? formatMoney(amount, display(code), locale) : ""
  const totals = new Map<string, { income: number; expense: number }>()
  for (const m of book?.movements ?? []) {
    if (!m.date.startsWith(month) || m.action === "transfer") continue
    const row = totals.get(m.account) ?? { income: 0, expense: 0 }
    row[m.action] += m.amount
    totals.set(m.account, row)
  }
  const date = (day: string) =>
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: day.slice(0, 4) !== month.slice(0, 4) ? "numeric" : undefined,
    }).format(parseISO(day))
  const filtered = movements.filter((m) =>
    `${m.name} ${m.action === "expense" ? categoryLabel(m.category) : ""}`
      .toLocaleLowerCase(locale)
      .includes(query.trim().toLocaleLowerCase(locale)),
  )
  const accounts = book?.accounts ?? []
  const rail = useRef<HTMLDivElement>(null)
  const railWidth = useRef(0)
  const index = account ? accounts.indexOf(account) : 0
  useEffect(() => {
    const el = rail.current
    if (!el) return
    const align = () => {
      railWidth.current = el.clientWidth
      const active = el.querySelector<HTMLElement>("[data-active=true]")
      if (active) el.scrollLeft = active.offsetLeft
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(el)
    return () => observer.disconnect()
  }, [action, converting, book, overview])
  function choose(id: string) {
    setSelected(id)
    setQuery("")
    setOverview(false)
    const el = rail.current
    if (el) el.scrollLeft = accounts.findIndex((a) => a.id === id) * el.clientWidth
  }
  function start(next?: Action, s?: Schedule) {
    setCorrection(undefined)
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
        else if (entry.account && entry.action !== "correct") setSelected(String(entry.account))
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
      {(action && account) || converting || overview ? (
        <Button
          disabled={busy || !!pending.current}
          aria-label={t("back")}
          onClick={() => (overview ? setOverview(false) : converting ? setConverting(false) : start())}
        >
          <ArrowLeft />
        </Button>
      ) : (
        <Wallet />
      )}
      <h2>{t(overview ? "allAccounts" : action ? "newEntry" : "title")}</h2>
      {!action && !converting && !overview && (
        <Button onClick={() => setConverting(true)} disabled={busy}>
          <ArrowLeftRight />
          {t("convert")}
        </Button>
      )}
      {!action && !converting && (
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
        <fieldset
          className={!overview && !converting && !action && account ? styles.dashboard : "min-w-0"}
          disabled={busy || !!pending.current}
          aria-busy={busy}
        >
          {overview ? (
            <Portfolio book={book} choose={choose} />
          ) : converting ? (
            <CurrencyConverter
              currency={display(account?.currency ?? "USD")}
              balance={account?.balance ?? 0}
              currencies={accounts.map((a) => a.currency)}
            />
          ) : action || !account ? (
            <EntryForm
              initialBitcoin={bitcoin}
              key={action ?? "first"}
              action={action ?? "account"}
              accounts={accounts}
              current={account}
              edit={edit}
              correction={correction}
              categories={[...book.movements, ...book.schedules].flatMap((row) =>
                row.category ? [row.category] : [],
              )}
              submit={load}
              addAccount={() => start("account")}
            />
          ) : (
            <div className={styles.layout}>
              <aside>
                <div
                  ref={rail}
                  data-no-swipe
                  className={styles.rail}
                  aria-label={t("choose")}
                  role="group"
                  onScroll={(e) => {
                    const el = e.currentTarget
                    if (!el.clientWidth || railWidth.current !== el.clientWidth) return
                    const next = accounts[Math.round(el.scrollLeft / (el.scrollWidth / accounts.length))]
                    if (next && next !== account) {
                      setSelected(next.id)
                      setQuery("")
                    }
                  }}
                >
                  {accounts.map((card, i) => (
                    <div
                      key={card.id}
                      inert={card !== account}
                      aria-hidden={card !== account}
                      data-active={card === account}
                      className={styles.balance}
                      style={{ "--pillar": nextPillarHex(i) } as React.CSSProperties}
                    >
                      <div className={styles.picker}>
                        <Wallet size={18} />
                        <span>
                          {card.name} · {card.currency}
                        </span>
                        <Button onClick={() => start("account")}>
                          <Plus /> {t("add")}
                        </Button>
                      </div>
                      <div className={styles.balanceLabel}>
                        <small>{t("balance")}</small>
                        {card.currency === "BTC" && <BitcoinUnit unit={bitcoin} change={setBitcoin} />}
                      </div>
                      <strong>{money(card.balance, card.currency)}</strong>
                      <div className={styles.totals}>
                        {(["income", "expense"] as const).map((kind) => {
                          const Icon = icons[kind]
                          return (
                            <div key={kind}>
                              <small>
                                <Icon size={16} />
                                {t(kind)}
                              </small>
                              <b>{money(totals.get(card.id)?.[kind] ?? 0, card.currency)}</b>
                            </div>
                          )
                        })}
                      </div>
                      <small>
                        {t("monthlyStats")} ·{" "}
                        {new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(new Date())}
                      </small>
                    </div>
                  ))}
                </div>
                {accounts.length > 1 && (
                  <div className={styles.navigation}>
                    <Button
                      aria-label={t("previousAccount")}
                      disabled={!index}
                      onClick={() => choose(accounts[index - 1].id)}
                    >
                      <ChevronLeft />
                    </Button>
                    <Button onClick={() => setOverview(true)}>{t("allAccounts")}</Button>
                    <span>
                      {index + 1} / {accounts.length}
                    </span>
                    <Button
                      aria-label={t("nextAccount")}
                      disabled={index === accounts.length - 1}
                      onClick={() => choose(accounts[index + 1].id)}
                    >
                      <ChevronRight />
                    </Button>
                  </div>
                )}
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
                <BalanceEquivalents currency={display(account.currency)} balance={account.balance} />
              </aside>
              <div className={styles.activity}>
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
                              {s.category && `${categoryLabel(s.category)} · `}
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
                    {!query && !movements.length && !!account.opening && (
                      <div className={styles.row}>
                        <i>
                          <Landmark />
                        </i>
                        <span>
                          {t("opening")}
                          <small>{t("openingNote")}</small>
                        </span>
                        <b>{money(account.opening)}</b>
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
                                {m.action === "expense" && ` · ${categoryLabel(m.category)}`}
                                {m.destination && ` · ${other?.name}`}
                                {m.destinationAmount !== undefined &&
                                  other &&
                                  ` · ${money(incoming ? m.amount : m.destinationAmount, other.currency)}`}
                              </small>
                            </span>
                            <b data-positive={incoming}>
                              {incoming ? "+" : "−"}
                              {money(incoming ? (m.destinationAmount ?? m.amount) : m.amount)}
                            </b>
                            <Button
                              aria-label={t("correctNamed", { name: m.name })}
                              title={t("correct")}
                              onClick={() => {
                                start(m.action)
                                setCorrection({ posting: m, index: book.movements.indexOf(m) })
                              }}
                            >
                              <Pencil />
                            </Button>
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
  correction,
  categories,
  initialBitcoin,
  action,
  accounts,
  current,
  edit,
  submit,
  addAccount,
}: {
  initialBitcoin: string
  correction?: Correction
  categories: string[]
  action: Action
  accounts: Account[]
  current?: Account
  edit?: Schedule
  submit: (entry: Entry) => void
  addAccount: () => void
}) {
  const t = useTranslations("ledger")
  const original = correction?.posting ?? edit
  const categoryLabel = useCategoryLabel()
  const [source, setSource] = useState(original?.account ?? current?.id)
  const locale = useLocale()
  const [invalid, setInvalid] = useState(false)
  const opening = action === "account",
    recurring = action === "schedule" || action === "edit"
  const currency = accounts.find((a) => a.id === source)?.currency ?? "USD"
  const destinations = accounts.filter((a) => a.id !== source)
  const [target, setTarget] = useState(correction?.posting.destination ?? "")
  const destination = destinations.find((a) => a.id === target) ?? destinations[0]
  const foreign = action === "transfer" && destination && destination.currency !== currency
  const [unit, setUnit] = useState(currency)
  const [bitcoin, setBitcoin] = useState(initialBitcoin)
  const base = opening ? unit : currency
  const denomination = base === "BTC" ? bitcoin : base
  const receiveUnit = destination?.currency === "BTC" ? bitcoin : destination?.currency
  const [sent, setSent] = useState(original ? decimalAmount(original.amount, denomination) : opening ? "0" : "")
  const parsed = minorUnits(sent, denomination, locale)
  function resetAmount() {
    setSent(opening ? "0" : "")
    setInvalid(false)
  }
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
    const amount = parsed
    if (amount === null || (!opening && amount <= 0)) {
      setInvalid(true)
      return
    }
    entry[field] = amount
    if (foreign) {
      const received = minorUnits(String(entry.destinationAmount), receiveUnit, locale)
      if (received === null || received <= 0) {
        setInvalid(true)
        return
      }
      entry.destinationAmount = received
    }
    setInvalid(false)
    if (edit) entry.schedule = edit.id
    if (correction) {
      entry.action = "correct"
      entry.movement = correction.index
      entry.version = correction.posting.history?.length ?? 0
      entry.account = correction.posting.account
    }
    submit(entry)
  }
  const options = (rows: Account[]) => rows.map((a) => ({ value: a.id, label: `${a.name} · ${a.currency}` }))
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
        <h2>{t(correction ? "correct" : !current ? "first" : opening ? "add" : action)}</h2>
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
          defaultValue={original?.name}
        />
      </label>
      {(action === "expense" || recurring) && <CategoryField initial={original?.category} custom={categories} />}
      {correction ? (
        <small>
          {t(correction.posting.action)} · {accounts.find((a) => a.id === source)?.name}
          {correction.posting.destination && ` → ${destination.name}`}
        </small>
      ) : opening ? (
        <label>
          {t("currency")}
          <LedgerSelect
            label={t("currency")}
            name="currency"
            value={unit}
            change={(next) => {
              setUnit(next)
              resetAmount()
            }}
            options={ledgerCurrencies}
          />
        </label>
      ) : (
        <>
          <label>
            {t("account")}
            <LedgerSelect
              label={t("account")}
              name="account"
              value={source}
              change={(next) => {
                if (accounts.find((a) => a.id === next)?.currency !== currency) resetAmount()
                setSource(next)
              }}
              options={options(accounts)}
            />
          </label>
          {action === "transfer" &&
            (destinations.length ? (
              <label>
                {t("destination")}
                <LedgerSelect
                  label={t("destination")}
                  name="destination"
                  value={destination.id}
                  change={setTarget}
                  options={options(destinations)}
                />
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
            {` · ${denomination}`}
            <Input
              name={field}
              inputMode="decimal"
              required
              placeholder="0"
              value={sent}
              onChange={(e) => {
                setSent(e.target.value)
                setInvalid(false)
              }}
            />
          </label>
          {base === "BTC" && (
            <>
              <BitcoinUnit
                unit={bitcoin}
                change={(next) => {
                  if (sent && parsed === null) {
                    setInvalid(true)
                    return
                  }
                  if (parsed !== null) setSent(decimalAmount(parsed, next))
                  setBitcoin(next)
                }}
              />
              <small>{t(bitcoin === "BTC" ? "btcHint" : "wholeSats")}</small>
            </>
          )}
          {!foreign && parsed !== null && parsed !== 0 && (
            <BalanceEquivalents currency={denomination} balance={parsed} />
          )}
          {foreign && (
            <ReceivedAmount
              initial={correction?.posting.destinationAmount}
              key={`${source}:${destination.id}`}
              amount={sent}
              from={denomination}
              to={receiveUnit}
              change={setBitcoin}
            />
          )}
          {invalid && <p role="alert">{t("invalidAmount")}</p>}
          {!opening && (
            <label>
              {t(recurring ? "due" : "date")}
              <Input type="date" required name="date" defaultValue={original?.date ?? today()} />
            </label>
          )}
          {recurring && (
            <label>
              {t("frequency")}
              <LedgerSelect
                label={t("frequency")}
                name="frequency"
                value={edit?.frequency ?? "monthly"}
                options={(["weekly", "monthly", "yearly"] as const).map((f) => ({ value: f, label: t(f) }))}
              />
            </label>
          )}
          {!!correction?.posting.history?.length && (
            <details className={styles.history}>
              <summary>{t("history")}</summary>
              {correction.posting.history
                .slice()
                .reverse()
                .map((h, i) => (
                  <p key={i}>
                    {h.date} · {h.name} · {formatMoney(h.amount, denomination, locale)}
                    {h.category && ` · ${categoryLabel(h.category)}`}
                    {h.destinationAmount !== undefined &&
                      ` → ${formatMoney(h.destinationAmount, receiveUnit, locale)}`}
                    <small>{t("changedAt", { time: new Date(h.changedAt).toLocaleString(locale) })}</small>
                  </p>
                ))}
            </details>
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
