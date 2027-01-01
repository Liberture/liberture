import type { ApiOperation, JsonSchema } from "./operations"

const plan: JsonSchema = { type: "string", description: "Balance plan name or id." }
const timeZone = { type: "string", description: "IANA time zone. Defaults to the user's saved zone." } as const
const amount: JsonSchema = { type: "number", minimum: 0, maximum: 999999, description: "In the plan's units, up to two decimal places." }
const goal: JsonSchema = {
  type: ["object", "null"],
  description: "Personal daily limit on at least daysPerWeek of each 7-day week, starting today. Use only limits the user chooses. With an optional reduction, lower the limit by 'by' after a fully measured week meeting the goal, stopping at 'until'. Null switches to days without.",
  required: ["limit", "daysPerWeek"],
  properties: {
    limit: amount, daysPerWeek: { type: "integer", minimum: 1, maximum: 7 },
    reduction: {
      type: "object", required: ["by", "until"],
      properties: { by: { ...amount, minimum: 0.01 }, until: { ...amount, description: "Final limit, lower than the starting limit." } },
    },
  },
}
const settings = {
  goal,
  replacement: { type: ["string", "null"], description: "Optional activity to try instead. Null removes it." },
  replacementHabit: { type: "string", description: "Link an existing habit by name or id instead of a free-text replacement." },
  timeZone,
} satisfies Record<string, JsonSchema>

export const BALANCE_OPERATIONS: ApiOperation[] = [
  {
    id: "get_balance", method: "GET", path: "/balance", scope: "read", mcpOnly: true,
    summary: "Check Balance consumption and reduction progress",
    description: "For cutting back, days without, weekly limits and successful replacements. Omit plan for an overview or name one for daily amounts and swaps. Unknown entries are missing, never zero. Personal goals are separate from regular habit completions.",
    params: [
      { name: "plan", in: "query", description: "Balance plan name or id. Omit for all.", schema: plan },
      { name: "days", in: "query", description: "7 or 30 days, default 7.", schema: { type: "integer", minimum: 7, maximum: 30 } },
      { name: "date", in: "query", description: "Last local day, YYYY-MM-DD, default today.", schema: { type: "string" } },
      { name: "timeZone", in: "query", description: timeZone.description, schema: timeZone },
    ],
  },
  {
    id: "log_balance", method: "POST", path: "/balance/log", scope: "log_completions", mcpOnly: true,
    summary: "Log a Balance total or replacement",
    description: "Record a consumption check-in for an existing Balance plan. Set the whole day's amount, never an increment. Use zero only for explicit none. A swap may be logged alone or alongside consumption. Omitted fields stay unchanged. Use get_balance first if only an increment was given.",
    annotations: { idempotent: true },
    body: { type: "object", required: ["plan"], properties: {
      plan, timeZone, amount,
      unit: { type: "string", description: "If provided, must match the plan's unit." },
      date: { type: "string", description: "Local YYYY-MM-DD, default today. No future dates." },
      swap: { type: "string", enum: ["yes", "no", "unneeded"], description: "Did the user use the replacement? unneeded means no urge. Never infer it from another completion." },
    } },
  },
  {
    id: "create_balance_plan", method: "POST", path: "/balance/create", scope: "add_habits", mcpOnly: true,
    summary: "Start a Balance plan",
    description: "Set up tracking to cut back or count days without something. Ask for the unit if unclear. Omit goal for days without. Never invent a limit, a step size or a replacement.",
    body: { type: "object", required: ["name", "unit"], properties: {
      name: { type: "string" }, unit: { type: "string" }, ...settings,
    } },
  },
  {
    id: "update_balance_plan", method: "POST", path: "/balance/update", scope: "edit_habits", mcpOnly: true,
    summary: "Change a Balance goal or replacement",
    description: "Change the requested settings only. A new goal replaces the full limit and step settings starting today. Use get_balance to preserve the user's other goal choices. Leave goal out for a replacement-only edit.",
    body: { type: "object", required: ["plan"], properties: { plan, ...settings } },
  },
]
