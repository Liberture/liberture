import { expect, it } from "vitest"
import { applyEntry, command, emptyBook } from "../ledger"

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
