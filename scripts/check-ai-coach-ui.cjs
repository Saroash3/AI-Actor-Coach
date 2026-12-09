/**
 * Frontend + route check for the AI Coach page (uses your installed Google Chrome).
 *
 *   npm run test:coach-ui
 *   BASE_URL=http://localhost:3001 COACH_TEST_EMAIL=... COACH_TEST_PASSWORD=... npm run test:coach-ui
 *
 * Without COACH_TEST_EMAIL it signs up a throwaway student account (made-up @example.com email).
 * Step 5 intercepts the chat request and fails it on purpose (no AI call).
 * Step 6 sends two real messages (about 6 Gemini calls) to check streaming and the Stop button;
 * set SKIP_LIVE=1 to skip it.
 */
const { chromium } = require("playwright-core")

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "")
const results = []
const check = (name, ok, extra = "") => {
  results.push(ok)
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`)
}

;(async () => {
  const browser = await chromium.launch({ channel: "chrome" })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  const page = await ctx.newPage()
  const api = ctx.request

  try {
    // 1. Not logged in
    let r = await api.post(`${BASE}/api/coach/chat`, { data: { message: "hi" } })
    check("chat rejects unauthenticated request", r.status() === 401, `status ${r.status()}`)
    r = await api.get(`${BASE}/api/coach/history`)
    check("history rejects unauthenticated request", r.status() === 401, `status ${r.status()}`)

    // 2. Log in (or create a throwaway account)
    let email = process.env.COACH_TEST_EMAIL
    let password = process.env.COACH_TEST_PASSWORD
    if (!email) {
      email = `coach-check-${Date.now()}@example.com`
      password = `Check-${Date.now()}`
      await api.post(`${BASE}/api/auth/signup`, { data: { name: "Coach Check", email, password, role: "student" } })
    }
    r = await api.post(`${BASE}/api/auth/login`, { data: { email, password } })
    check("test account can log in", r.ok(), `status ${r.status()}`)

    // 3. Input limits (rejected before any AI call)
    r = await api.post(`${BASE}/api/coach/chat`, { data: { message: "   " } })
    check("empty message rejected", r.status() === 400, `status ${r.status()}`)
    r = await api.post(`${BASE}/api/coach/chat`, { data: { message: "a".repeat(1001) } })
    check("message over 1000 characters rejected", r.status() === 400, `status ${r.status()}`)

    // 4. Page content
    await page.goto(`${BASE}/ai-coach`, { waitUntil: "networkidle", timeout: 180_000 })
    const opening = page.getByTestId("coach-opening")
    await opening.waitFor({ timeout: 30_000 })
    check("opening message shown", (await opening.textContent()).startsWith("Hi, I'm your ActorPro AI Coach."))
    await page.getByRole("button", { name: "How can I improve?" }).waitFor({ timeout: 30_000 }).catch(() => {})
    const quick = ["How did I do in my last session?", "How can I improve?", "Motivate me", "What should I practice next and where am I headed?"]
    let visible = 0
    for (const q of quick) if (await page.getByRole("button", { name: q }).isVisible().catch(() => false)) visible++
    check("four quick-action buttons shown", visible === 4, `${visible}/4 (hidden if this account already has chat history)`)
    check("footer note shown", await page.getByText("AI Coach only answers acting-related questions. Feedback is based on your session data.").isVisible())
    check("AI Coach nav item with AI badge", await page.locator('aside a[href="/ai-coach"]', { hasText: "AI" }).isVisible())

    // 5. API error is handled gracefully (no AI call: request is intercepted)
    await page.route("**/api/coach/chat", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "The AI Coach is temporarily unavailable. Please try again shortly." }) }),
    )
    await page.getByLabel("Message the AI Coach").fill("How can I improve my pacing?")
    await page.getByLabel("Message the AI Coach").press("Enter")
    const alert = page.getByRole("alert").filter({ hasText: "temporarily unavailable" })
    await alert.waitFor({ timeout: 15_000 }).catch(() => {})
    check("API error shown to the user", await alert.isVisible())
    check("'Try again' offered after an error", await page.getByRole("button", { name: "Try again" }).isVisible())
    check("input usable again after an error", await page.getByLabel("Message the AI Coach").isEnabled())

    // 6. Real streamed reply: text must grow in several visible steps before it finishes
    if (process.env.SKIP_LIVE !== "1") {
      await page.unroute("**/api/coach/chat")
      const box = page.getByLabel("Message the AI Coach")
      // record every change of the streaming bubble's text until streaming ends
      await page.evaluate(() => {
        const w = window
        w.__updates = []
        w.__streamDone = false
        let seen = false
        new MutationObserver(() => {
          const el = document.querySelector('[data-testid="coach-reply"][data-streaming="true"]')
          if (el) {
            seen = true
            const t = el.textContent || ""
            if (t && t !== w.__updates[w.__updates.length - 1]) w.__updates.push(t)
          } else if (seen) w.__streamDone = true
        }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
      })
      const t0 = Date.now()
      await box.fill("How can I calm my nerves before an audition?")
      await box.press("Enter")
      check("Stop button shown while the reply streams", await page.getByRole("button", { name: "Stop" }).isVisible())
      check("message box disabled while streaming", await box.isDisabled())
      // wait for streamed text, or stop early if the page shows an error
      await page.locator('[data-testid="coach-reply"][data-streaming="true"], [data-testid="coach-error"]').first().waitFor({ timeout: 60_000 }).catch(() => {})
      const firstTextMs = Date.now() - t0
      await page.waitForFunction(() => window.__streamDone || document.querySelector('[data-testid="coach-error"]'), null, { timeout: 90_000 }).catch(() => {})
      const updates = await page.evaluate(() => window.__updates.length)
      const coachError = async () => ((await page.getByTestId("coach-error").count()) ? await page.getByTestId("coach-error").textContent() : "")
      if (await coachError()) console.log(`      (the page shows an error: ${await coachError()})`)
      const reply = (await page.getByTestId("coach-reply").last().textContent({ timeout: 2000 }).catch(() => "")) || ""
      check("reply text appears progressively", updates > 1, `${updates} visible updates, first text after ${firstTextMs} ms, total ${Date.now() - t0} ms`)
      check("finished reply shown", reply.split(/\s+/).length > 20, `${reply.split(/\s+/).length} words`)
      check("message box usable again after the reply", await box.isEnabled())

      // Stop keeps the text received so far: the browser clicks Stop the moment the first text appears
      await page.evaluate(() => {
        const w = window
        w.__stoppedAt = null
        const obs = new MutationObserver(() => {
          const el = document.querySelector('[data-testid="coach-reply"][data-streaming="true"]')
          const btn = document.querySelector('button[aria-label="Stop"]')
          if (el && btn && (el.textContent || "").length > 0) {
            w.__stoppedAt = el.textContent.length
            obs.disconnect()
            btn.click()
          }
        })
        obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
      })
      await box.fill("Give me a detailed weekly practice plan for voice and emotion work")
      await box.press("Enter")
      const streaming = page.locator('[data-testid="coach-reply"][data-streaming="true"]')
      await page.waitForFunction(() => window.__stoppedAt !== null || document.querySelector('[data-testid="coach-error"]'), null, { timeout: 60_000 }).catch(() => {})
      const stoppedMidStream = await page.evaluate(() => window.__stoppedAt)
      if (await coachError()) console.log(`      (the page shows an error: ${await coachError()})`)
      await page.waitForTimeout(1500)
      const kept = (await page.getByTestId("coach-reply").last().textContent({ timeout: 2000 }).catch(() => "")) || ""
      check(
        "Stop ends streaming and keeps the partial text",
        stoppedMidStream !== null && (await streaming.count()) === 0 && kept.length > 0 && kept.length <= stoppedMidStream + 200,
        `stopped at ${stoppedMidStream} characters, ${kept.length} kept`,
      )
      check("message box usable after Stop", await box.isEnabled())
      // the server saves what was produced before the disconnect (it may have sent a little more)
      await page.waitForTimeout(2000)
      const hist = await (await page.request.get(`${BASE}/api/coach/history`)).json()
      const lastSaved = hist.messages?.filter((m) => m.role === "assistant").at(-1)?.content || ""
      const norm = (t) => t.replace(/[*\s]/g, "")
      check("stopped reply saved to chat history", lastSaved.length > 0 && norm(lastSaved).startsWith(norm(kept).slice(0, 40)), `${lastSaved.length} characters saved`)
    }
  } catch (e) {
    check("unexpected error", false, e.message.split("\n")[0])
  } finally {
    await browser.close()
  }

  const failed = results.filter((ok) => !ok).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  process.exit(failed ? 1 : 0)
})()
