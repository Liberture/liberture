import { Brain, Briefcase, Dumbbell, Leaf, Moon, Wallet, type LucideIcon } from "lucide-react"
import type { PillarId } from "./pillars"

export const PILLAR_ICON_MAP: Record<PillarId, LucideIcon> = {
  sleep: Moon,
  nutrition: Leaf,
  exercise: Dumbbell,
  work: Briefcase,
  mind: Brain,
  finance: Wallet,
}
