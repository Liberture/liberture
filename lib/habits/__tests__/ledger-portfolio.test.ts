import { expect, it } from "vitest"
import { emptyBook, applyEntry } from "../ledger"
import { portfolioData } from "../ledger-portfolio"

it("reconstructs daily balances using both transfer amounts and excludes transfers from cash flow", () => {
  const book = emptyBook()
  for (const currency of ["USD", "BTC"]) {
    applyEntry(book, {
      action: "account",
      currency,
      requestId: currency,
      name: currency,
      opening: currency === "USD" ? 1000 : 0,
    })
  }
  const payment = { account: "USD", name: "Entry", amount: 100 }
  applyEntry(book, { ...payment, action: "income", requestId: "i", date: "2026-12-14" })
  applyEntry(book, { ...payment, action: "expense", requestId: "future", date: "2026-12-17" })
  applyEntry(book, {
    ...payment,
    action: "transfer",
    requestId: "t",
    date: "2026-12-15",
    destination: "BTC",
    destinationAmount: 1800,
  })
  applyEntry(book, {
    ...payment,
    action: "expense",
    requestId: "e",
    date: "2026-12-16",
    account: "BTC",
    amount: 200,
  })
  const today = new Date(2026, 11, 16)
  const data = portfolioData(book, "USD", 4, today, { date: "2026-12-16", perUSD: { USD: 1, BTC: 0.00002 } })
  expect(data.history.map((day) => day.value)).toEqual([1000, 1100, 1090, 1080])
  expect(data).toMatchObject({ total: 980, income: 100, expense: 10, net: 90, future: true })
  expect(data.shares[1]).toBeCloseTo(80 / 980)
  expect(data.spending).toEqual([{ category: "", value: 10 }])
  const offline = portfolioData(book, "USD", 4, today)
  expect(offline).toMatchObject({ total: null, expense: null, net: null, shares: [null, null] })
})
