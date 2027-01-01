import { ChevronRight, Layers, Wallet } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "./ui/button"

const variants = {
  learn: {
    Icon: Layers,
    button:
      "border-violet-400/30! from-violet-500/15 to-violet-400/5 hover:border-violet-400/80! hover:from-violet-500/30 hover:to-violet-400/15 focus-visible:border-violet-400!",
    icon: "bg-violet-500/15 text-violet-700 group-hover:bg-violet-500/25 dark:text-violet-300",
  },
  ledger: {
    Icon: Wallet,
    button:
      "border-emerald-400/30! from-emerald-500/15 to-emerald-400/5 hover:border-emerald-400/80! hover:from-emerald-500/30 hover:to-emerald-400/15 focus-visible:border-emerald-400!",
    icon: "bg-emerald-500/15 text-emerald-700 group-hover:bg-emerald-500/25 dark:text-emerald-300",
  },
}

export function TrackerShortcut({ kind, onClick }: { kind: keyof typeof variants; onClick: () => void }) {
  const t = useTranslations(kind)
  const { Icon, button, icon } = variants[kind]
  return (
    <Button
      variant="outline"
      aria-haspopup="dialog"
      onClick={onClick}
      className={`group h-12 w-full max-w-48 cursor-pointer justify-center gap-1 rounded-xl bg-gradient-to-r max-sm:px-1! text-xs font-semibold transition-all duration-200 hover:shadow-md active:shadow-none sm:justify-start sm:gap-2 sm:px-2.5 sm:text-sm motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] ${button}`}
    >
      <span className={`grid size-6 max-[360px]:hidden sm:size-8 shrink-0 place-items-center rounded-xl transition-colors ${icon}`}>
        <Icon aria-hidden className="size-4" />
      </span>
      <span className="max-sm:whitespace-normal max-sm:leading-tight sm:truncate">{t("title")}</span>
      <ChevronRight
        aria-hidden
        className="ml-auto hidden sm:block opacity-50 transition-all group-hover:opacity-100 group-focus-visible:opacity-100 motion-safe:group-hover:translate-x-0.5"
      />
    </Button>
  )
}
