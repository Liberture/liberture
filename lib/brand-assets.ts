import { hexPositions, LOGO_COLORS, LOGO_DOTS as COLORS, PILLAR_IDS, type PillarId } from "./constants/pillars"

function escapeText(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
}

export const pillarColors = PILLAR_IDS.map((id) => {
  const hex = LOGO_COLORS[id]
  return {
    id,
    hex,
    rgb: hex
      .slice(1)
      .match(/../g)!
      .map((pair) => parseInt(pair, 16))
      .join(", "),
  }
})

function hexCircles(cx: number, cy: number, r: number, dotR: number, filterId: string) {
  return hexPositions(cx, cy, r)
    .map(
      (p, i) =>
        `<circle cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="${dotR}" fill="${COLORS[i]}" filter="url(#${filterId})"/>`,
    )
    .join("\n    ")
}

export function generateLogoSVG(size: number, withBg = false): string {
  const dotSize = size * 0.08
  const r = size * 0.3
  const glowSize = dotSize * 0.5
  const circles = hexCircles(size / 2, size / 2, r, dotSize, `glow-${size}`)

  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="glow-${size}" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="${glowSize}" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  ${withBg ? `<rect width="${size}" height="${size}" rx="${size * 0.1875}" fill="#0a0a0a"/>\n  ` : ""}${circles}
</svg>`
}

export function generateWordmarkSVG(variant: "white" | "gradient" = "white"): string {
  const w = 400,
    h = 80

  const fill = variant === "gradient" ? "url(#wm-grad)" : "#ffffff"

  const gradDef =
    variant === "gradient"
      ? `<linearGradient id="wm-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      ${COLORS.map((color, i) => `<stop offset="${i * 20}%" stop-color="${color}"/>`).join("\n      ")}
    </linearGradient>`
      : ""

  const circles = hexCircles(30, h / 2, 16, 4, "wm-glow")

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="wm-glow" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${gradDef}</defs>
    ${circles}
  <text x="62" y="${h / 2 + 10}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="36" font-weight="700" fill="${fill}">Liberture</text>
</svg>`
}

export function generateLockupSVG(orientation: "horizontal" | "vertical", subtitle: string): string {
  if (orientation === "horizontal") {
    const w = 460,
      h = 100
    const circles = hexCircles(55, h / 2, 24, 5, "lu-glow")

    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="lu-glow" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
    ${circles}
  <text x="110" y="${h / 2 - 8}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="36" font-weight="700" fill="#ffffff" dominant-baseline="middle">Liberture</text>
  <text x="110" y="${h / 2 + 22}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="12" fill="#999999" dominant-baseline="middle">${escapeText(subtitle)}</text>
</svg>`
  }

  // Vertical
  const w = 240,
    h = 220
  const circles = hexCircles(w / 2, 75, 30, 6, "luv-glow")

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="luv-glow" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
    ${circles}
  <text x="${w / 2}" y="150" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="32" font-weight="700" fill="#ffffff" text-anchor="middle">Liberture</text>
  <text x="${w / 2}" y="170" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="10" fill="#999999" text-anchor="middle">${escapeText(subtitle)}</text>
</svg>`
}

export function generateBannerSVG(width: number, height: number, subtitle: string, tagline: string): string {
  const hexR = Math.min(height * 0.18, 50)
  const dotR = hexR * 0.28
  const logoX = width * 0.12
  const logoY = height / 2

  const circles = hexCircles(logoX, logoY, hexR, dotR, "b-glow")

  // Decorative background orbs
  const orb1X = width * 0.15,
    orb1Y = height * 0.25
  const orb2X = width * 0.85,
    orb2Y = height * 0.75
  const orb3X = width * 0.6,
    orb3Y = height * 0.2
  const orbR = height * 0.3

  const textX = logoX + hexR + dotR + 30
  const textY = height / 2

  const fontSize = Math.max(Math.min(height * 0.14, 72), 28)
  const subSize = Math.max(Math.min(height * 0.06, 28), 12)
  const tagSize = Math.max(Math.min(height * 0.045, 22), 10)

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="50%" stop-color="#581c87"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <filter id="b-glow" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="${dotR * 0.8}" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="orb-blur">
      <feGaussianBlur stdDeviation="${orbR * 0.5}"/>
    </filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg-grad)"/>
  <circle cx="${orb1X}" cy="${orb1Y}" r="${orbR}" fill="#8B5CF6" opacity="0.15" filter="url(#orb-blur)"/>
  <circle cx="${orb2X}" cy="${orb2Y}" r="${orbR}" fill="#06B6D4" opacity="0.15" filter="url(#orb-blur)"/>
  <circle cx="${orb3X}" cy="${orb3Y}" r="${orbR * 0.6}" fill="#10B981" opacity="0.1" filter="url(#orb-blur)"/>
    ${circles}
  <text x="${textX}" y="${textY - subSize * 0.3}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff" dominant-baseline="middle">Liberture</text>
  <text x="${textX}" y="${textY + fontSize * 0.55}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="${subSize}" fill="#c4b5fd" dominant-baseline="middle">${escapeText(subtitle)}</text>
  <text x="${textX}" y="${textY + fontSize * 0.55 + subSize * 1.6}" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="${tagSize}" fill="#cbd5e1" dominant-baseline="middle">${escapeText(tagline)}</text>
</svg>`
}

const glyphs = {
  sleep: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  nutrition:
    '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  exercise:
    '<path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z"/><path d="m21.5 21.5-1.4-1.4"/><path d="M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z"/>',
  work: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  mind: '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/><path d="M17.599 6.5a3 3 0 0 0 .399-1.375"/><path d="M6.003 5.125A3 3 0 0 0 6.401 6.5"/><path d="M3.477 10.896a4 4 0 0 1 .585-.396"/><path d="M19.938 10.5a4 4 0 0 1 .585.396"/><path d="M6 18a4 4 0 0 1-1.967-.516"/><path d="M19.967 17.484A4 4 0 0 1 18 18"/>',
  finance:
    '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
}

export function generatePillarSVG(id: PillarId): string {
  const color = LOGO_COLORS[id]
  return `<svg width="256" height="256" viewBox="0 0 256 256" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="glow" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="8" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <circle cx="128" cy="128" r="80" stroke="${color}" stroke-width="4" opacity="0.2"/>
  <circle cx="128" cy="128" r="58" fill="${color}" filter="url(#glow)"/>
  <g transform="translate(94,94) scale(2.83333)" stroke="#fff" stroke-width="1.05882" stroke-linecap="round" stroke-linejoin="round">${glyphs[id]}</g>
</svg>`
}

export function generatePillarsOverviewSVG(labels: Record<PillarId, string>): string {
  const w = 1200,
    h = 320
  const circles = PILLAR_IDS.map((id, i) => {
    const cx = 100 + i * 200
    return `<circle cx="${cx}" cy="130" r="52" fill="${LOGO_COLORS[id]}" filter="url(#po-glow)"/>
    <g transform="translate(${cx - 23.4},106.6) scale(1.95)" fill="none" stroke="#fff" stroke-width="1.53846" stroke-linecap="round" stroke-linejoin="round">${glyphs[id]}</g>
    <text x="${cx}" y="228" fill="white" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="26" font-weight="500" text-anchor="middle">${escapeText(labels[id])}</text>`
  }).join("\n    ")

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="po-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#120825"/>
      <stop offset="30%" stop-color="#2d1b69"/>
      <stop offset="50%" stop-color="#3b1f8e"/>
      <stop offset="70%" stop-color="#2d1b69"/>
      <stop offset="100%" stop-color="#120825"/>
    </linearGradient>
    <filter id="po-glow" color-interpolation-filters="sRGB" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="12" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#po-bg)"/>
  <rect x="30" y="28" width="1140" height="264" rx="12" fill="none" stroke="rgba(139,92,246,0.25)" stroke-width="1.5"/>
    ${circles}
</svg>`
}

export function generateIconSVG(size: number): string {
  const r = size * 0.1875
  const dotR = size * 0.08
  const hexR = size * 0.28
  const positions = hexPositions(size / 2, size / 2, hexR)

  const circles = positions
    .map((p, i) => `<circle cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="${dotR}" fill="${COLORS[i]}"/>`)
    .join("\n  ")

  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" rx="${r}" fill="#0a0a0a"/>
  ${circles}
</svg>`
}
