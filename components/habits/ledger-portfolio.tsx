import { useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Scale, Wallet } from "lucide-react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import type { Ledger } from "@/lib/habits/ledger"
import {
  combinedBalance,
  convertMinor,
  decimalAmount,
  formatMoney,
  primaryCurrencies,
} from "@/lib/habits/ledger-money"
import { portfolioData } from "@/lib/habits/ledger-portfolio"
import { nextPillarHex } from "@/lib/habits/pillars"
import { RateStamp, useRates } from "./ledger-converter"
import { useCategoryLabel } from "./ledger-category"
import { Button } from "./ui/button"
import s from "./ledger-portfolio.module.css"

const units = [...primaryCurrencies, "sats"]
const metrics = [
  ["income", ArrowDownLeft],
  ["expense", ArrowUpRight],
  ["net", Scale],
] as const

export default function Portfolio({ book, choose }: { book: Ledger; choose: (id: string) => void }) {
  const t = useTranslations("ledger"),
    locale = useLocale()
  const { rates, retry } = useRates()
  const categoryLabel = useCategoryLabel()
  const [unit, setUnit] = useState("USD")
  const [days, setDays] = useState(30)
  const data = portfolioData(book, unit, days, new Date(), rates)
  const money = (value: number | null, code = unit) => (value === null ? "—" : formatMoney(value, code, locale))
  const shortDate = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" })
  const date = (value: string) => shortDate.format(new Date(value + "T12:00:00"))
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumSignificantDigits: 4 })
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 })
  const rows = book.accounts.map((a, i) => ({ ...a, share: data.shares[i], color: nextPillarHex(i) }))
  const slices = rows.filter((row) => row.share)
  const available = data.history.every((day) => day.value !== null)
  const status = rates === undefined ? t("loadingRate") : t("ratesUnavailable")
  return (
    <section className={s.overview}>
      <div className={s.main}>
        <div className={s.hero}>
          <div className={s.line}>
            <h3>{t("combined")}</h3>
            <div className={s.switcher} role="group" aria-label={t("currency")}>
              {units.map((code) => (
                <Button key={code} aria-pressed={code === unit} onClick={() => setUnit(code)}>
                  {code}
                </Button>
              ))}
            </div>
          </div>
          <strong className={s.total}>{money(data.total)}</strong>
          <div className={s.conversions}>
            {units
              .filter((code) => code !== unit)
              .map((code) => (
                <span key={code}>{money(combinedBalance(book.accounts, code, rates), code)}</span>
              ))}
          </div>
          <div className={s.line}>
            <h3>{t("trend")}</h3>
            <div className={s.switcher} role="group" aria-label={t("trend")}>
              {[7, 30, 90].map((n) => (
                <Button key={n} aria-pressed={n === days} onClick={() => setDays(n)}>
                  {t("range", { days: n })}
                </Button>
              ))}
            </div>
          </div>
          <div className={s.plot} role="group" aria-label={t("trend")}>
            {available ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.history} margin={{ left: 0, right: 6, top: 12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ledgerTrend" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor="#74e4be" stopOpacity={0.35} />
                      <stop offset="1" stopColor="#74e4be" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#ffffff18" strokeDasharray="4 5" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={date}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "#a4afc2", fontSize: 11 }}
                    minTickGap={20}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    width={66}
                    domain={["auto", "auto"]}
                    allowDecimals={false}
                    tickCount={4}
                    tickFormatter={(v) => compact.format(Number(decimalAmount(v, unit)))}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "#a4afc2", fontSize: 11 }}
                  />
                  <Tooltip
                    labelFormatter={(label) => date(String(label))}
                    formatter={(v) => [money(Number(v)), t("balance")]}
                    contentStyle={{
                      background: "#101b28",
                      border: "1px solid #324254",
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Area
                    dataKey="value"
                    type="linear"
                    isAnimationActive={false}
                    stroke="#74e4be"
                    strokeWidth={2.5}
                    fill="url(#ledgerTrend)"
                    activeDot={{ r: 4 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <small>{status}</small>
            )}
          </div>
          <small>
            {t("valuation")}
            {data.future && ` ${t("futureBalance")}`}
          </small>
        </div>
        <div className={s.flow}>
          {metrics.map(([key, Icon]) => (
            <div key={key} data-metric={key}>
              <span>
                <Icon size={16} />
                {t(key)}
              </span>
              <b>{money(data[key])}</b>
            </div>
          ))}
        </div>
        <small className={s.note}>{t("flowPeriod", { days })}</small>
        {data.spending.length > 0 && (
          <div className={s.spending}>
            <h3>{t("spending")}</h3>
            {data.spending.map(({ category, value }, i) => (
              <div key={category}>
                <div className={s.line}>
                  <span>{categoryLabel(category)}</span>
                  <b>{money(value)}</b>
                </div>
                {!!data.expense && value !== null && (
                  <div className={s.bar}>
                    <div style={{ width: `${(100 * value) / data.expense}%`, background: nextPillarHex(i) }} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className={s.breakdown}>
        <div className={s.line}>
          <h3>{t("allocation")}</h3>
          <small>{t("positiveOnly")}</small>
        </div>
        <div className={s.ring}>
          {slices.length > 0 ? (
            <PieChart width={184} height={184}>
              <Pie
                data={slices}
                dataKey="share"
                innerRadius={68}
                outerRadius={87}
                startAngle={90}
                endAngle={-270}
                stroke="#111a28"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {slices.map((row) => (
                  <Cell key={row.id} fill={row.color} />
                ))}
              </Pie>
            </PieChart>
          ) : (
            <div className={s.emptyRing} />
          )}
          <div className={s.center}>
            <Wallet size={18} />
            <b>{rows.length}</b>
            <small>{t("accounts")}</small>
          </div>
        </div>
        {!slices.length && <small>{rows.some((a) => a.balance > 0) ? status : t("noPositive")}</small>}
        {rows.map((row) => (
          <Button className={s.account} key={row.id} onClick={() => choose(row.id)}>
            <span className={s.swatch} style={{ background: row.color }} />
            <span className={s.name}>
              {row.name}
              <small>
                {row.currency}
                {row.share !== null &&
                  row.balance >= 0 &&
                  ` · ${row.share > 0 && row.share < 0.001 ? "<" + percent.format(0.001) : percent.format(row.share)}`}
              </small>
            </span>
            <span className={s.value}>
              {money(row.balance, row.currency)}
              {row.currency !== unit && (
                <small>{money(convertMinor(row.balance, row.currency, unit, rates))}</small>
              )}
            </span>
            <ChevronRight size={15} />
          </Button>
        ))}
      </div>
      <footer>
        {rates && <RateStamp rates={rates} />}
        {(!rates || data.total === null || !available) && (
          <span>
            {status} {rates !== undefined && <Button onClick={retry}>{t("refresh")}</Button>}
          </span>
        )}
      </footer>
    </section>
  )
}
