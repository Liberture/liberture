import { useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { format } from "date-fns"
import type { Batch } from "@/lib/habits/api/learn"
import { useHabitsSession } from "./session-provider"
import { AppDialog } from "./ui/app-dialog"
import { Button } from "./ui/button"

export function LearnButton() {
  const [open, setOpen] = useState(false)
  const t = useTranslations("learn")
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("title")}
      </Button>
      {open && (
        <AppDialog open title={t("title")} onClose={() => setOpen(false)}>
          <Feed />
        </AppDialog>
      )}
    </>
  )
}

type Filter = "all" | "saved" | "unread" | "review"
function Feed() {
  const t = useTranslations("learn")
  const language = useLocale()
  const { authHeaders } = useHabitsSession()
  const [batch, setBatch] = useState<Batch>()
  const [error, setError] = useState(false)
  const [filter, setFilter] = useState<Filter>("all")
  const list = useRef<HTMLDivElement>(null)
  const queue = useRef(Promise.resolve())
  const today = format(new Date(), "yyyy-MM-dd")
  function load() {
    setError(false)
    queue.current = queue.current
      .then(async () => {
        const response = await fetch(`/api/learn?language=${language}&date=${today}`, { headers: authHeaders })
        if (!response.ok) throw Error()
        setBatch(await response.json())
        setFilter("all")
      })
      .catch(() => setError(true))
  }
  useEffect(load, [language, today])
  function mark(index: number, field: "read" | "saved" | "review" | "last") {
    if (!batch) return
    const value = field === "last" || !batch[field].includes(index)
    const body = JSON.stringify({ date: batch.date, sample: batch.sample, language, index, field, value })
    setBatch((prev) => {
      if (!prev) return prev
      if (field === "last") return { ...prev, last: index }
      return { ...prev, [field]: value ? [...prev[field], index] : prev[field].filter((i) => i !== index) }
    })
    queue.current = queue.current
      .then(async () => {
        const response = await fetch("/api/learn", {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body,
          keepalive: true,
        })
        if (!response.ok) throw Error()
      })
      .catch(() => setError(true))
  }
  useEffect(() => {
    const root = list.current
    if (!root || !batch) return
    const cards = root.querySelectorAll<HTMLElement>("article")
    const target = cards[filter === "all" ? batch.last : 0]
    if (target) root.scrollTop = target.offsetTop
    let last = batch.last
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const i = Number((entry.target as HTMLElement).dataset.index)
          if (entry.intersectionRatio >= 0.55 && last !== i) {
            last = i
            mark(i, "last")
          }
        }
      },
      { root, threshold: 0.55 },
    )
    cards.forEach((card) => observer.observe(card))
    return () => observer.disconnect()
  }, [batch?.date, batch?.sample, filter])
  const retry = (
    <Button size="sm" variant="outline" onClick={load}>
      {t("retry")}
    </Button>
  )
  if (!batch)
    return error ? (
      <p>
        {t("error")} {retry}
      </p>
    ) : (
      <progress />
    )
  const filters = (
    <div className="flex flex-wrap gap-2">
      {(["all", "saved", "unread", "review"] as const).map((f) => (
        <Button
          key={f}
          size="sm"
          variant={filter === f ? "default" : "outline"}
          onClick={() => {
            setFilter(f)
            list.current?.scrollTo(0, 0)
          }}
        >
          {t(f)} {f === "all" ? 12 : f === "unread" ? 12 - batch.read.length : batch[f].length}
        </Button>
      ))}
    </div>
  )
  return (
    <>
      {error && (
        <p role="alert">
          {t("error")} {retry}
        </p>
      )}
      {batch.date !== today && (
        <p>
          {t("late", { date: batch.date })} {retry}
        </p>
      )}
      <div className="flex items-center justify-between gap-3 pb-2 text-sm">
        {t("count", { n: batch.read.length })}
        <progress className="w-24" value={batch.read.length} max={12} />
      </div>
      <div ref={list} className="relative h-[68dvh] snap-y snap-proximity overflow-y-auto overscroll-contain">
        {batch.cards.map((card, i) => {
          const read = batch.read.includes(i)
          if (filter === "unread" ? read : filter !== "all" && !batch[filter].includes(i)) return null
          return (
            <article
              key={i}
              data-index={i}
              className="flex min-h-full snap-start flex-col justify-center gap-5 rounded-2xl bg-secondary/40 p-5"
            >
              <div className="flex justify-between text-sm font-medium text-primary">
                {card.topic}
                <span>{i + 1} / 12</span>
              </div>
              <h3 className="text-2xl font-semibold leading-tight">{card.question}</h3>
              {read ? (
                <>
                  <p>{card.answer}</p>
                  <p className="border-l-2 border-primary pl-3">
                    <strong>{t("example")}: </strong>
                    {card.example}
                  </p>
                  {card.source && (
                    <a href={card.source} target="_blank" rel="noreferrer">
                      {t("source")}
                    </a>
                  )}
                </>
              ) : (
                <Button
                  onClick={() => {
                    if (filter === "unread") setFilter("all")
                    mark(i, "read")
                  }}
                >
                  {t("answer")}
                </Button>
              )}
              <div className="flex flex-wrap gap-2">
                {(["saved", "review"] as const).map((field) => {
                  const active = batch[field].includes(i)
                  return (
                    <Button key={field} variant="outline" aria-pressed={active} onClick={() => mark(i, field)}>
                      {t(field === "saved" ? (active ? "saved" : "save") : active ? "queued" : "review")}
                    </Button>
                  )
                })}
              </div>
            </article>
          )
        })}
        <section className="flex min-h-full snap-start flex-col justify-center gap-5">
          <h3 className="text-2xl font-semibold">{t("done")}</h3>
          {t("count", { n: batch.read.length })}
          {filters}
        </section>
      </div>
    </>
  )
}
