import { translations } from "@/lib/translations"
import { formatMessage } from "@/lib/i18n-format"
import { dashboardSnapshot, describeWidget } from "../dashboard"
import type { StorageData } from "../types"

export function dashboardReport(data: StorageData, date: string, today = date) {
  const locale = data.preferences?.language === "es" ? "es" : "en"
  const app = translations[locale].habits.app
  const t = app.dashboard
  const snapshot = dashboardSnapshot(data, date, today)
  const slots = snapshot.slots.map(slot => ({
    ...slot, ...describeWidget(slot, locale, app), label: t.kinds[slot.kind],
  }))
  const say = !slots.length ? t.empty : snapshot.due
    ? formatMessage(t.checked, { count: snapshot.checkedIn, total: snapshot.due }) : t.rest
  return { ...snapshot, slots, say, locale } as const
}

export function dashboardDigest(data: StorageData, date: string) {
  if (data.preferences?.dashboard == null && data.preferences?.habitsLayout !== "dashboard") return []
  const { say, slots, locale } = dashboardReport(data, date)
  const app = translations[locale].habits.app
  const order = slots.map(s => s.position + ". " + s.title + " (" + s.label + ") " + (!s.due ? "–" : s.checkedIn ? "✓" : "○"))
  return [app.habitTracker.layouts.dashboard + " · " + say + " (get_dashboard)", order.join(" · ")]
}
