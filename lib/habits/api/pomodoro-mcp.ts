import { NextResponse } from "next/server"
import { authorizeIntegration } from "@/lib/habits/integration-auth"
import { pomodoroRequest } from "@/lib/habits/pomodoro"
import { operations } from "./pomodoro-operations"

export const POMODORO_HANDLERS = Object.fromEntries(operations.map(([id, command]) => [
  id,
  async (request: Request) => {
    const user = await authorizeIntegration(request, request.method === "GET" ? "read" : "todos")
    if (user instanceof NextResponse) return user
    return pomodoroRequest(user.userId, request, command)
  },
]))
