export const primaryCurrencies = ["USD", "ARS", "BTC"]
const intl = Intl as typeof Intl & { supportedValuesOf?: (key: "currency") => string[] }
export const ledgerCurrencies = [
  ...new Set([...primaryCurrencies, ...(intl.supportedValuesOf?.("currency") ?? [])]),
]
export type ExchangeRates = { date: string; perUSD: Record<string, number> }

export function digits(currency: string) {
  if (currency === "BTC") return 8
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2
}

export function minorUnits(text: string, currency: string) {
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

/** Cross via USD, rounding only the final minor unit (half away from zero). */
export function convertMinor(amount: number, from: string, to: string, rates: ExchangeRates) {
  if (!Number.isSafeInteger(amount)) return null
  const scaled = (code: string) => {
    const rate = rates.perUSD[code]
    if (!Number.isFinite(rate) || rate <= 0 || rate >= 1e12) return BigInt(0)
    return BigInt(rate.toFixed(15).replace(".", "")) * BigInt(10 ** digits(code))
  }
  const source = scaled(from),
    destination = scaled(to)
  if (!source || !destination) return null
  const result = Number((BigInt(Math.abs(amount)) * destination + source / BigInt(2)) / source)
  return Number.isSafeInteger(result) ? (amount < 0 ? -result : result) : null
}
