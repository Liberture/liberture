import { expect, it } from "vitest"
import { applyEntry, command, emptyBook } from "../ledger"

it("corrects both transfer legs once and rejects stale or incomplete corrections", () => {
  const book = emptyBook()
  for (const currency of ["USD", "BTC"])
    applyEntry(book, { action: "account", requestId: currency, name: currency, currency, opening: 1000 })
  const payment = { name: "Wallet", date: "2026-12-16", account: "USD", amount: 100, destinationAmount: 2222 }
  applyEntry(book, { ...payment, action: "transfer", requestId: "x", destination: "BTC" })
  const correction = command.parse({
    ...payment,
    amount: 150,
    destinationAmount: 3300,
    action: "correct",
    movement: 0,
    version: 0,
    requestId: "y",
  })
  applyEntry(book, correction)
  applyEntry(book, correction)
  expect(() => applyEntry(book, { ...correction, requestId: "z" })).toThrow()
  expect(() =>
    applyEntry(book, command.parse({ ...correction, requestId: "bad", version: 1, destinationAmount: undefined })),
  ).toThrow()
  expect(book.accounts.map((a) => a.balance)).toEqual([850, 4300])
  expect(book.movements).toMatchObject([{ amount: 150, destinationAmount: 3300, history: [payment] }])
})

it("keeps posted bill corrections independent of the next payment", () => {
  const book = emptyBook()
  applyEntry(book, { action: "account", requestId: "a", currency: "USD", name: "Cash" })
  const payment = { name: "Rent", date: "2026-12-16", account: "a", amount: 500, category: "housing" }
  applyEntry(book, { ...payment, action: "schedule", frequency: "monthly", requestId: "bill" })
  applyEntry(book, { action: "confirm", requestId: "paid", date: payment.date, schedule: "bill", version: 1 })
  applyEntry(book, {
    ...payment,
    action: "correct",
    requestId: "fix",
    version: 0,
    movement: 0,
    amount: 450,
    category: "Office",
  })
  expect(book.movements[0]).toMatchObject({ schedule: "bill", category: "Office", history: [payment] })
  expect(book.schedules[0]).toMatchObject({ date: "2027-01-16", category: "housing", amount: 500 })
  expect(book.accounts[0].balance).toBe(-450)
})

it("keeps transfers balanced, rejects conflicting retries and anchors monthly confirmations", () => {
  const book = emptyBook()
  const run = (action: string, requestId: string, fields: object) =>
    applyEntry(book, command.parse({ action, requestId, ...fields }))
  for (const name of ["a", "b"]) run("account", name, { name, currency: "USD", opening: 10000 })
  const payment = { name: "rent", account: "a", amount: 500, date: "2027-01-31" }
  run("transfer", "x", { ...payment, destination: "b" })
  run("transfer", "x", { ...payment, destination: "b" })
  expect(() => run("expense", "x", payment)).toThrow()
  run("schedule", "s", { ...payment, frequency: "monthly" })
  expect(book.accounts.map((a) => a.balance)).toEqual([9500, 10500])
  run("pause", "p", { schedule: "s" })
  expect(() => run("confirm", "bad", { schedule: "s", date: payment.date, version: 2 })).toThrow()
  run("resume", "r", { schedule: "s" })
  for (const date of [payment.date, "2027-02-28"]) {
    const fields = { date, schedule: "s", version: book.schedules[0].version }
    run("confirm", date, fields)
    run("confirm", date, fields)
    expect(() => run("confirm", "stale", fields)).toThrow()
  }
  expect(book.schedules[0].date).toBe("2027-03-31")
  expect(book.accounts[0].balance).toBe(8500)
  run("cancel", "end", { schedule: "s" })
  expect(book.schedules).toHaveLength(0)
})
