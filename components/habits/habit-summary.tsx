"use client"

import { useState } from "react"
import { Search } from "lucide-react"

import { useTranslations } from "@/components/i18n/locale-provider"
import { Input } from "@/components/ui/input"
import { FieldOption, FieldSelect } from "@/components/ui/select"
import { PILLAR_HEX, pillarForHabit } from "@/lib/habits/pillars"
import type { Habit } from "@/lib/habits/types"
import { cn } from "@/lib/utils"

interface HabitSummaryProps {
  rows: { habit: Habit; rate: number | null }[]
  selected: Habit
  onSelect: (id: string) => void
}

/** The completion summary doubles as the navigation for the per-habit charts. */
export function HabitSummary({ rows, selected, onSelect }: HabitSummaryProps) {
  const t = useTranslations().habits.app.habitStatistics
  const [search, setSearch] = useState("")
  const query = search.trim().toLowerCase()
  const filtered = query ? rows.filter(({ habit }) => habit.name.toLowerCase().includes(query)) : rows
  return (
    <aside className="min-w-0 lg:sticky lg:top-0 lg:rounded-xl lg:border lg:bg-card lg:p-2">
      <FieldSelect aria-label={t.selectHabit} value={selected.id} onValueChange={onSelect}
        className="h-11 text-base font-semibold lg:hidden" displayValue={selected.name}
        prefix={<span className="block size-2.5 rounded-full" style={{ backgroundColor: PILLAR_HEX[pillarForHabit(selected)] }} />}>
        {rows.map(({ habit, rate }) => (
          <FieldOption key={habit.id} value={habit.id} textValue={habit.name} className="py-3 [overflow-wrap:anywhere]">
            {habit.name} · {rate === null ? "—" : `${rate}%`}
          </FieldOption>
        ))}
      </FieldSelect>

      <div className="hidden lg:block">
        <h2 className="px-2 py-2 text-sm font-semibold">{t.habitRates}</h2>
        {(rows.length > 8 || search) && (
          <div className="relative mb-2">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input type="search" className="h-10 bg-background pl-9" value={search} onChange={event => setSearch(event.target.value)}
              aria-label={t.searchHabits} placeholder={t.searchHabits} />
          </div>
        )}
        <div className="custom-scrollbar max-h-[calc(100dvh-19rem)] min-h-32 space-y-1 overflow-y-auto overscroll-contain">
          {filtered.length === 0 && <p className="p-3 text-sm text-muted-foreground">{t.noMatches}</p>}
          {filtered.map(({ habit, rate }) => {
            const active = habit.id === selected.id
            const color = PILLAR_HEX[pillarForHabit(habit)]
            return (
              <button key={habit.id} type="button" aria-pressed={active} onClick={() => onSelect(habit.id)}
                className={cn("block w-full space-y-2 rounded-lg px-3 py-2.5 text-left text-sm focus-visible:-outline-offset-2",
                  active ? "bg-work/15 text-foreground" : "text-foreground/80 hover:bg-muted")}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className={cn("[overflow-wrap:anywhere]", active && "font-semibold")}>{habit.name}</span>
                  <span className="text-xs font-medium tabular-nums">{rate === null ? "—" : `${rate}%`}</span>
                </span>
                <span className="block h-1 rounded-full bg-border">
                  <span className="block h-full rounded-full" style={{ width: `${rate ?? 0}%`, backgroundColor: color }} />
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </aside>
  )
}
