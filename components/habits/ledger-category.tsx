import { useState } from "react"
import { useTranslations } from "next-intl"
import { LedgerSelect } from "./ledger-select"
import { Input } from "./ui/input"

const categories = ["food", "housing", "subscriptions", "transport", "health"] as const

export function useCategoryLabel() {
  const t = useTranslations("ledger")
  return (key?: string) => {
    const preset = categories.find((code) => key === code)
    return preset ? t(preset) : key || t("uncategorized")
  }
}

export function CategoryField({ initial, custom }: { initial?: string; custom: string[] }) {
  const t = useTranslations("ledger"),
    label = useCategoryLabel()
  const [value, setValue] = useState(initial ? "category:" + initial : "none")
  const names = [...new Set([...categories, ...custom])]
  return (
    <>
      <label>
        {t("category")}
        <LedgerSelect
          label={t("category")}
          value={value}
          change={setValue}
          options={[
            { value: "none", label: label() },
            ...names.map((name) => ({ value: "category:" + name, label: label(name) })),
            { value: "new", label: t("newCategory") },
          ]}
        />
      </label>
      {value === "new" ? (
        <label>
          {t("newCategory")}
          <Input name="category" maxLength={40} required pattern=".*\S.*" />
        </label>
      ) : (
        value !== "none" && <input type="hidden" name="category" value={value.slice(9)} />
      )}
    </>
  )
}
