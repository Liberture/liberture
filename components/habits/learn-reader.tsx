import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { createTranslator } from "next-intl"
import { format } from "date-fns"
import {
  Layers,
  Sparkles,
  CircleDashed,
  Check,
  EyeOff,
  ChevronRight,
  Lightbulb,
  CalendarDays,
  BookOpen,
  Bookmark,
  Brain,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  RotateCcw,
  Wallet,
  X,
} from "lucide-react"
import type { Batch, Decks, Progress } from "@/lib/habits/api/learn"
import en from "@/messages/learn-reader-en.json"
import es from "@/messages/learn-reader-es.json"
import { useHabitsSession } from "./session-provider"
import { AppDialog } from "./ui/app-dialog"
import { Button } from "./ui/button"
import styles from "./learn-reader.module.css"

type Language = "en" | "es"
type Deck = "1" | "2" | "daily"
type Filter = "all" | "saved" | "unread" | "review"
type Data = { daily: Batch; decks: Decks }
const filters: Filter[] = ["all", "saved", "review", "unread"]
const pillars = { 1: "ffmfwfwewffm", 2: "fwmfefwmfwfm" }
const themes = {
  f: ["oklch(.75 .18 85)", Wallet],
  m: ["oklch(.75 .18 350)", Brain],
  w: ["oklch(.7 .15 260)", Briefcase],
  e: ["oklch(.75 .18 45)", Dumbbell],
} as const
const maps = ["vortex-shell", "island-ridge", "microterrain-ridge", "ripple-bloom", "triad-basins", "folded-drift"]

export default function LearnReader({ initialLanguage, close }: { initialLanguage: Language; close: () => void }) {
  const [language, setLanguage] = useState(initialLanguage)
  const { cards, second, ...labels } = { en, es }[language]
  const t = createTranslator({ locale: language, messages: labels })
  const { authHeaders } = useHabitsSession()
  const [data, setData] = useState<Data>()
  const [deck, setDeck] = useState<Deck>("2")
  const [filter, setFilter] = useState<Filter>("all")
  const [menu, setMenu] = useState(false)
  const [revealed, setRevealed] = useState<number>()
  useEffect(() => {
    const desktop = window.matchMedia("(min-width:761px)")
    const reset = () => setMenu(false)
    desktop.addEventListener("change", reset)
    return () => desktop.removeEventListener("change", reset)
  }, [])
  const [pos, setPos] = useState(0)
  const [error, setError] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const queue = useRef(Promise.resolve())
  const today = format(new Date(), "yyyy-MM-dd")
  const [unread, setUnread] = useState<number[]>([])
  const progress = deck === "daily" ? data?.daily : data?.decks[deck]
  const entries: Batch["cards"] =
    deck === "daily"
      ? (data?.daily.cards ?? [])
      : (deck === "1" ? cards : second).map(([topic, question, answer, example]) => ({
          topic,
          question,
          answer,
          example,
        }))
  const indices = entries.map((_, i) => i)
  const ids =
    filter === "all"
      ? indices
      : filter === "unread"
        ? unread
        : indices.filter((i) => progress?.[filter].includes(i))
  const remaining = indices.filter((i) => !progress?.read.includes(i))
  const count = progress?.read.length ?? 0
  const theme = (i: number) => themes[(deck === "daily" ? "w" : (pillars[deck][i] ?? "w")) as keyof typeof themes]
  const deckTitle = (d: Deck) => t(d === "daily" ? "daily" : d === "1" ? "firstTitle" : "secondTitle")

  function load() {
    setError(false)
    queue.current = queue.current
      .then(async () => {
        const response = await fetch(`/api/learn?reader=1&date=${today}&language=${initialLanguage}`, {
          headers: authHeaders,
        })
        if (!response.ok) throw Error()
        const next: Data = await response.json()
        setData(next)
        setDeck(next.daily.sample ? next.decks.current : "daily")
        setFilter("all")
      })
      .catch(() => setError(true))
  }
  useEffect(load, [today, initialLanguage])

  function mark(index: number, field: keyof Progress, target: Deck = deck) {
    if (!data) return
    const state = target === "daily" ? data.daily : data.decks[target]
    const value = field === "last" || field === "read" || !state[field].includes(index)
    const body = JSON.stringify({
      language: initialLanguage,
      date: data.daily.date,
      sample: data.daily.sample,
      deck: target === "daily" ? undefined : target,
      index,
      field,
      value,
    })
    setData((prev) => {
      if (!prev) return prev
      const old = target === "daily" ? prev.daily : prev.decks[target]
      const change =
        field === "last"
          ? { last: index }
          : {
              [field]: value ? Array.from(new Set([...old[field], index])) : old[field].filter((i) => i !== index),
            }
      return target === "daily"
        ? { ...prev, daily: { ...prev.daily, ...change } }
        : { ...prev, decks: { ...prev.decks, [target]: { ...old, ...change } } }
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
  function jump(n: number) {
    const root = list.current
    if (!root) return
    const next = Math.min(ids.length, Math.max(0, n))
    if (next !== pos) setRevealed(undefined)
    const el = root.children[next] as HTMLElement | undefined
    if (el) root.scrollTop = el.offsetTop
    setPos(next)
  }
  useLayoutEffect(() => {
    setRevealed(undefined)
    if (progress) jump(filter === "all" ? progress.last : 0)
  }, [deck, filter, data?.daily.date])
  useLayoutEffect(() => {
    jump(pos)
  }, [language])
  useLayoutEffect(() => {
    if (pos > ids.length) jump(ids.length)
  }, [ids.length])
  function sync() {
    const root = list.current
    if (!root) return
    const center = root.scrollTop + root.clientHeight / 2
    const next = Array.from(root.children).findIndex(
      (el) => (el as HTMLElement).offsetTop + el.clientHeight > center,
    )
    if (next < 0) return
    setPos(next)
    if (filter === "all" && next < ids.length && progress?.last !== next) mark(next, "last")
  }
  useLayoutEffect(() => {
    if (revealed === undefined || !list.current) return
    const target = list.current.children[ids.indexOf(revealed)] as HTMLElement | undefined
    if (target) list.current.scrollTop = target.offsetTop
  }, [revealed])
  function select(next: Filter) {
    setMenu(false)
    setRevealed(undefined)
    // Keep revealed cards in this session so their answers don't disappear.
    if (next === "unread") setUnread(remaining)
    if (next === filter) jump(0)
    setFilter(next)
  }
  const collections = (
    <aside className={styles.collections} data-open={menu}>
      <h3>{t("library")}</h3>
      {(["daily", "1", "2"] as const).map((d) => (
        <Button
          key={d}
          aria-pressed={d === deck}
          onClick={() => {
            setMenu(false)
            setFilter("all")
            setDeck(d)
            if (d === "daily") setLanguage(initialLanguage)
            if (data && d !== "daily") mark(data.decks[d].last, "last", d)
          }}
        >
          <i>
            {d === "daily" ? <CalendarDays /> : <img alt="" src={`/assets/learn/${d === "1" ? 1 : 13}.svg`} />}
          </i>
          <span>
            {deckTitle(d)}
            <small>
              {t("progress", {
                count: (d === "daily" ? data?.daily : data?.decks[d])?.read.length ?? 0,
                total: 12,
              })}
            </small>
          </span>
          {d === deck && <Check />}
        </Button>
      ))}
      <h3>{t("menu")}</h3>
      {filters.map((f) => {
        const Icon = { all: Layers, unread: CircleDashed, saved: Bookmark, review: RotateCcw }[f]
        return (
          <Button key={f} aria-pressed={filter === f} onClick={() => select(f)}>
            <Icon />
            <span>{t(f)}</span>
            <small>
              {f === "all" ? entries.length : f === "unread" ? remaining.length : progress?.[f].length}
            </small>
          </Button>
        )
      })}
    </aside>
  )
  const header = (
    <header lang={language} className={styles.header}>
      <Layers />
      <strong>{t("learn")}</strong>
      <Button
        className={styles.library}
        aria-label={t(menu ? "close" : "menu")}
        aria-expanded={menu}
        onClick={() => setMenu(!menu)}
      >
        {t("library")}
        <ChevronDown />
      </Button>
      <div>
        {deck !== "daily" && (
          <Button aria-label={t("lang")} onClick={() => setLanguage(language === "en" ? "es" : "en")}>
            {language === "en" ? "ES" : "EN"}
          </Button>
        )}
        <Button aria-label={t("close")} onClick={close}>
          <X />
        </Button>
      </div>
    </header>
  )
  return (
    <AppDialog
      open
      onClose={() => (menu ? setMenu(false) : close())}
      title={t("learn")}
      header={header}
      className={styles.reader}
      bodyClassName={styles.body}
    >
      <div className={styles.frame} lang={language}>
        {data && collections}
        <div className={styles.study} inert={menu}>
          {error && (
            <div role="alert">
              {t("error")} <Button onClick={load}>{t("retry")}</Button>
            </div>
          )}
          {!data || !progress ? (
            !error && <progress />
          ) : (
            <>
              {deck === "daily" && data.daily.date !== today && (
                <div role="status">
                  {t("late")} {data.daily.date} <Button onClick={load}>{t("retry")}</Button>
                </div>
              )}
              <div className={styles.title}>
                <b>{filter === "all" ? deckTitle(deck) : t(filter)}</b>
                <small>{pos === ids.length ? "✓" : `${pos + 1} / ${ids.length}`}</small>
              </div>
              <div className={styles.meter}>
                {ids.map((i, j) => (
                  <button
                    key={i}
                    aria-label={t("goTo", { number: j + 1 })}
                    aria-current={j === pos ? "step" : undefined}
                    data-read={progress.read.includes(i)}
                    onClick={() => jump(j)}
                  />
                ))}
              </div>
              <div
                ref={list}
                className={styles.feed}
                onScroll={sync}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                    event.preventDefault()
                    jump(pos + (event.key === "ArrowRight" ? 1 : -1))
                  }
                }}
              >
                {ids.map((i, position) => {
                  const card = entries[i],
                    read = revealed === i,
                    saved = progress.saved.includes(i),
                    queued = progress.review.includes(i)
                  const [accent, Icon] = theme(i)
                  const emoji =
                    deck === "daily" ? card.topic.match(/^\p{Extended_Pictographic}\uFE0F?/u)?.[0] : undefined
                  return (
                    <article
                      key={i}
                      aria-hidden={position !== pos}
                      style={
                        {
                          "--tone": accent,
                          "--map": `url(/assets/patterns/topographic/${maps[i % 6]}.svg)`,
                        } as CSSProperties
                      }
                    >
                      <section>
                        <div className={styles.topline}>
                          <div className={styles.topic}>
                            <Icon size={16} />
                            {emoji ? card.topic.slice(emoji.length).trim() : card.topic}
                          </div>
                          <Button
                            tabIndex={position === pos ? 0 : -1}
                            aria-label={t(saved ? "savedOne" : "save")}
                            title={t(saved ? "savedOne" : "save")}
                            aria-pressed={saved}
                            onClick={() => mark(i, "saved")}
                          >
                            <Bookmark fill={saved ? "currentColor" : "none"} />
                          </Button>
                        </div>
                        {!read && (
                          <div className={styles.hero}>
                            {deck === "daily" ? (
                              (emoji ?? <Lightbulb />)
                            ) : (
                              <img alt="" src={`/assets/learn/${i + 1 + (deck === "2" ? 12 : 0)}.svg`} />
                            )}
                          </div>
                        )}
                        <h2>{card.question}</h2>
                        {read ? (
                          <div className={styles.answer} aria-live="polite">
                            <p>{card.answer}</p>
                            <p>
                              <b>
                                <Lightbulb size={16} />
                                {t("example")}
                              </b>
                              {card.example}
                            </p>
                            {card.source && (
                              <a target="_blank" rel="noreferrer" href={card.source}>
                                {t("source")}
                              </a>
                            )}
                          </div>
                        ) : null}
                        <div className={styles.actions}>
                          <Button
                            tabIndex={position === pos ? 0 : -1}
                            className={styles.primary}
                            onClick={() => {
                              setRevealed(read ? undefined : i)
                              if (!read && !progress.read.includes(i)) mark(i, "read")
                            }}
                          >
                            {read ? <EyeOff /> : <Sparkles />}
                            {t(read ? "hide" : "reveal")}
                          </Button>
                          <Button
                            tabIndex={position === pos ? 0 : -1}
                            aria-pressed={queued}
                            onClick={() => mark(i, "review")}
                          >
                            <RotateCcw />
                            {t(queued ? "queued" : "review")}
                          </Button>
                        </div>
                      </section>
                    </article>
                  )
                })}
                <article inert={pos !== ids.length} aria-hidden={pos !== ids.length}>
                  <section>
                    <BookOpen size={48} />
                    <h2>{t(!ids.length ? "empty" : filter === "all" ? "collectionEnd" : "done")}</h2>
                    <p>{t("progress", { count, total: entries.length })}</p>
                    <Button
                      className={styles.primary}
                      onClick={() => {
                        select("all")
                        jump(0)
                        mark(0, "last")
                      }}
                    >
                      {t("restart")}
                    </Button>
                    <Button onClick={() => select("saved")}>
                      <Bookmark />
                      {t("saved")} · {progress.saved.length}
                    </Button>
                    <Button onClick={() => select("unread")}>
                      {t("unread")} · {remaining.length}
                      <ChevronRight />
                    </Button>
                  </section>
                </article>
              </div>
              <footer>
                <Button aria-label={t("prev")} disabled={!pos} onClick={() => jump(pos - 1)}>
                  <ChevronUp />
                </Button>
                <small aria-live="polite">{t("progress", { count, total: entries.length })}</small>
                <Button disabled={pos >= ids.length} onClick={() => jump(pos + 1)}>
                  {t(pos === ids.length - 1 ? "finish" : "next")}
                  <ChevronDown />
                </Button>
              </footer>
            </>
          )}
        </div>
      </div>
    </AppDialog>
  )
}
