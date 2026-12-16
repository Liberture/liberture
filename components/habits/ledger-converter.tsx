import { useEffect, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { ArrowLeftRight } from "lucide-react"
import {
  convertMinor,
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

function useRates() {
  const { authHeaders } = useHabitsSession()
  const [rates, setRates] = useState<ExchangeRates | null>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/ledger/rates", { headers: authHeaders, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error()
        const result: ExchangeRates = await response.json()
        if (!controller.signal.aborted) setRates(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setRates(null)
      })
    return () => controller.abort()
  }, [authHeaders, attempt])
  return {
    rates,
    retry: () => {
      setRates(undefined)
      setAttempt((n) => n + 1)
    },
  }
}

function RateNote({ rates, retry, from, to }: ReturnType<typeof useRates> & { from: string; to: string }) {
  const t = useTranslations("ledger")
  const locale = useLocale()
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
  if (!rates.perUSD[from] || !rates.perUSD[to]) return <small>{t("offline")}</small>
  const rate = new Intl.NumberFormat(locale, { maximumSignificantDigits: 8 }).format(
    rates.perUSD[to] / rates.perUSD[from],
  )
  return (
    <small>
      1 {from} ≈ {rate} {to}
      <br />
      {t("reference", { date: rates.date })} ·{" "}
      <a href="https://github.com/fawazahmed0/exchange-api" target="_blank" rel="noreferrer">
        {t("provider")}
      </a>
    </small>
  )
}

export function BalanceEquivalents({ currency, balance }: { currency: string; balance: number }) {
  const t = useTranslations("ledger")
  const locale = useLocale()
  const { rates, retry } = useRates()
  const targets = primaryCurrencies.filter((code) => code !== currency)
  return (
    <section className={styles.equivalents} aria-label={t("equivalents")}>
      <div>
        <b>{t("equivalents")}</b>
        {rates && <small>{rates.date}</small>}
      </div>
      {rates === undefined ? (
        <small role="status">{t("loadingRate")}</small>
      ) : !rates || !rates.perUSD[currency] ? (
        <div>
          <small>{t("ratesUnavailable")}</small>
          <Button onClick={retry}>{t("refresh")}</Button>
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
  const units = minorUnits(amount, from)
  const converted = quote.rates && units !== null ? convertMinor(units, from, to, quote.rates) : null
  const options = [...new Set([...ledgerCurrencies, ...currencies])].map((c) => <option key={c}>{c}</option>)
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
          <select
            value={from}
            onChange={(e) => {
              if (e.target.value === to) setTo(from)
              setFrom(e.target.value)
              setAmount("1")
            }}
          >
            {options}
          </select>
        </label>
        <Button aria-label={t("swap")} onClick={swap}>
          <ArrowLeftRight />
        </Button>
        <label>
          {t("to")}
          <select
            value={to}
            onChange={(e) => {
              if (e.target.value === from) swap()
              else setTo(e.target.value)
            }}
          >
            {options}
          </select>
        </label>
      </div>
      <label>
        {t("amount")} · {from}
        <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      {amount && units === null && <p role="alert">{t("invalidAmount")}</p>}
      <output className={styles.result}>
        {converted === null ? "—" : `≈ ${formatMoney(converted, to, locale)}`}
      </output>
      <RateNote {...quote} from={from} to={to} />
    </div>
  )
}

export function ReceivedAmount({ amount, from, to }: { amount: string; from: string; to: string }) {
  const t = useTranslations("ledger")
  const quote = useRates()
  const [override, setOverride] = useState<string>()
  useEffect(() => setOverride(undefined), [amount])
  const units = minorUnits(amount, from)
  const estimate = quote.rates && units !== null ? convertMinor(units, from, to, quote.rates) : null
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
