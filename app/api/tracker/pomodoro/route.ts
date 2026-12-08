import { withTrackerOwner } from "@/lib/habits/api/with-tracker-owner"
import { pomodoroRequest } from "@/lib/habits/pomodoro"

export const GET = withTrackerOwner((userId, request) => pomodoroRequest(userId, request))
export const POST = GET
