import { describe, expect, it } from "vitest"
import sharp from "sharp"
import { GUIDE_SLUGS, guideImages, guideOgImage, guidesFor, screenshotSize, sectionId } from "../../guides"
import { localizedPath, parsePublicPath } from "../paths"

describe.each(["en", "es"] as const)("%s public guides", (locale) => {
  it("resolves every local link, anchor and translated route", () => {
    const articles = guidesFor(locale).articles
    expect(articles.map((a) => a.slug)).toEqual(GUIDE_SLUGS)
    expect(new Set(GUIDE_SLUGS).size).toBe(articles.length)
    for (const article of articles) {
      const path = `/guides/${article.slug}`
      const url = localizedPath(path, locale)
      expect(parsePublicPath(url)?.internalPath).toBe(path)
      if (locale === "es") expect(url).toMatch(/^\/es\/guias\//)
      for (const target of article.related) expect(GUIDE_SLUGS).toContain(target)
      const anchors = article.sections.map((s) => sectionId(s.heading))
      expect(anchors).not.toContain("")
      expect(new Set(anchors).size).toBe(anchors.length)
    }
  })

  it("ships screenshots and social cards at their declared sizes", async () => {
    const assets = new Map<string, { width: number; height: number }>()
    for (const article of guidesFor(locale).articles) {
      assets.set(guideOgImage(article.slug, locale), { width: 1200, height: 630 })
      for (const src of guideImages(article, locale)) {
        const path = new URL(src).pathname
        assets.set(path, screenshotSize(path.split("/").pop()!.replace(".webp", "")))
      }
    }
    for (const [path, dimensions] of assets) {
      expect(await sharp(`public${path}`).metadata(), path).toMatchObject(dimensions)
    }
  })
})
