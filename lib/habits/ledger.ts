import { z } from "zod"
import { addDays, addMonths } from "date-fns"
import { ledgerCurrencies } from "./ledger-money"

const id = z.string().regex(/^[\w-]{1,80}$/)
const name = z.string().trim().min(1).max(100)
const date = z.iso.date()
const account = { name, currency: z.string().regex(/^[A-Z]{3}$/), opening: z.int().optional() }
const payment = { name, account: id, amount: z.int().positive(), date }
const category = z.string().trim().min(1).max(40).optional()
const recurring = { ...payment, frequency: z.enum(["weekly", "monthly", "yearly"]), category }
const request = { requestId: id }
export const command = z.discriminatedUnion("action", [
  z.strictObject({ ...request, action: z.literal("account"), ...account }),
  z.strictObject({ ...request, action: z.literal("income"), ...payment }),
  z.strictObject({ ...request, action: z.literal("expense"), ...payment, category }),
  z.strictObject({
    ...request,
    action: z.literal("correct"),
    ...payment,
    movement: z.int().nonnegative(),
    version: z.int().nonnegative(),
    category,
    destinationAmount: z.int().positive().optional(),
  }),
  z.strictObject({
    ...request,
    action: z.literal("transfer"),
    ...payment,
    destination: id,
    destinationAmount: z.int().positive().optional(),
  }),
  z.strictObject({ ...request, action: z.literal("schedule"), ...recurring }),
  z.strictObject({ ...request, action: z.literal("edit"), schedule: id, ...recurring }),
  z.strictObject({ ...request, action: z.enum(["pause", "resume", "cancel"]), schedule: id }),
  z.strictObject({ ...request, action: z.literal("confirm"), schedule: id, date, version: z.int() }),
])
type Account = z.infer<z.ZodObject<typeof account>> & { id: string; balance: number }
type Schedule = z.infer<z.ZodObject<typeof recurring>> & {
  id: string
  paused: boolean
  version: number
  anchor: number
}
type Posting = z.infer<z.ZodObject<typeof payment>> & {
  category?: string
  action: "income" | "expense" | "transfer"
  destination?: string
  destinationAmount?: number
  schedule?: string
}
type Movement = Posting & { history?: (Posting & { changedAt: string })[] }
export type Ledger = { accounts: Account[]; schedules: Schedule[]; movements: Movement[] }
export type Book = Ledger & { receipts: Record<string, string> }
export const emptyBook = (): Book => ({ accounts: [], schedules: [], movements: [], receipts: {} })
export class InvalidEntry extends Error {}

function adjust(account: Account | undefined, delta: number) {
  if (!account || !Number.isSafeInteger(account.balance + delta)) throw new InvalidEntry()
  account.balance += delta
}

export function applyEntry(book: Book, c: z.infer<typeof command>) {
  const key = "r:" + c.requestId
  const signature = JSON.stringify(c)
  if (book.receipts[key]) {
    if (book.receipts[key] !== signature) throw new InvalidEntry()
    return
  }
  const find = (id: string) => book.accounts.find((a) => a.id === id)
  const s = "schedule" in c ? book.schedules.find((s) => s.id === c.schedule) : undefined
  if ("schedule" in c && !s) throw new InvalidEntry()
  if ("account" in c && !find(c.account)) throw new InvalidEntry()
  if (c.action === "account") {
    if (!ledgerCurrencies.includes(c.currency)) throw new InvalidEntry()
    book.accounts.push({
      id: c.requestId,
      name: c.name,
      currency: c.currency,
      balance: c.opening ?? 0,
      opening: c.opening,
    })
  } else if (c.action === "correct") {
    // Movements are append-only. Their position remains stable for pre-ID ledgers too.
    const previous = book.movements[c.movement]
    if (!previous || previous.account !== c.account || (previous.history?.length ?? 0) !== c.version)
      throw new InvalidEntry()
    if (previous.action !== "expense" && c.category !== undefined) throw new InvalidEntry()
    const source = find(previous.account)!
    const target = previous.destination ? find(previous.destination) : undefined
    if ((!!target && source.currency !== target.currency) !== (c.destinationAmount !== undefined))
      throw new InvalidEntry()
    const debit = (c.amount - previous.amount) * (previous.action === "income" ? 1 : -1)
    const credit = (c.destinationAmount ?? c.amount) - (previous.destinationAmount ?? previous.amount)
    if (target && !Number.isSafeInteger(target.balance + credit)) throw new InvalidEntry()
    adjust(source, debit)
    if (target) adjust(target, credit)
    const { history = [], ...snapshot } = previous
    book.movements[c.movement] = {
      ...snapshot,
      name: c.name,
      amount: c.amount,
      date: c.date,
      category: c.category,
      destinationAmount: c.destinationAmount,
      history: [...history, { ...snapshot, changedAt: new Date().toISOString() }],
    }
  } else if (c.action === "schedule" || c.action === "edit") {
    const { account, name, amount, date, frequency, category } = c
    const fields = { account, name, amount, date, frequency, category, anchor: Number(date.slice(-2)) }
    if (s) Object.assign(s, fields, { version: s.version + 1 })
    else book.schedules.push({ ...fields, id: c.requestId, paused: false, version: 1 })
  } else if ("amount" in c) {
    const { account, name, amount, date, action } = c
    const source = find(account)!
    const destination = c.action === "transfer" ? c.destination : undefined
    const destinationAmount = c.action === "transfer" ? c.destinationAmount : undefined
    const target = destination ? find(destination) : undefined
    if (destination) {
      if (!target || target === source) throw new InvalidEntry()
      if (target.currency !== source.currency && destinationAmount === undefined) throw new InvalidEntry()
      if (target.currency === source.currency && destinationAmount !== undefined && destinationAmount !== amount)
        throw new InvalidEntry()
      if (!Number.isSafeInteger(target.balance + (destinationAmount ?? amount))) throw new InvalidEntry()
    }
    adjust(source, action === "income" ? amount : -amount)
    if (target) adjust(target, destinationAmount ?? amount)
    book.movements.push({
      account,
      name,
      amount,
      date,
      action,
      destination,
      destinationAmount,
      category: c.action === "expense" ? c.category : undefined,
    })
  } else if (s) {
    if (c.action === "cancel") book.schedules.splice(book.schedules.indexOf(s), 1)
    else if (c.action === "confirm") {
      if (s.paused || s.version !== c.version || c.date !== s.date) throw new InvalidEntry()
      const { account, name, amount, date } = s
      adjust(find(account), -amount)
      book.movements.push({ account, name, amount, date, action: "expense", schedule: s.id, category: s.category })
      const day = new Date(date + "T12:00:00")
      const next = s.frequency === "weekly" ? addDays(day, 7) : addMonths(day, s.frequency === "monthly" ? 1 : 12)
      if (s.frequency !== "weekly")
        next.setDate(Math.min(s.anchor, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()))
      s.date = [
        next.getFullYear(),
        String(next.getMonth() + 1).padStart(2, "0"),
        String(next.getDate()).padStart(2, "0"),
      ].join("-")
    } else s.paused = c.action === "pause"
    s.version++
  }
  book.receipts[key] = signature
}
