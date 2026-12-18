/** Reading order for lists; clockwise from the upper-left dot on the mark. */
export const PILLAR_IDS = ["sleep", "nutrition", "exercise", "work", "mind", "finance"] as const
export type PillarId = (typeof PILLAR_IDS)[number]

export function isPillar(value: unknown): value is PillarId {
  return PILLAR_IDS.some(id => id === value)
}

export const LOGO_COLORS: Record<PillarId, string> = {
  sleep: "#06B6D4",
  nutrition: "#10B981",
  exercise: "#F59E0B",
  work: "#8B5CF6",
  mind: "#EC4899",
  finance: "#EAB308",
}

export const LOGO_DOTS = PILLAR_IDS.map(id => LOGO_COLORS[id])

export function hexPositions(cx: number, cy: number, r: number) {
  return [
    { x: cx - 0.5 * r, y: cy - 0.866 * r },
    { x: cx + 0.5 * r, y: cy - 0.866 * r },
    { x: cx + r, y: cy },
    { x: cx + 0.5 * r, y: cy + 0.866 * r },
    { x: cx - 0.5 * r, y: cy + 0.866 * r },
    { x: cx - r, y: cy },
  ]
}
