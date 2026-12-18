/** Regenerate the checked-in downloads and install icons from the media kit. */
import { readFile, writeFile } from "node:fs/promises"
import sharp from "sharp"
import {
  generateIconSVG,
  generateLockupSVG,
  generateLogoSVG,
  generatePillarSVG,
  generatePillarsOverviewSVG,
  generateWordmarkSVG,
  pillarColors,
} from "../lib/brand-assets"
import { PILLAR_IDS, type PillarId } from "../lib/constants/pillars"
import en from "../messages/en.json"
import es from "../messages/es.json"

async function main() {
  const kit = "public/media-kit"
  const dark = generateLogoSVG(512, true)
  const square = dark.replace(' rx="96"', "")
  for (const path of ["public/icon", "public/icons/icon", "public/pwa-icon", `${kit}/logos/liberture-logo-dark-bg`]) {
    await writeFile(`${path}.svg`, dark)
  }
  await writeFile(`${kit}/logos/liberture-logo-static.svg`, generateLogoSVG(512))
  await writeFile(`${kit}/icons/liberture-icon-512.svg`, generateIconSVG(512))
  await writeFile("public/brand/wordmark-white.svg", generateWordmarkSVG())
  for (const variant of ["white", "gradient"] as const) {
    await writeFile(`${kit}/wordmarks/liberture-wordmark-${variant}.svg`, generateWordmarkSVG(variant))
  }
  for (const id of PILLAR_IDS) {
    await writeFile(`${kit}/pillars/${id}.svg`, generatePillarSVG(id))
  }
  for (const [suffix, messages] of [
    ["", en],
    ["-es", es],
  ] as const) {
    for (const variant of ["horizontal", "vertical"] as const) {
      await writeFile(
        `${kit}/lockups/liberture-lockup-${variant}${suffix}.svg`,
        generateLockupSVG(variant, messages.habits.landing.badge),
      )
    }
    const labels = Object.fromEntries(messages.common.pillars.map((p) => [p.id, p.name])) as Record<PillarId, string>
    await writeFile(`${kit}/pillars/liberture-pillars-overview${suffix}.svg`, generatePillarsOverviewSVG(labels))
  }
  const tokensFile = `${kit}/liberture-design-tokens.json`
  const tokens = JSON.parse(await readFile(tokensFile, "utf8"))
  const legacy = {
    sleep: "recovery",
    nutrition: "fueling",
    exercise: "physicality",
    work: "cognition",
    mind: "mental",
    finance: "finance",
  }
  tokens["pillar-colors"] = Object.fromEntries(
    pillarColors.map(({ id, hex: value, rgb }) => {
      return [legacy[id], { value, type: "color", rgb, description: en.common.pillars.find((p) => p.id === id)!.name }]
    }),
  )
  await writeFile(tokensFile, JSON.stringify(tokens, null, 2) + "\n")

  const png = (src: string, size: number) => sharp(Buffer.from(src)).resize(size).png().toBuffer()
  const apple = await png(square, 180)
  for (const path of ["app/apple-icon.png", "public/apple-icon.png", "public/icons/apple-icon.png"])
    await writeFile(path, apple)
  for (const size of [192, 512]) {
    const raster = await png(dark, size)
    for (const path of [`public/icons/icon-${size}.png`, `public/pwa-icon-${size}.png`]) await writeFile(path, raster)
    if (size === 512) await writeFile("app/icon.png", raster)
  }
  // A single PNG-backed ICO entry, with its data starting after the 22-byte directory.
  const favicon = await png(generateIconSVG(512), 32)
  for (const variant of ["dark", "light"]) await writeFile(`public/icon-${variant}-32x32.png`, favicon)
  const header = Buffer.from([0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0])
  header.writeUInt32LE(favicon.length, 14)
  await writeFile("public/favicon.ico", Buffer.concat([header, favicon]))
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
