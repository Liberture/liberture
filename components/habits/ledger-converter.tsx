import { useEffect, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { ArrowLeftRight } from "lucide-react"
import {
  convertMinor,
  currencyOf,
  combinedBalance,
  decimalAmount,
  formatMoney,
  minorUnits,
  ledgerCurrencies,
  primaryCurrencies,
  type ExchangeRates,
} from "@/lib/habits/ledger-money"
import { useHabitsSession } from "./session-provider"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import styles from "./ledger.module.css"
import { LedgerSelect } from "./ledger-select"

function useRates() {
  const { authHeaders } = useHabitsSession()
  const [rates, setRates] = useState<ExchangeRates | null>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const refresh = () =>
      fetch("/api/ledger/rates", { headers: authHeaders, signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw Error()
          const result: ExchangeRates = await response.json()
          if (!controller.signal.aborted) setRates(result)
        })
        .catch(() => {
          if (!controller.signal.aborted) setRates(null)
        })
    refresh()
    const timer = setInterval(refresh, 61000)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [authHeaders, attempt])
  return {
    rates,
    retry: () => {
      setRates(undefined)
      setAttempt((n) => n + 1)
    },
  }
}

function RateStamp({ rates }: { rates: ExchangeRates }) {
  const t = useTranslations("ledger"),
    locale = useLocale()
  return (
    <>
      {rates.coinbaseAt
        ? t("spot", { time: new Date(rates.coinbaseAt).toLocaleTimeString(locale) })
        : t("daily", { date: rates.date })}
    </>
  )
}

function RateNote({ rates, retry, from, to }: ReturnType<typeof useRates> & { from: string; to: string }) {
  const t = useTranslations("ledger")
  const locale = useLocale()
  if (currencyOf(from) === currencyOf(to)) return <small>{t("btcHint")}</small>
  if (rates === undefined) return <small role="status">{t("loadingRate")}</small>
  if (!rates)
    return (
      <small role="status">
        {t("offline")}{" "}
        <Button type="button" onClick={retry}>
          {t("refresh")}
        </Button>
      </small>
    )
  const price = (unit: string) => rates.perUSD[currencyOf(unit)] * (unit === "sats" ? 1e8 : 1)
  if (!price(from) || !price(to)) return <small>{t("offline")}</small>
  const rate = new Intl.NumberFormat(locale, { maximumSignificantDigits: 8 }).format(price(to) / price(from))
  return (
    <small>
      1 {from} ≈ {rate} {to}
      <br />
      {rates.coinbaseAt ? (
        <RateStamp rates={rates} />
      ) : (
        <>
          {t("reference", { date: rates.date })} ·{" "}
          <a href="https://github.com/fawazahmed0/exchange-api" target="_blank" rel="noreferrer">
            {t("provider")}
          </a>
        </>
      )}
    </small>
  )
}

export function Portfolio({
  accounts,
  choose,
}: {
  accounts: { id: string; name: string; balance: number; currency: string }[]
  choose: (id: string) => void
}) {
  const t = useTranslations("ledger"),
    locale = useLocale()
  const { rates, retry } = useRates()
  const totals = primaryCurrencies.map((code) => ({ code, value: combinedBalance(accounts, code, rates) }))
  return (
    <section className={styles.form}>
      <h2>{t("allAccounts")}</h2>
      <div className={styles.equivalents}>
        <div>
          <b>{t("equivalents")}</b>
          {rates && (
            <small>
              <RateStamp rates={rates} />
            </small>
          )}
        </div>
        {totals.map(({ code, value }) => (
          <div key={code}>
            <span>{code}</span>
            <strong>
              {value === null ? (
                "—"
              ) : (
                <>
                  ≈ {formatMoney(value, code, locale)}
                  {code === "BTC" && <small>{formatMoney(value, "sats", locale)}</small>}
                </>
              )}
            </strong>
          </div>
        ))}
        {rates === undefined ? (
          <small>{t("loadingRate")}</small>
        ) : (
          totals.some((row) => row.value === null) && (
            <small>
              {t("ratesUnavailable")} <Button onClick={retry}>{t("refresh")}</Button>
            </small>
          )
        )}
      </div>
      {accounts.map((a) => (
        <Button key={a.id} className={styles.accountRow} onClick={() => choose(a.id)}>
          <span>
            {a.name} · {a.currency}
          </span>
          <b>{formatMoney(a.balance, a.currency, locale)}</b>
        </Button>
      ))}
    </section>
  )
}

export function BalanceEquivalents({ currency, balance }: { currency: string; balance: number }) {
  const t = useTranslations("ledger")
  const locale = useLocale()
  const { rates, retry } = useRates()
  const targets = primaryCurrencies.filter((code) => code !== currencyOf(currency))
  return (
    <section className={styles.equivalents} aria-label={t("equivalents")}>
      <div>
        <b>{t("equivalents")}</b>
        {rates && (
          <small>
            <RateStamp rates={rates} />
          </small>
        )}
      </div>
      {currencyOf(currency) === "BTC" && (
        <div>
          ₿ <strong>= {formatMoney(balance, currency === "BTC" ? "sats" : "BTC", locale)}</strong>
        </div>
      )}
      {rates === undefined ? (
        <small role="status">{t("loadingRate")}</small>
      ) : !rates || !rates.perUSD[currencyOf(currency)] ? (
        <div>
          <small>{t("ratesUnavailable")}</small>
          <Button type="button" onClick={retry}>
            {t("refresh")}
          </Button>
        </div>
      ) : (
        targets.map((code) => {
          const amount = convertMinor(balance, currency, code, rates)
          return (
            <div key={code}>
              <span>
                <i data-currency={code}>{code === "BTC" ? "₿" : "$"}</i>
                {code}
              </span>
              <strong>{amount === null ? "—" : `≈ ${formatMoney(amount, code, locale)}`}</strong>
            </div>
          )
        })
      )}
    </section>
  )
}

export function CurrencyConverter({
  currency,
  balance,
  currencies,
}: {
  currency: string
  balance: number
  currencies: string[]
}) {
  const t = useTranslations("ledger")
  const locale = useLocale()
  const quote = useRates()
  const [from, setFrom] = useState(currency)
  const [to, setTo] = useState(currency === "USD" ? "ARS" : "USD")
  const [amount, setAmount] = useState(balance ? decimalAmount(balance, currency) : "1")
  const units = minorUnits(amount, from, locale)
  const converted = units !== null ? convertMinor(units, from, to, quote.rates) : null
  const options = [...new Set([...primaryCurrencies, "sats", ...ledgerCurrencies, ...currencies])]
  function swap() {
    setFrom(to)
    setTo(from)
    if (converted !== null) setAmount(decimalAmount(converted, to))
  }
  return (
    <div className={styles.form}>
      <div className={styles.formTitle}>
        <i>
          <ArrowLeftRight />
        </i>
        <h2>{t("convert")}</h2>
      </div>
      <div className={styles.pair}>
        <label>
          {t("from")}
          <LedgerSelect
            label={t("from")}
            options={options}
            value={from}
            change={(next) => {
              if (next === to) setTo(from)
              setFrom(next)
              setAmount(currencyOf(from) === currencyOf(next) && units !== null ? decimalAmount(units, next) : "1")
            }}
          />
        </label>
        <Button aria-label={t("swap")} onClick={swap}>
          <ArrowLeftRight />
        </Button>
        <label>
          {t("to")}
          <LedgerSelect
            label={t("to")}
            options={options}
            value={to}
            change={(next) => {
              if (next === from) swap()
              else setTo(next)
            }}
          />
        </label>
      </div>
      <label>
        {t("amount")} · {from}
        <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      {amount && units === null && <p role="alert">{t("invalidAmount")}</p>}
      <output className={styles.result}>
        {converted === null
          ? "—"
          : `${currencyOf(from) === currencyOf(to) ? "=" : "≈"} ${formatMoney(converted, to, locale)}`}
      </output>
      <RateNote {...quote} from={from} to={to} />
    </div>
  )
}

export function BitcoinUnit({ unit, change }: { unit: string; change: (next: string) => void }) {
  const t = useTranslations("ledger")
  return (
    <div className={styles.units} role="group" aria-label={t("bitcoinUnit")}>
      {["BTC", "sats"].map((code) => (
        <Button key={code} type="button" aria-pressed={unit === code} onClick={() => change(code)}>
          {code}
        </Button>
      ))}
    </div>
  )
}

export function ReceivedAmount({
  amount,
  from,
  to,
  change,
}: {
  amount: string
  from: string
  to: string
  change: (next: string) => void
}) {
  const t = useTranslations("ledger")
  const quote = useRates()
  const [override, setOverride] = useState<string>()
  const locale = useLocale()
  const units = minorUnits(amount, from, locale)
  useEffect(() => setOverride(undefined), [units])
  const estimate = quote.rates && units !== null ? convertMinor(units, from, to, quote.rates) : null
  const received = override === undefined ? estimate : minorUnits(override, to, locale)
  const equivalents =
    received === null
      ? []
      : [...primaryCurrencies, "sats"]
          .filter((code) => code !== to)
          .flatMap((code) => {
            const value = convertMinor(received, to, code, quote.rates)
            return value === null
              ? []
              : [`${currencyOf(to) === currencyOf(code) ? "=" : "≈"} ${formatMoney(value, code, locale)}`]
          })
  return (
    <>
      <label>
        {t("received")} · {to}
        <Input
          required
          name="destinationAmount"
          inputMode="decimal"
          value={override ?? (estimate === null ? "" : decimalAmount(estimate, to))}
          onChange={(e) => setOverride(e.target.value)}
        />
      </label>
      {currencyOf(to) === "BTC" && (
        <BitcoinUnit
          unit={to}
          change={(next) => {
            if (override) {
              const n = minorUnits(override, to, locale)
              if (n === null) return
              setOverride(decimalAmount(n, next))
            }
            change(next)
          }}
        />
      )}
      {override && received === null && <p role="alert">{t(to === "sats" ? "wholeSats" : "invalidAmount")}</p>}
      {!!equivalents.length && <small>{equivalents.join(" · ")}</small>}
      <small>{t("adjustRate")}</small>
      <RateNote {...quote} from={from} to={to} />
      {override !== undefined && estimate !== null && (
        <Button type="button" onClick={() => setOverride(undefined)}>
          {t("useEstimate")}
        </Button>
      )}
    </>
  )
}
