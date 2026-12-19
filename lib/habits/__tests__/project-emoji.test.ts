import { describe, expect, it } from "vitest"
import { projectLabel, validProjectEmoji, withProjectEmoji } from "../project-emoji"

describe("project emoji", () => {
  it("accepts a single emoji sequence and rejects mixed input", () => {
    for (const value of [undefined, "", " 🐄 ", "🇦🇷", "👨🏽‍💻", "1️⃣", "⚡️"]) expect(validProjectEmoji(value)).toBe(true)
    for (const value of [null, 1, "1", "farm", "🐄🌿", "🐄 farm"]) expect(validProjectEmoji(value)).toBe(false)
  })

  it("lets an older prefixed name be edited and cleared without duplicating its emoji", () => {
    const original = { id: "p", name: "🐄 VacaInteligente", createdAt: "2026-01-01" }
    const project = withProjectEmoji(original)
    expect(projectLabel(project)).toBe(original.name)
    expect(projectLabel({ ...project, emoji: "🐮" })).toBe("🐮 VacaInteligente")
    expect(projectLabel({ ...project, emoji: undefined })).toBe("VacaInteligente")
    for (const name of ["Farm", "Family Farm", "Farm 🐄", "🐄"]) {
      expect(withProjectEmoji({ name })).toEqual({ name })
    }
  })
})
