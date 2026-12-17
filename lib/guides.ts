import { translations, type Locale } from "@/lib/translations"
import en from "@/messages/tracker-guides-en.json"
import es from "@/messages/tracker-guides-es.json"

/**
 * The /guides articles. Copy lives in messages (habits.guides and tracker-guides-*);
 * this file adds what isn't copy: screenshot files and their sizes, the
 * canonical URLs and the publication date.
 */

export const SITE_URL = "https://liberture.com"
export const GUIDES_UPDATED = "2026-12-17"
const originalDate = "2026-10-10"
const decemberUpdate = "2026-12-17"
const refreshed = new Set([
  "track-habits-with-chatgpt",
  "log-habits-by-voice",
  "build-a-morning-routine-with-protocols",
  "read-your-habit-statistics",
  "habit-tracker-privacy-and-permissions",
])
export function guideDates(slug: string) {
  const published = en.some((article) => article.slug === slug) ? decemberUpdate : originalDate
  return { published, modified: refreshed.has(slug) ? decemberUpdate : published }
}

/** Screenshots of a populated demo account, in /public/screenshots/<locale>/. */
export const SCREENSHOTS = {
  welcome: { width: 1600, height: 1000 },
  "create-habit": { width: 1600, height: 1000 },
  morning: { width: 1600, height: 1000 },
  matrix: { width: 1600, height: 1000 },
  ledger: { width: 1600, height: 1000 },
  "ledger-account": { width: 1600, height: 1000 },
  learn: { width: 1600, height: 1000 },
  "learn-answer": { width: 1600, height: 1000 },
  "mobile-briefing": { width: 780, height: 1688 },
  "mobile-welcome": { width: 780, height: 1688 },
  "mobile-create-habit": { width: 780, height: 1688 },
  "mobile-calendar": { width: 780, height: 1688 },
  "mobile-morning": { width: 780, height: 1688 },
  "mobile-week": { width: 780, height: 1688 },
  "mobile-ledger": { width: 780, height: 1688 },
  "mobile-learn": { width: 780, height: 1688 },
  "tracker-today": { width: 1600, height: 1000 },
  "tracker-week": { width: 1600, height: 1000 },
  statistics: { width: 1600, height: 1000 },
  calendar: { width: 1600, height: 1000 },
  todos: { width: 1600, height: 1000 },
  "protocol-catalog": { width: 1600, height: 1000 },
  "connect-assistant": { width: 1600, height: 1000 },
  "assistant-permissions": { width: 1600, height: 1000 },
  landing: { width: 1600, height: 1000 },
  "mobile-today": { width: 780, height: 1688 },
  "mobile-statistics": { width: 780, height: 1688 },
  "mobile-todos": { width: 780, height: 1688 },
} as const

export type ScreenshotKey = keyof typeof SCREENSHOTS

export function screenshotSrc(locale: Locale, key: string): string {
  return `/screenshots/${locale}/${key}.webp`
}

export function screenshotSize(key: string): { width: number; height: number } {
  return SCREENSHOTS[key as ScreenshotKey] ?? { width: 1600, height: 1000 }
}

export function isMobileShot(key: string): boolean {
  return key.startsWith("mobile-")
}

export function guidesFor(locale: Locale) {
  const guides = translations[locale].habits.guides
  const extra: typeof guides.articles = locale === "es" ? es : en
  return { ...guides, articles: [...guides.articles, ...extra] }
}

export type Guide = ReturnType<typeof guidesFor>["articles"][number]

export const GUIDE_SLUGS: string[] = guidesFor("en").articles.map((a) => a.slug)

export function findGuide(locale: Locale, slug: string): Guide | undefined {
  return guidesFor(locale).articles.find((a) => a.slug === slug)
}

/** Share image per guide (public/og/guides/<slug>.jpg), 1200×630. */
export function guideOgImage(slug: string, locale: Locale = "en"): string {
  const localized = locale === "es" && en.some((article) => article.slug === slug)
  return `/og/guides/${slug}${localized ? "-es" : ""}.jpg`
}

/** Every screenshot a guide shows, for the image sitemap. */
export function guideImages(guide: Guide, locale: Locale = "en"): string[] {
  const keys = new Set<string>([guide.hero])
  for (const section of guide.sections) if ("image" in section && section.image) keys.add(section.image.key)
  return [...keys].map((key) => `${SITE_URL}${screenshotSrc(locale, key)}`)
}

/** Stable id for a section heading (table of contents anchors). */
export function sectionId(heading: string): string {
  return heading
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}
