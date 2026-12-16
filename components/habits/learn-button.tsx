import { useLocale } from "next-intl"
import { useState } from "react"
import dynamic from "next/dynamic"
import { TrackerShortcut } from "./tracker-shortcut"

const LearnReader = dynamic(() => import("./learn-reader"))

export function LearnButton() {
  const [open, setOpen] = useState(false)
  const locale = useLocale()
  return (
    <>
      <TrackerShortcut kind="learn" onClick={() => setOpen(true)} />
      {open && <LearnReader initialLanguage={locale === "es" ? "es" : "en"} close={() => setOpen(false)} />}
    </>
  )
}
