import { NextResponse } from "next/server"
import { z } from "zod"
import { ledgerCurrencies, type ExchangeRates } from "../ledger-money"
import { authorizeIntegration } from "../integration-auth"

const providers = [
  "https://latest.currency-api.pages.dev/v1/currencies/usd.json",
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
]
const rate = z.number().positive().max(1e10)
const schema = z.object({
  date: z.iso.date(),
  usd: z.object({ usd: z.literal(1), ars: rate, btc: rate }).catchall(z.unknown()),
})
let cache: { expires: number; data: ExchangeRates } | undefined
let pending: Promise<ExchangeRates> | undefined

async function fetchRates(): Promise<ExchangeRates> {
  try {
    const response = await fetch("https://api.coinbase.com/v2/exchange-rates?currency=USD", {
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    })
    if (!response.ok) throw Error()
    const { data } = await response.json()
    const perUSD: Record<string, number> = {}
    for (const code of ledgerCurrencies) {
      const value = rate.safeParse(Number(data.rates[code]))
      if (value.success) perUSD[code] = value.data
    }
    if (data.currency === "USD" && perUSD.USD === 1 && perUSD.BTC && perUSD.ARS) {
      const coinbaseAt = new Date().toISOString()
      return { date: coinbaseAt.slice(0, 10), coinbaseAt, perUSD }
    }
  } catch {
    /* Fall back to dated daily quotes. */
  }
  for (const url of providers) {
    try {
      // Only the public USD table is requested. No account details or amounts leave Liberture.
      const response = await fetch(url, { signal: AbortSignal.timeout(4000), cache: "no-store" })
      if (!response.ok) continue
      const { date, usd } = schema.parse(await response.json())
      const age = Date.now() - Date.parse(date)
      if (age < -86400000 || age > 3 * 86400000) continue
      const perUSD: Record<string, number> = {}
      for (const code of ledgerCurrencies) {
        const value = rate.safeParse(usd[code.toLowerCase()])
        if (value.success) perUSD[code] = value.data
      }
      const data = { date, perUSD }
      return data
    } catch {
      continue
    }
  }
  throw Error("rates_unavailable")
}

export async function ledgerRates() {
  try {
    if (cache && cache.expires > Date.now()) return NextResponse.json(cache.data)
    pending ??= fetchRates()
      .then((data) => {
        cache = { data, expires: Date.now() + 60000 }
        return data
      })
      .finally(() => {
        pending = undefined
      })
    return NextResponse.json(await pending)
  } catch {
    return NextResponse.json({ error: "rates_unavailable" }, { status: 503 })
  }
}

export async function ledgerRatesTool(request: Request) {
  const user = await authorizeIntegration(request, "ledger")
  return user instanceof NextResponse ? user : ledgerRates()
}
