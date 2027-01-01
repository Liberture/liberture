import { DASHBOARD_SIZE, widgetKinds } from "../dashboard"
import type { ApiOperation, JsonSchema } from "./operations"

const date = { type: "string", description: "Local YYYY-MM-DD, defaults to today. No future check-ins." } as const
const timeZone = { type: "string", description: "IANA zone, defaults to the user's saved zone." } as const
const kind: JsonSchema = { type: "string", enum: widgetKinds }

export const DASHBOARD_OPERATIONS: ApiOperation[] = [
  {
    id: "get_dashboard", method: "GET", path: "/dashboard", scope: "read", mcpOnly: true, widget: "dashboard",
    summary: "Show my daily habit dashboard",
    description: "Show up to six widgets in the user's chosen order, with local date, check-in status, seven-day history and personal goals. For a guided check-in ask about one due, unchecked slot at a time. Never infer a zero or a swap. checkedIn means recorded. Use completed for regular habits and goal.withinToday for limits.",
    params: [
      { name: "date", in: "query", description: date.description, schema: date },
      { name: "timeZone", in: "query", description: timeZone.description, schema: timeZone },
    ],
  },
  {
    id: "configure_dashboard", method: "POST", path: "/dashboard/configure", scope: "settings", mcpOnly: true,
    summary: "Choose and order the dashboard widgets",
    description: "Read get_dashboard first. Supply the entire ordered list of up to six widgets using existing names or IDs. Preserve unchanged widgets. habit = regular habit, without = days without, reduce = plan with a limit, replace = plan with a replacement. A plan can appear in different modes. [] clears the dashboard, null restores automatic suggestions. Does not delete history. Requires read and settings.",
    body: { type: "object", required: ["widgets"], properties: {
      widgets: { type: ["array", "null"], maxItems: DASHBOARD_SIZE, items: {
        type: "object", required: ["kind", "source"], properties: {
          kind, source: { type: "string", description: "Habit or Balance plan name or ID." },
        },
      } },
      makeDefault: { type: "boolean", description: "True also opens the dashboard by default. Omit to keep the preferred view." },
    } },
  },
  {
    id: "check_in_widget", method: "POST", path: "/dashboard/check-in", scope: "log_completions", mcpOnly: true,
    summary: "Record an answer for a dashboard widget",
    description: "Use the position, id, kind and date from get_dashboard. For habit use explicit completed or an incremental value. For without or reduce use the whole day's amount in the shown unit. For replace send the shown replacement and swap. No urge means unneeded. Never turn a swap into an amount or habit completion. On stale_widget refresh and reconfirm. Requires read and logging.",
    body: { type: "object", required: ["position", "id", "kind"], properties: {
      position: { type: "integer", minimum: 1, maximum: DASHBOARD_SIZE },
      id: { type: "string" }, kind, date, timeZone,
      completed: { type: "boolean" },
      value: { type: "number", description: "An increment for a numeric habit. Do not retry automatically." },
      unit: { type: "string" },
      amount: { type: "number", minimum: 0, maximum: 999999 },
      swap: { type: "string", enum: ["yes", "no", "unneeded"] },
      replacement: { type: "string", description: "Name shown on the replacement widget." },
    } },
  },
]
