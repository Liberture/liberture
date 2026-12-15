import { learn } from "@/lib/habits/api/learn"
import { withTrackerOwner } from "@/lib/habits/api/with-tracker-owner"

export const GET = withTrackerOwner(learn)
export const POST = GET
