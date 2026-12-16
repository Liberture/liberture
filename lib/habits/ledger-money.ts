export const primaryCurrencies = ["USD", "ARS", "BTC"]
const intl = Intl as typeof Intl & { supportedValuesOf?: (key: "currency") => string[] }
export const ledgerCurrencies = [
  ...new Set([...primaryCurrencies, ...(intl.supportedValuesOf?.("currency") ?? [])]),
]
export type ExchangeRates = { date: string; coinbaseAt?: string; perUSD: Record<string, number> }
export const currencyOf = (unit: string) => (unit === "sats" ? "BTC" : unit)

export function digits(currency: string) {
  if (currency === "sats") return 0
  if (currency === "BTC") return 8
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2
}

export function minorUnits(text: string, currency: string, locale = "en") {
  text = text.trim()
  if (currency === "BTC")
    text = text
      .replace(/^(?:₿|BTC)\s*|\s*BTC$/i, "")
      .replace(/^(-?)([.,])/, (_, sign, separator) => `${sign}0${separator}`)
  if (currency === "sats") {
    text = text.replace(/\s*sat(?:oshi)?s?$/i, "")
    // Only accept the current locale's grouping mark, never its decimal separator.
    const group = new Intl.NumberFormat(locale).formatToParts(10000).find((part) => part.type === "group")?.value
    const grouped = /^-?[1-9]\d{0,2}([ ,.])\d{3}(?:\1\d{3})*$/.exec(text)
    if (grouped && (grouped[1] === group || grouped[1] === " ")) text = text.split(grouped[1]).join("")
  }
  const places = digits(currency)
  if (!/^-?\d+(?:[.,]\d+)?$/.test(text)) return null
  const [whole, fraction = ""] = text.split(/[.,]/)
  const amount = Number(whole + fraction.padEnd(places, "0"))
  return fraction.length <= places && Number.isSafeInteger(amount) ? amount : null
}

export function decimalAmount(amount: number, currency: string) {
  const places = digits(currency)
  if (!places) return String(amount)
  const value = String(Math.abs(amount)).padStart(places + 1, "0")
  return (amount < 0 ? "-" : "") + value.slice(0, -places) + "." + value.slice(-places)
}

export function formatMoney(amount: number, currency: string, locale: string) {
  if (currency === "sats") return `${amount.toLocaleString(locale)} ${Math.abs(amount) === 1 ? "sat" : "sats"}`
  const places = digits(currency)
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  })
  // Modern Intl accepts decimal strings without losing digits at the safe-integer boundary.
  return (formatter.format as unknown as (value: string) => string)(decimalAmount(amount, currency))
}

function scaledRate(code: string, rates: ExchangeRates) {
  const rate = rates.perUSD[code]
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 1e12) return BigInt(0)
  return BigInt(rate.toFixed(15).replace(".", "")) * BigInt(10 ** digits(code))
}

/** Sum exact fractions by currency before rounding the combined balance. */
export function combinedBalance(
  accounts: { balance: number; currency: string }[],
  to: string,
  rates?: ExchangeRates | null,
) {
  const groups = new Map<string, bigint>()
  for (const { balance, currency } of accounts) {
    if (!Number.isSafeInteger(balance)) return null
    groups.set(currency, (groups.get(currency) ?? BigInt(0)) + BigInt(balance))
  }
  let numerator = BigInt(0),
    denominator = BigInt(1)
  to = currencyOf(to)
  for (const [code, amount] of groups) {
    if (!amount) continue
    if (code === to) {
      numerator += amount * denominator
      continue
    }
    if (!rates) return null
    const source = scaledRate(code, rates),
      target = scaledRate(to, rates)
    if (!source || !target) return null
    numerator = numerator * source + amount * target * denominator
    denominator *= source
  }
  return rounded(numerator, denominator)
}
function rounded(numerator: bigint, denominator: bigint) {
  const negative = numerator < BigInt(0)
  const result = Number(((negative ? -numerator : numerator) + denominator / BigInt(2)) / denominator)
  return Number.isSafeInteger(result) ? (negative && result ? -result : result) : null
}
/** Cross via USD, rounding only the final minor unit (half away from zero). */
export function convertMinor(amount: number, from: string, to: string, rates?: ExchangeRates | null) {
  if (!Number.isSafeInteger(amount)) return null
  from = currencyOf(from)
  to = currencyOf(to)
  if (from === to) return amount
  if (!rates) return null
  const source = scaledRate(from, rates),
    destination = scaledRate(to, rates)
  if (!source || !destination) return null
  return rounded(BigInt(amount) * destination, source)
}
