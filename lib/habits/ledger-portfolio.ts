import { format, subDays } from "date-fns"
import type { Ledger } from "./ledger"
import { combinedBalance, digits, type ExchangeRates } from "./ledger-money"

export function portfolioData(
  book: Ledger,
  unit: string,
  days: number,
  today: Date,
  rates?: ExchangeRates | null,
) {
  const dates = Array.from({ length: days }, (_, i) => format(subDays(today, i), "yyyy-MM-dd"))
  const balances = new Map(book.accounts.map((a) => [a.id, { balance: a.balance, currency: a.currency }]))
  const total = combinedBalance(book.accounts, unit, rates)
  const flows: {
    income: { currency: string; balance: number }[]
    expense: { currency: string; balance: number }[]
  } = { income: [], expense: [] }
  const byDate = new Map<string, Ledger["movements"]>()
  const categories = new Map<string, typeof flows.expense>()
  // The current ledger includes future-dated postings. Undo those before reconstructing daily closes.
  function undo(m: Ledger["movements"][number]) {
    const from = balances.get(m.account)!
    from.balance += m.action === "income" ? -m.amount : m.amount
    if (m.destination) balances.get(m.destination)!.balance -= m.destinationAmount ?? m.amount
  }
  let future = false
  for (const m of book.movements) {
    if (m.date > dates[0]) {
      future = true
      undo(m)
      continue
    }
    if (m.date < dates[days - 1]) continue
    const entries = byDate.get(m.date) ?? []
    entries.push(m)
    byDate.set(m.date, entries)
    if (m.action !== "transfer") {
      const item = { currency: balances.get(m.account)!.currency, balance: m.amount }
      flows[m.action].push(item)
      if (m.action === "expense") {
        const key = m.category ?? ""
        const items = categories.get(key) ?? []
        items.push(item)
        categories.set(key, items)
      }
    }
  }
  const history = dates
    .map((date) => {
      const value = combinedBalance([...balances.values()], unit, rates)
      for (const m of byDate.get(date) ?? []) undo(m)
      return { date, value }
    })
    .reverse()
  const income = combinedBalance(flows.income, unit, rates),
    expense = combinedBalance(flows.expense, unit, rates)
  const net = combinedBalance(
    [...flows.income, ...flows.expense.map((e) => ({ ...e, balance: -e.balance }))],
    unit,
    rates,
  )
  // Use unrounded relative weights for the chart, including sub-cent holdings.
  const currencies = new Set(book.accounts.filter((a) => a.balance > 0).map((a) => a.currency))
  const weights = book.accounts.map((a) =>
    a.balance <= 0
      ? 0
      : a.balance / 10 ** digits(a.currency) / (currencies.size === 1 ? 1 : (rates?.perUSD[a.currency] ?? 0)),
  )
  const sum = weights.reduce((a, b) => a + b, 0)
  const shares = weights.map((weight) => (sum && Number.isFinite(sum) ? weight / sum : null))
  const spending = [...categories]
    .map(([category, items]) => ({ category, value: combinedBalance(items, unit, rates) }))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  return { total, history, income, expense, net, shares, future, spending }
}
