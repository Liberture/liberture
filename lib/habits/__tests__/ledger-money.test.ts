import { expect, it } from "vitest"
import { applyEntry, command, emptyBook, InvalidEntry } from "../ledger"
import { convertMinor, decimalAmount, minorUnits, formatMoney } from "../ledger-money"

const rates = { date: "2026-12-16", perUSD: { USD: 1, ARS: 1500, BTC: 0.00002 } }

it("uses cents and satoshis and rounds only at the final conversion", () => {
  expect(minorUnits("0,00000001", "BTC")).toBe(1)
  expect(decimalAmount(1, "BTC")).toBe("0.00000001")
  expect(formatMoney(1, "BTC", "es")).toContain("0,00000001")
  expect(minorUnits("0.000000001", "BTC")).toBeNull()
  expect(minorUnits("0.005", "ARS")).toBeNull()
  expect(convertMinor(100, "USD", "ARS", rates)).toBe(150000)
  expect(convertMinor(150000, "ARS", "BTC", rates)).toBe(2000)
  expect(convertMinor(1, "BTC", "ARS", rates)).toBe(75)
  expect(convertMinor(10, "BTC", "USD", rates)).toBe(1)
  expect(convertMinor(100, "USD", "EUR", rates)).toBeNull()
  expect(convertMinor(Number.MAX_SAFE_INTEGER, "BTC", "ARS", rates)).toBeNull()
})

it("locks the received amount, protects retries, and requires both sides for FX", () => {
  const book = emptyBook()
  for (const currency of ["USD", "BTC"])
    applyEntry(
      book,
      command.parse({ action: "account", requestId: currency, name: currency, currency, opening: 10000 }),
    )
  const transfer = {
    requestId: "t",
    action: "transfer",
    account: "USD",
    destination: "BTC",
    date: rates.date,
    name: "Wallet",
    amount: 100,
  }
  const post = (destinationAmount?: number) => applyEntry(book, command.parse({ ...transfer, destinationAmount }))
  expect(() => post()).toThrow(InvalidEntry)
  post(1987)
  post(1987)
  expect(() => post(2000)).toThrow(InvalidEntry)
  expect(book.accounts.map((a) => a.balance)).toEqual([9900, 11987])
  expect(book.movements).toMatchObject([{ amount: 100, destinationAmount: 1987 }])
})
