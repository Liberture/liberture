// Run against a local dev server with playwright-core and Chrome available.
const { chromium } = require("playwright-core")
const sharp = require("sharp")
const fs = require("node:fs")
const assert = require("node:assert/strict")
const origin = "http://127.0.0.1:3239"
const date = (n) => new Date(Date.UTC(2026, 11, 16 - n)).toISOString().slice(0, 10)
async function shareCards(browser, lang) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  const logo = fs.readFileSync("public/media-kit/logos/liberture-logo-static.svg", "base64")
  const messages = require(`../messages/${lang}.json`)
  const guides = [...messages.habits.guides.articles, ...require(`../messages/tracker-guides-${lang}.json`)]
  guides.push({ slug: "home", title: messages.habits.preview.heading, hero: "tracker-week" })
  for (const { slug, title, hero } of guides) {
    const screenshot = fs.readFileSync(`public/screenshots/${lang}/${hero}.webp`, "base64")
    await page.setContent(`<style>
     body{margin:0;background:radial-gradient(ellipse at 88% 30%,#372065,#0c0b19 73%);color:white;font:600 32px Arial;display:flex;align-items:center;justify-content:space-between;padding:0 54px;height:630px}
     main{width:500px} header{display:flex;align-items:center;gap:10px}h1{font-size:51px;letter-spacing:-1.6px;line-height:1.08;text-wrap:balance;margin:30px 0}img{display:block}aside{width:555px;display:flex;justify-content:center}aside img{max-width:100%;max-height:530px;border-radius:16px;border:1px solid #746797}small{color:#9dd7ff;font-size:23px}
   </style><main><header><img width="48" src="data:image/svg+xml;base64,${logo}">Liberture</header><h1></h1><small>liberture.com</small></main><aside><img src="data:image/webp;base64,${screenshot}"></aside>`)
    await page.locator("h1").evaluate((h, title) => (h.textContent = title), title)
    const file = slug === "home" ? "public/og-image" : `public/og/guides/${slug}`
    const path = `${file}${lang === "es" ? "-es" : ""}.jpg`
    await page.screenshot({ path, quality: 92 })
  }
  await page.close()
}
async function capture(browser, lang) {
  const es = lang === "es",
    pick = (en, spanish) => (es ? spanish : en)
  const ui = require(`../messages/ui/${lang}.json`),
    app = require(`../messages/${lang}.json`).habits.app
  const reader = require(`../messages/learn-reader-${lang}.json`)
  const desktop = { width: 1600, height: 1000 },
    mobile = { width: 390, height: 844 }
  const page = await browser.newPage({
    locale: lang,
    viewport: desktop,
    deviceScaleFactor: 2,
    timezoneId: "America/Argentina/Buenos_Aires",
  })
  await page.addInitScript(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  page.setDefaultTimeout(12000)
  await page.clock.setFixedTime(new Date("2026-12-16T11:30:00Z"))
  await page.context().addCookies([{ name: "lang", value: lang, url: origin }])
  await page.addInitScript(() => {
    localStorage.setItem("cookie-consent", "{}")
    localStorage.setItem("habit-tracker-auth-type", "api-key")
    localStorage.setItem("habit-tracker-api-key", "ht_" + "0".repeat(64))
  })
  let welcome = true,
    morning = false
  let connections = []
  const permissions = Object.fromEntries(
    Object.keys(app.assistantAccessSection.scopes).map((scope) => [
      scope,
      !["delete_habits", "delete_items", "ledger", "publish_cards"].includes(scope),
    ]),
  )
  const createdAt = date(3) + "T10:00:00Z"
  const projects = [{ id: "move", name: pick("Moving day", "Mudanza"), createdAt, color: "#659DFB" }]
  const todos = pick(
    [
      "Call two movers",
      "Pick up boxes",
      "Replace walking shoes",
      "Change mailing address",
      "Plan meals",
      "Review weekly spending",
    ],
    [
      "Pedir dos presupuestos",
      "Retirar cajas",
      "Comprar zapatillas",
      "Cambiar dirección postal",
      "Planificar comidas",
      "Revisar gastos semanales",
    ],
  ).map((title, i) => ({
    title,
    id: "task" + i,
    createdAt,
    dueDate: date(-i),
    dueTime: "11:00",
    priority: 5 - (i % 4),
    status: i === 0 ? "in_progress" : "incomplete",
    projectId: [0, 1, 3].includes(i) ? "move" : undefined,
  }))
  const calendarEvents = pick(
    ["Team planning", "Visit apartment", "Walk with Sam"],
    ["Planificación del equipo", "Visitar departamento", "Caminata con Nico"],
  ).map((title, i) => ({
    title,
    id: "event" + i,
    createdAt,
    updatedAt: createdAt,
    startsAt: date(-i) + "T15:00:00Z",
    endsAt: date(-i) + "T16:00:00Z",
  }))
  const habits = pick(
    [
      "Morning sunlight",
      "Read 10 pages",
      "Deep work",
      "Eat more greens",
      "Walk after lunch",
      "Strength training",
      "Plan tomorrow",
      "Track expenses",
      "Screens off by 10",
    ],
    [
      "Luz solar",
      "Leer 10 páginas",
      "Trabajo profundo",
      "Comer más verduras",
      "Caminar después de comer",
      "Entrenamiento de fuerza",
      "Planificar mañana",
      "Registrar gastos",
      "Apagar pantallas",
    ],
  ).map((name, i) => ({
    name,
    id: "demo" + i,
    time: ["07:30", "08:00", "09:00", "12:30", "13:00", "17:30", "18:30", "19:00", "22:00"][i],
    category: ["sleep", "mind", "work", "nutrition", "exercise", "exercise", "work", "finance", "sleep"][i],
    color: ["#4fc7d9", "#f472b6", "#8b93f8", "#3fcf8e", "#f2a15a", "#f2a15a", "#8b93f8", "#d4b23c", "#4fc7d9"][i],
    schedule: { type: "daily" },
    createdAt: date(100) + "T08:00:00Z",
  }))
  const completions = habits.flatMap((h, i) =>
    Array.from({ length: 90 }, (_, n) => ({
      habitId: h.id,
      date: date(n),
      completed: true,
      completedAt: date(n) + "T11:00:00Z",
    })).filter((_, n) => (n === 0 ? i < 2 : Math.sin((i + 4) * (n + 2) * 33.357) > -0.58)),
  )
  const accounts = [
    ["Checking", "USD", 215000],
    ["Savings", "USD", 105000],
    ["Bitcoin", "BTC", 1580000],
    ["Cash", "ARS", 45000000],
  ].map(([name, currency, balance], i) => ({
    id: String(i),
    name: pick(name, ["Cuenta corriente", "Ahorros", "Bitcoin", "Efectivo"][i]),
    currency,
    balance,
    opening: balance,
  }))
  const movements = Array.from({ length: 28 }, (_, i) => ({
    date: date(i),
    account: "0",
    id: String(i),
    amount: i % 6 ? 1200 + Math.floor(1100 * Math.cos(i)) : 20500,
    ...(i % 4 === 2
      ? { action: "income", name: pick("Invoice", "Factura") }
      : {
          action: "expense",
          category: ["food", "housing", "transport"][i % 3],
          name: pick(["Groceries", "Rent", "Bus"], ["Compras", "Alquiler", "Colectivo"])[i % 3],
        }),
  }))
  for (const m of movements) accounts[0].balance += m.action === "income" ? m.amount : -m.amount
  const progress = { last: 0, read: [], saved: [], review: [] }
  const cards = require(`../messages/learn-${lang}.json`)
    .slice(0, 12)
    .map(([topic, question, answer, example]) => ({ topic, question, answer, example }))
  await page.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname
    const cover = path.match(/^\/api\/media\/protocols\/([a-z0-9-]+)$/)
    if (cover) return r.fulfill({ path: `public/protocols/images/readers/${cover[1]}.webp` })
    const data = {
      "/api/auth/verify": { valid: true },
      "/api/v1/connections": { connections },
      "/api/v1/auth/permissions": { permissions },
      "/api/agent/status": { available: false, configured: false },
      "/api/storage": {
        habits: welcome ? [] : habits,
        completions: welcome ? [] : completions,
        profile: { name: "Alex" },
        todos,
        projects,
        calendarEvents,
        preferences: { notifications: false, morningDashboard: morning, habitsLayout: "day" },
        lastBackupAt: date(0) + "T10:00:00Z",
        onboarding: { completed: !welcome, currentStep: 1 },
      },
      "/api/learn": {
        daily: { date: date(0), cards, ...progress },
        decks: { current: "2", 1: progress, 2: progress },
      },
      "/api/ledger": { accounts, movements, schedules: [] },
    }
    if (path === "/api/ledger/rates")
      return r.fulfill({
        json: { date: date(0), coinbaseAt: date(0) + "T11:30:00Z", perUSD: { USD: 1, ARS: 1500, BTC: 0.000012 } },
      })
    return r.fulfill({ json: r.request().method() === "GET" ? (data[path] ?? {}) : { success: true } })
  })
  const btn = (name) => page.getByRole("button", { name, exact: true }).first(),
    dialog = page.getByRole("dialog").last()
  const go = async (view = "habits") => {
    await page.goto(origin + "/tracker/" + view)
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" })
  }
  const snap = async (key, el = page) => {
    await page.evaluate(() => document.fonts.ready)
    await page.mouse.move(1, 1)
    await page.waitForTimeout(450)
    const image = await el.screenshot({ animations: "disabled" })
    if (!es && ["tracker-week", "matrix", "ledger", "learn"].includes(key)) {
      const capture = ["ledger", "learn"].includes(key) ? await dialog.screenshot({ animations: "disabled" }) : image
      await sharp(capture)
        .resize({ width: 1800, withoutEnlargement: true })
        .png()
        .toFile(`docs/images/${key.replace("tracker-", "")}.png`)
    }
    const out = await sharp(image)
      .resize(key.startsWith("mobile-") ? 780 : 1600)
      .webp({ quality: 88 })
      .toFile(`public/screenshots/${lang}/${key}.webp`)
    console.log(lang, key, out.width, out.height)
  }
  try {
    await page.goto(origin + (es ? "/es" : "/"))
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" })
    await page.locator("h1").first().waitFor()
    await page.waitForTimeout(1200)
    await snap("landing")
    await go()
    await btn(app.onboardingFlow.buildTitle).waitFor()
    await snap("welcome")
    await page.setViewportSize(mobile)
    await snap("mobile-welcome")
    await btn(app.onboardingFlow.buildTitle).click()
    await dialog.waitFor()
    await snap("mobile-create-habit")
    await page.setViewportSize(desktop)
    await snap("create-habit")
    welcome = false
    await go("catalog")
    await page.locator('img[src^="/api/media/protocols/"]').first().waitFor()
    await page.waitForFunction(() =>
      [...document.querySelectorAll('img[src^="/api/media/protocols/"]')]
        .filter((img) => img.getBoundingClientRect().top < innerHeight)
        .every((img) => img.naturalWidth > 0),
    )
    await snap("protocol-catalog")
    const openAssistants = async () => {
      await go()
      await btn(app.accountHeader.accountLabel.replace("{name}", "Alex")).click()
      await page.getByRole("menuitem", { name: app.accountHeader.assistants }).click()
      await dialog.getByText(app.assistantAccessSection.connectTitle, { exact: true }).waitFor()
    }
    await openAssistants()
    // The setup component derives the connector address from the local dev server.
    await dialog.getByText(`${origin}/mcp`, { exact: true }).evaluate((el) => {
      el.textContent = "https://liberture.com/mcp"
    })
    await snap("connect-assistant")
    connections = ["ChatGPT", "Claude"].map((name) => ({
      id: name,
      name,
      createdAt,
      lastUsedAt: date(0) + "T11:15:00Z",
      tools: { syncedAt: createdAt, upToDate: true },
    }))
    await openAssistants()
    await dialog.locator("#scope-read").waitFor()
    await dialog
      .getByText(app.assistantAccessSection.permissionsTitle, { exact: true })
      .evaluate((el) => el.scrollIntoView({ block: "center" }))
    await snap("assistant-permissions")
    connections = []
    morning = true
    await go()
    await btn(app.morningDashboard.expand).waitFor()
    await snap("morning")
    await page.setViewportSize(mobile)
    await snap("mobile-morning")
    await btn(app.morningDashboard.expand).click()
    await dialog.waitFor()
    await snap("mobile-briefing")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "hidden" })
    for (const [view, key] of [
      ["todos", "todos"],
      ["stats", "statistics"],
      ["calendar", "calendar"],
    ]) {
      await go(view)
      await page
        .getByText(view === "todos" ? todos[0].title : habits[0].name, { exact: false })
        .first()
        .waitFor({ timeout: 3500 })
        .catch(() => {})
      assert.equal(await btn(app.morningDashboard.expand).count(), 0)
      assert.equal(await btn(app.morningDashboard.startDay).count(), 0)
      await snap("mobile-" + key)
      await page.setViewportSize(desktop)
      await snap(key)
      await page.setViewportSize(mobile)
    }
    morning = false
    await page.setViewportSize(desktop)
    await go()
    await btn(ui.ledger.title).waitFor()
    await snap("tracker-today")
    await page.setViewportSize(mobile)
    await snap("mobile-today")
    await page.setViewportSize(desktop)
    for (const [tab, key] of [
      [pick("Week", "Semana"), "tracker-week"],
      [pick("Matrix", "Matriz"), "matrix"],
    ]) {
      await page.getByRole("tab", { name: tab, exact: true }).click()
      await snap(key)
      if (key === "tracker-week") {
        await page.setViewportSize(mobile)
        await snap("mobile-week")
        await page.setViewportSize(desktop)
      }
    }
    await btn(ui.ledger.title).click()
    await btn(ui.ledger.allAccounts).waitFor()
    await snap("ledger-account")
    await btn(ui.ledger.allAccounts).click()
    await dialog
      .getByText(/Coinbase|Daily ·|Diaria ·/)
      .first()
      .waitFor()
    await snap("ledger")
    await page.setViewportSize(mobile)
    await snap("mobile-ledger")
    await page.keyboard.press("Escape")
    await page.setViewportSize(desktop)
    await btn(ui.learn.title).click()
    await btn(reader.reveal).waitFor()
    await snap("learn")
    await btn(reader.reveal).click()
    await snap("learn-answer")
    await page.setViewportSize(mobile)
    await snap("mobile-learn")
  } catch (e) {
    console.error(lang, (await page.locator("body").innerText()).slice(-450))
    throw e
  } finally {
    await page.close()
  }
}
;(async () => {
  const browser = await chromium.launch({ channel: "chrome" })
  try {
    for (const lang of ["en", "es"]) {
      if (!process.argv.includes("--cards-only")) await capture(browser, lang)
      await shareCards(browser, lang)
    }
  } finally {
    await browser.close()
  }
})()
