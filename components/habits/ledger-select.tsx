import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select"

export function LedgerSelect({
  label,
  name,
  value,
  change,
  options,
}: {
  label: string
  name?: string
  value?: string
  change?: (value: string) => void
  options: (string | { value: string; label: string })[]
}) {
  return (
    <Select
      name={name}
      value={change ? value : undefined}
      defaultValue={change ? undefined : value}
      onValueChange={change}
    >
      <SelectTrigger aria-label={label} className="[&>span]:truncate">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="z-[10000] w-[var(--radix-select-trigger-width)]">
        {options.map((item) => {
          const option = typeof item === "string" ? { value: item, label: item } : item
          return (
            <SelectItem
              key={option.value}
              value={option.value}
              className="cursor-pointer [overflow-wrap:anywhere]"
            >
              {option.label}
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}
