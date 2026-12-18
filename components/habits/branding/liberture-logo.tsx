import { LibertureLogo as BrandLogo } from "@/components/branding/LibertureLogo"
import type { ComponentProps } from "react"

export function LibertureLogo({ size = 36, ...props }: ComponentProps<typeof BrandLogo>) {
  return <BrandLogo {...props} size={size} />
}
