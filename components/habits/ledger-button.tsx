import { useState } from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"
import { Wallet, ChevronRight } from "lucide-react"
import { Button } from "./ui/button"

const LedgerPanel = dynamic(() => import("./ledger-panel"))
export function LedgerButton() {
  const t = useTranslations("ledger")
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant="outline"
        className="h-14 justify-start gap-2 rounded-2xl border-emerald-400/30 bg-gradient-to-r from-emerald-500/15 to-emerald-400/5 px-2.5 font-semibold"
        onClick={() => setOpen(true)}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
          <Wallet aria-hidden className="size-4" />
        </span>
        <span className="truncate">{t("title")}</span>
        <ChevronRight aria-hidden className="ml-auto opacity-50" />
      </Button>
      {open && <LedgerPanel close={() => setOpen(false)} />}
    </>
  )
}
