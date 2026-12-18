import { hexPositions, LOGO_DOTS } from "@/lib/constants/pillars"

interface LibertureLogoProps {
  size?: number
  animate?: boolean
  className?: string
}

export function LibertureLogo({ size = 60, animate = true, className = "" }: LibertureLogoProps) {
  const center = size / 2
  const dot = size * 0.08
  const positions = hexPositions(center, center, size * 0.3)
  return (
    <div className={`inline-block ${className}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" aria-hidden>
        <g className={animate ? "lb-logo-spin" : undefined} style={{ transformOrigin: "center" }}>
          {LOGO_DOTS.map((color, i) => (
            <circle
              key={color}
              cx={positions[i].x}
              cy={positions[i].y}
              r={dot}
              fill={color}
              style={{ filter: `drop-shadow(0 0 ${dot * 0.5}px ${color})` }}
            />
          ))}
        </g>
      </svg>
    </div>
  )
}

export function LibertureLogoStatic(props: Omit<LibertureLogoProps, "animate">) {
  return <LibertureLogo {...props} animate={false} />
}
