"use client"

import dynamic from "next/dynamic"
import { useMemo, useState } from "react"
import { ChartNoAxesCombined, CheckCheck, CircleDot, History, LayoutDashboard, ListChecks, Repeat } from "lucide-react"

import { DateRangeFilter, type DateRange } from "@/components/habits/date-range-filter"
import { HabitMatrix } from "@/components/habits/habit-matrix"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useTranslations } from "@/components/i18n/locale-provider"
import { useMobile } from "@/hooks/use-mobile"
import type { Habit, HabitCompletion, Todo } from "@/lib/habits/types"
import type { WeekStart } from "@/lib/habits/habit-utils"

function StatisticsLoading() {
  const t = useTranslations().habits.app.habitTracker
  return (
    <div className="flex h-64 items-center justify-center rounded-xl border border-border bg-card/60">
      <span className="text-sm text-muted-foreground">{t.loadingStatistics}</span>
    </div>
  )
}

function HelixLoading() {
  const t = useTranslations().habits.app.habitTracker
  return (
    <div className="flex h-[420px] items-center justify-center rounded-xl border border-border bg-card/60 sm:h-[520px]">
      <span className="text-sm text-muted-foreground">{t.loadingHelix}</span>
    </div>
  )
}

// recharts is only needed on the Stats view, so it loads on demand rather than
// being parsed on every cold start.
const HabitStatistics = dynamic(
  () => import("@/components/habits/habit-statistics").then((m) => m.HabitStatistics),
  { ssr: false, loading: () => <StatisticsLoading /> },
)

const HabitDetails = dynamic(() => import("@/components/habits/habit-details").then(m => m.HabitDetails), {
  ssr: false, loading: () => <StatisticsLoading />,
})

const sections = [
  { key: "byHabit", icon: ChartNoAxesCombined },
  { key: "overview", icon: LayoutDashboard },
  { key: "history", icon: History },
] as const

// The helix runs an animation loop over a canvas; it only matters once the
// stats view is open, so keep it out of the initial parse like the calendar.
const HabitHelix = dynamic(() => import("@/components/habits/habit-helix").then((m) => m.HabitHelix), {
  ssr: false,
  loading: () => <HelixLoading />,
})

interface StatsViewProps {
  onEditHabit: (habitId: string) => void
  /** Every habit; Stats is not filtered by the Habits view's toggles. */
  habits: Habit[]
  completions: HabitCompletion[]
  todos: Todo[]
  onToggleCompletion: (habitId: string, date: Date) => void
  /** Owned by the tracker so it survives switching views. */
  range: DateRange
  onRangeChange: (range: DateRange) => void
  /** First day of the week, for the picker and times-per-week targets. */
  weekStartsOn?: WeekStart
}

/**
 * The Stats view. The time-of-day filter and "show archived" belong to the
 * Habits view and deliberately do not reach in here: Stats always covers every
 * current (unarchived) habit, whatever the Habits view happens to be showing.
 */
export function StatsView({ habits, completions, todos, onToggleCompletion, onEditHabit, range, onRangeChange, weekStartsOn = 1 }: StatsViewProps) {
  const app = useTranslations().habits.app
  const counts = app.settingsDialog
  const t = app.habitStatistics
  const [section, setSection] = useState("byHabit")
  const [habitId, setHabitId] = useState<string | null>(null)
  const isMobile = useMobile()

  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits])
  const sortedHabits = useMemo(
    () => [...activeHabits].sort((a, b) => (a.time || "00:00").localeCompare(b.time || "00:00")),
    [activeHabits],
  )

  // Account totals — moved here from Settings, where they had no context.
  const totals = useMemo(() => [
    { icon: Repeat, label: counts.statHabits, value: activeHabits.length },
    { icon: CheckCheck, label: counts.statCheckIns, value: completions.filter((c) => c.completed).length },
    { icon: CircleDot, label: counts.statOpenTodos, value: todos.filter((item) => item.status !== "completed").length },
    { icon: ListChecks, label: counts.statDoneTodos, value: todos.filter((item) => item.status === "completed").length },
  ], [activeHabits.length, completions, todos, counts])

  const period = { habits: activeHabits, completions, range, weekStartsOn }
  const picker = <DateRangeFilter value={range} onChange={onRangeChange} weekStartsOn={weekStartsOn} />
  return (
    <Tabs variant="embedded" value={section} onValueChange={setSection} className="mx-auto max-w-[1320px] space-y-3 sm:space-y-4">
      <TabsList data-no-swipe aria-label={t.title} className="border-b border-border">
        {sections.map(({ key, icon: Icon }) => (
          <TabsTrigger key={key} value={key} className="h-11 flex-1 rounded-none border-0 border-b-2 px-1 text-[13px] data-[state=active]:border-b-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground sm:flex-none sm:px-4 sm:text-sm">
            <Icon aria-hidden className="hidden sm:block" />{t.sections[key]}
          </TabsTrigger>
        ))}
      </TabsList>
      {section !== "history" && picker}
      <TabsContent value="byHabit">
        <HabitDetails {...period} habitId={habitId} onSelect={setHabitId} />
      </TabsContent>
      <TabsContent value="overview">
        <HabitStatistics {...period} />
      </TabsContent>
      <TabsContent value="history" className="space-y-4">
        <h2 className="font-semibold">{t.accountTotals}</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {totals.map(({ icon: Icon, label, value }) => (
            <div key={label} className="rounded-xl border border-border bg-card/60 px-4 py-3">
              <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Icon className="h-4 w-4" aria-hidden />{label}
              </dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        {!isMobile && (
          <HabitMatrix
            onEditHabit={onEditHabit}
            habits={sortedHabits}
            completions={completions}
            weekStartsOn={weekStartsOn}
            onToggleCompletion={onToggleCompletion}
          />
        )}
        {picker}
        <HabitHelix {...period} />
      </TabsContent>
    </Tabs>
  )
}
