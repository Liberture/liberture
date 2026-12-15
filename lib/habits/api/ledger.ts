import { NextResponse } from "next/server"
import { authorizeIntegration } from "../integration-auth"
import { applyEntry, command, emptyBook, InvalidEntry } from "../ledger"
import { privateRecord } from "../private-record"

export async function ledger(owner: number, request: Request) {
  const write = request.method === "POST"
  if (write && !request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 })
  const input = write ? command.safeParse(await request.json().catch(() => null)) : null
  if (input && !input.success) return NextResponse.json({ error: "invalid_entry" }, { status: 400 })
  try {
    const data = await privateRecord(
      owner,
      "ledger",
      emptyBook(),
      (book) => {
        if (input) applyEntry(book, input.data)
        const { accounts, movements, schedules } = book
        return { accounts, movements, schedules: schedules.slice().sort((a, b) => a.date.localeCompare(b.date)) }
      },
      write,
    )
    return NextResponse.json(data)
  } catch (error) {
    if (!(error instanceof InvalidEntry)) throw error
    return NextResponse.json({ error: "ledger_conflict" }, { status: 409 })
  }
}

export async function ledgerTool(request: Request) {
  const user = await authorizeIntegration(request, "ledger")
  return user instanceof NextResponse ? user : ledger(user.userId, request)
}
