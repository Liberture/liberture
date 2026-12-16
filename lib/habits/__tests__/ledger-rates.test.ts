import { afterEach, expect, it, vi } from "vitest"
import { ledgerRates } from "../api/ledger-rates"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it("rejects stale or invalid data, retries on the mirror and shares cached rates", async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-12-16T15:00:00Z"))
  const table = (date: string, btc: number) =>
    new Response(JSON.stringify({ date, usd: { usd: 1, ars: 1500, btc } }))
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(table("2026-12-01", 0.00002))
    .mockResolvedValueOnce(table("2026-12-16", 0))
    .mockRejectedValueOnce(Error("offline"))
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(table("2026-12-16", 0.00002))
  vi.stubGlobal("fetch", fetch)
  expect((await ledgerRates()).status).toBe(503)
  const responses = await Promise.all([ledgerRates(), ledgerRates()])
  expect(await responses[0].json()).toEqual({ date: "2026-12-16", perUSD: { ARS: 1500, USD: 1, BTC: 0.00002 } })
  expect((await ledgerRates()).status).toBe(200)
  expect(fetch).toHaveBeenCalledTimes(6)
  vi.advanceTimersByTime(61000)
  fetch.mockResolvedValueOnce(
    new Response(JSON.stringify({ data: { currency: "USD", rates: { USD: "1", BTC: "0.000021", ARS: "1510" } } })),
  )
  expect(await (await ledgerRates()).json()).toMatchObject({
    coinbaseAt: new Date().toISOString(),
    perUSD: { BTC: 0.000021, ARS: 1510 },
  })
})
