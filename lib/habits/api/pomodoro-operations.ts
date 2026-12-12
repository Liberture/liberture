import type { ApiOperation, JsonSchema } from "./operations"

const settings: Record<string, JsonSchema> = {
  focusMinutes: { type: "integer", minimum: 1, maximum: 1440 },
  breakMinutes: { type: "integer", minimum: 1, maximum: 1440 },
  tags: { type: "array", items: { type: "string" } },
  alerts: { type: "boolean" },
}
export const operations = [
  ["create_pomodoro", "create", "Create a focus timer and start it unless start is false."],
  ["update_pomodoro", "update", "Edit focus or break duration before that phase starts, replace tags, or mute alerts."],
  ["start_pomodoro", "start", "Start the current draft, or start a new focus session with a todoId."],
  ["control_pomodoro", "control", "Pause, resume, finish early, or cancel the current timer."],
  ["get_pomodoro", "status", "Check the phase and remaining time of a focus timer."],
  ["list_pomodoro_history", "history", "Review actual focus time and completion or cancellation, optionally filtered by tag."],
] as const

export const POMODORO_OPERATIONS: ApiOperation[] = operations.map(([id, command, summary]) => {
  const read = command === "status" || command === "history"
  const identifier = { type: "string", description: "Session ID. Omit to target the current session." } as const
  const properties: Record<string, JsonSchema> = command === "create" ? {} : { id: identifier }
  if (command === "create" || command === "update") Object.assign(properties, settings)
  if (command === "create" || command === "start") properties.todoId = { type: "string", description: "Optional linked todo ID from list_todos." }
  if (command === "create") properties.start = { type: "boolean", description: "Defaults to true." }
  if (command === "control") properties.action = { type: "string", enum: ["pause", "resume", "finish", "cancel"] }
  return {
    id, summary, description: summary,
    method: read ? "GET" : "POST",
    path: `/pomodoro/${command}`,
    scope: read ? "read" : "todos",
    mcpOnly: true,
    ...(read ? {
      params: (command === "history" ? ["tag", "cursor"] : ["id"]).map(name => ({
        name, in: "query", description: name === "cursor" ? "nextCursor from the previous page." : name,
        schema: name === "id" ? identifier : { type: "string" },
      })),
    } : { body: { type: "object", properties, ...(command === "control" ? { required: ["action"] } : {}) } }),
  }
})
