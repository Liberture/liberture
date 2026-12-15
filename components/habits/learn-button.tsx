import { useLocale, useTranslations } from "next-intl"
import { useState } from "react"
import dynamic from "next/dynamic"
import { Layers, ChevronRight } from "lucide-react"
import { Button } from "./ui/button"

const LearnReader = dynamic(() => import("./learn-reader"))

export function LearnButton() {
  const [open, setOpen] = useState(false)
  const locale = useLocale()
  const t = useTranslations("learn")
  return (
    <>
      <Button
        variant="outline"
        className="h-14 justify-start gap-2 rounded-2xl border-violet-400/30 bg-gradient-to-r from-violet-500/15 to-violet-400/5 px-2.5 font-semibold"
        onClick={() => setOpen(true)}
      >
        <span className="grid size-8 place-items-center rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300">
          <Layers aria-hidden className="size-4" />
        </span>
        {t("title")}
        <ChevronRight aria-hidden className="ml-auto opacity-50" />
      </Button>
      {open && <LearnReader initialLanguage={locale === "es" ? "es" : "en"} close={() => setOpen(false)} />}
    </>
  )
}
