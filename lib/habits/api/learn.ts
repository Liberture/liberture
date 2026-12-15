import { z } from "zod"
import { NextResponse } from "next/server"
import en from "@/messages/learn-en.json"
import es from "@/messages/learn-es.json"
import { privateRecord } from "../private-record"
import { authorizeIntegration } from "../integration-auth"

const text = z.string().trim().min(1).max(500)
const card = z.object({
  topic: text,
  question: text,
  answer: text,
  example: text,
  source: z.url({ protocol: /^https$/ }).optional(),
})
const key = z.object({ language: z.enum(["en", "es"]), date: z.iso.date() })
const publish = key.extend({ cards: z.array(card).length(12) })
const update = key.extend({
  deck: z.enum(["1", "2"]).optional(),
  sample: z.boolean().optional(),
  index: z.int().min(0).max(11),
  field: z.enum(["read", "saved", "review", "last"]),
  value: z.boolean(),
})
type Card = z.infer<typeof card>
export type Batch = {
  date: string
  sample?: boolean
  cards: Card[]
  last: number
  read: number[]
  saved: number[]
  review: number[]
}
type Library = Record<string, Batch>
export type Progress = Pick<Batch, "last" | "saved" | "review" | "read">
export type Decks = Record<"1" | "2", Progress> & { current: "1" | "2" }
function emptyDecks(): Decks {
  const empty = () => ({ last: 0, read: [], saved: [], review: [] })
  return { current: "2", "1": empty(), "2": empty() }
}

function mark(b: Progress, { field, index, value }: z.infer<typeof update>) {
  if (field === "last") b.last = index
  else if (value && !b[field].includes(index)) b[field].push(index)
  else if (!value && field !== "read") b[field] = b[field].filter((i) => i !== index)
}
function batch(date: string, cards: Card[]): Batch {
  return { date, cards, last: 0, read: [], saved: [], review: [] }
}

export async function publishCards(request: Request) {
  const user = await authorizeIntegration(request, "publish_cards")
  if (user instanceof NextResponse) return user
  const input = publish.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: "invalid_batch" }, { status: 400 })
  const { date, language, cards } = input.data
  const conflict = await privateRecord<Library, boolean>(user.userId, "learn:" + language, {}, (library) => {
    const existing = (library[date] ??= batch(date, cards))
    return JSON.stringify(card.array().parse(existing.cards)) !== JSON.stringify(cards)
  })
  return conflict
    ? NextResponse.json({ error: "already_published" }, { status: 409 })
    : NextResponse.json({ date, language, count: 12 })
}

export async function learn(owner: number, request: Request) {
  const write = request.method === "POST"
  if (write && !request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 })
  const input = write
    ? update.safeParse(await request.json().catch(() => null))
    : key.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 })
  const { date, language } = input.data
  const change = write ? update.parse(input.data) : null
  const deck = change?.deck
  if (deck && change) {
    const progress = await privateRecord(owner, "learn:illustrated", emptyDecks(), (decks) => {
      decks.current = deck
      mark(decks[deck], change)
      return decks[deck]
    })
    return NextResponse.json(progress)
  }
  const result = await privateRecord<Library, Batch | undefined>(owner, "learn:" + language, {}, (library) => {
    if (!change) {
      const latest = Object.keys(library)
        .filter((d) => d !== "sample" && d <= date)
        .sort()
        .pop()
      if (latest) return library[latest]
      return (library.sample ??= {
        ...batch(
          date,
          { en, es }[language].map(([topic, question, answer, example]) => ({ topic, question, answer, example })),
        ),
        sample: true,
      })
    }
    const b = library[change.sample ? "sample" : date]
    if (!b || b.date !== date) return
    mark(b, change)
    return b
  })
  if (!write && new URL(request.url).searchParams.has("reader")) {
    const decks = await privateRecord(owner, "learn:illustrated", emptyDecks(), (state) => state, false)
    return NextResponse.json({ daily: result, decks })
  }
  return result ? NextResponse.json(result) : NextResponse.json({ error: "missing_batch" }, { status: 404 })
}
