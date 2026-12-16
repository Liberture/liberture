import { ledgerRates } from "@/lib/habits/api/ledger-rates"
import { withTrackerOwner } from "@/lib/habits/api/with-tracker-owner"

export const GET = withTrackerOwner(ledgerRates)
