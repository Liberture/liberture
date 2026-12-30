// Optional browser check. All tracker API calls use fixtures; see docs/operations/google-calendar-audit.md.
const { chromium } = require("playwright-core")
const assert = require("node:assert/strict")

const origin = `http://127.0.0.1:${Number(process.env.PORT || 3000)}`
const zone = "America/Argentina/Buenos_Aires"
const at = time => `2026-12-30T${time}:00.000Z`
const connectionId = "9e04153d-3844-4c5d-bf21-58478f61451e"
const appointment = {
  id: "googleid1", etag: '"12"', title: "Project review", startsAt: at("15:00"), endsAt: at("15:30"),
  free: false, allDay: false, readOnly: false,
}

async function fixture(page) {
  const initial = { status: "disconnected", syncEnabled: true, busy: [], events: [] }
  const storage = {
    profile: { name: "Alex" }, habits: [], completions: [], todos: [], projects: [], calendarEvents: [],
    preferences: { notifications: false, morningDashboard: false, habitsLayout: "day", timeZone: zone },
    lastBackupAt: at("11:00"), onboarding: { completed: true, currentStep: 1 },
  }
  const mock = { board: initial, writes: [], saves: [], conflict: false }
  await page.addInitScript(() => {
    localStorage.setItem("cookie-consent", "{}")
    localStorage.setItem("habit-tracker-auth-type", "api-key")
    localStorage.setItem("habit-tracker-api-key", "ht_" + "0".repeat(64))
  })
  await page.route("**/api/**", route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const json = value => route.fulfill({ json: value })
    if (path === "/api/google-calendar" || path === "/api/google-calendar/events") {
      assert(request.headers().authorization?.startsWith("Bearer ht_"))
      if (request.method() === "GET") return json(mock.board)
      const body = request.postDataJSON()
      mock.writes.push(body)
      if (body.action === "connect") {
        mock.mode = body.mode
        return json({ url: `${origin}/tracker/calendar?google=finish` })
      }
      if (body.action === "finish") {
        mock.board = { ...initial, mode: mock.mode, status: "connected", connectionId }
        if (mock.mode === "existing") mock.board.choices = [{ id: "team", name: "Team", primary: true }]
        return json({})
      }
      assert.equal(body.connectionId, connectionId)
      if (body.action === "disconnect") mock.board = initial
      if (body.action === "select") {
        assert.equal(body.calendarId, mock.mode === "existing" ? "team" : undefined)
        mock.board.target = { connectionId, name: body.calendarId ? "Team" : "Liberture" }
        mock.board.events = [
          { ...appointment },
          { ...appointment, id: "second", title: "Recurring", startsAt: at("18:00"), endsAt: at("19:00"), readOnly: true },
        ]
      }
      if (path.endsWith("/events")) {
        if (mock.conflict) return route.fulfill({ status: 409, body: "" })
        mock.board.events = mock.board.events.filter(event => event.id !== body.id)
        if (body.action !== "delete") {
          const { title, start, end } = body.draft
          mock.board.events.push({ ...appointment, id: body.id || body.requestId, title, startsAt: start, endsAt: end })
        }
        return route.fulfill({ status: 204, body: "" })
      }
      return json({})
    }
    if (path === "/api/storage/events") return route.fulfill({ status: 204, body: "" })
    if (path === "/api/storage" && request.method() === "POST") {
      mock.saves.push(request.postDataJSON())
      Object.assign(storage, mock.saves.at(-1))
      return json({ success: true, data: storage })
    }
    const data = {
      "/api/auth/verify": { valid: true }, "/api/storage": storage, "/api/v1/connections": { connections: [] },
      "/api/agent/status": { configured: false, available: false },
      "/api/tracker/pomodoro": { today: { count: 0, minutes: 0 }, session: null, remainingMs: 0, serverTime: Date.now() },
    }
    return json(data[path] ?? {})
  })
  return mock
}

async function check(browser, lang, width) {
  const page = await browser.newPage({
    viewport: { width, height: width > 800 ? 940 : 780 }, locale: lang, timezoneId: zone, serviceWorkers: "block",
  })
  const { calendarView: t, common } = require(`../messages/${lang}.json`).habits.app
  const { planner: g } = require(`../messages/ui/${lang}.json`)
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  page.on("dialog", dialog => dialog.accept())
  page.setDefaultTimeout(45000)
  await page.clock.install({ time: new Date(at("14:30")) })
  await page.context().addCookies([{ name: "lang", value: lang, url: origin }])
  const mock = await fixture(page)
  const dialog = page.getByRole("dialog").last()
  const button = (name, root = page) => root.getByRole("button", { name, exact: true }).first()
  const click = name => button(name, dialog).click()
  const edit = title => button(t.editEvent.replace("{title}", title))
  const title = dialog.getByPlaceholder(t.eventTitlePlaceholder)
  const select = dialog.getByRole("combobox")
  const connect = async mode => {
    await button(g.google).click()
    if (mock.board.status === "connected") await click(g.disconnect)
    await dialog.getByText(g.chooseMode).waitFor()
    assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await dialog.getByText(g.modes[mode]).click()
    await Promise.all([
      page.waitForResponse(response => {
        const request = response.request()
        return new URL(response.url()).pathname === "/api/google-calendar" &&
          request.method() === "POST" && request.postDataJSON().action === "finish"
      }),
      click(g.connect),
    ])
    assert.equal(mock.mode, mode)
  }

  await page.goto(`${origin}/tracker/calendar`)
  await connect("existing")
  await select.waitFor()
  assert(await button(g.startSync, dialog).isDisabled())
  await select.click()
  await page.getByRole("option", { name: /Team/ }).click()
  await click(g.startSync)
  await edit(appointment.title).waitFor()
  await page.locator(".lb-calendar").waitFor()
  // The connect button leaves the pointer on top of the mobile success toast,
  // which pauses its timeout. Move away and bring the agenda above the fixed nav.
  await page.mouse.move(1, 1)
  await page.clock.fastForward(6000)
  await button("Recurring").evaluate(el => el.scrollIntoView({ block: "center" }))
  await button("Recurring").click()
  await dialog.getByText(g.googleReadOnly).waitFor()
  assert.equal(await dialog.locator("input").count(), 0)
  await click(common.close)
  await edit(appointment.title).click()
  assert.equal(await dialog.locator("textarea").count(), 0)
  await title.fill("Review updated")
  await click(t.saveEvent)
  await edit("Review updated").waitFor()
  const update = mock.writes.at(-1)
  assert.equal(update.action, "update")
  assert.equal(update.etag, appointment.etag)
  assert.equal(update.draft.start, appointment.startsAt)

  const recurring = mock.board.events.find(event => event.readOnly)
  recurring.title = "Updated in Google"
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await button(recurring.title).waitFor()
  recurring.title = "Updated again"
  await page.clock.fastForward(61000)
  await button(recurring.title).waitFor()
  await edit("Review updated").click()
  await click(t.deleteEvent)
  await dialog.getByText(g.googleDelete.replace("{title}", "Review updated").replace("{name}", "Team")).waitFor()
  await click(common.delete)
  await edit("Review updated").waitFor({ state: "hidden" })
  assert.equal(mock.writes.at(-1).action, "delete")

  await button(t.addAria).click()
  assert((await select.innerText()).includes("Team"))
  await title.fill("New event")
  await click(t.create)
  await edit("New event").waitFor()
  assert.equal(mock.writes.at(-1).action, "create")
  assert.deepEqual(Object.keys(mock.writes.at(-1).draft).sort(), ["end", "location", "start", "title"])
  await edit("New event").click()
  mock.conflict = true
  await title.fill("Concurrent change")
  await click(t.saveEvent)
  await page.getByText(g.googleConflict).first().waitFor()
  assert(await dialog.isVisible())
  mock.conflict = false
  await click(t.cancel)

  await button(t.addAria).click()
  await select.click()
  await page.getByRole("option", { name: g.libertureOnly }).click()
  await title.fill("Local only")
  await click(t.moreOptions)
  await dialog.locator("textarea").waitFor()
  const saved = page.waitForResponse(r => new URL(r.url()).pathname === "/api/storage" && r.request().method() === "POST")
  await click(t.addEventTitle)
  await edit("Local only").waitFor()
  await page.clock.fastForward(3000)
  await saved
  assert.match(JSON.stringify(mock.saves), /Local only/)
  assert.doesNotMatch(JSON.stringify(mock.saves), /googleid1|Project review|Updated again|New event|Concurrent change/)

  await connect("dedicated")
  await click(g.createAndSync)
  await edit(appointment.title).waitFor()
  assert.equal(mock.mode, "dedicated")
  await connect("busy")
  await dialog.getByText(g.connected).waitFor()
  assert.equal(mock.mode, "busy")
  assert.equal(await edit(appointment.title).count(), 0)
  assert.deepEqual(errors, [])
  await page.close()
  console.log(`Google Calendar UI passed: ${lang}, ${width}px`)
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome" })
  try {
    for (const [lang, width] of [["en", 1430], ["es", 360], ["es", 1350], ["en", 320]]) await check(browser, lang, width)
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
