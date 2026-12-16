import { useState } from "react"
import dynamic from "next/dynamic"
import { TrackerShortcut } from "./tracker-shortcut"

const LedgerPanel = dynamic(() => import("./ledger-panel"))
export function LedgerButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <TrackerShortcut kind="ledger" onClick={() => setOpen(true)} />
      {open && <LedgerPanel close={() => setOpen(false)} />}
    </>
  )
}
