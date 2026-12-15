import { ledger } from "@/lib/habits/api/ledger"
import { withTrackerOwner } from "@/lib/habits/api/with-tracker-owner"

export const GET = withTrackerOwner(ledger)
export const POST = GET
