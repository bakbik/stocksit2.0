// Fill trading days no snapshot reached the site: fetch that day's closing prices of every
// held stock and both control funds from Bizportal's price history, and send them to
// /api/upload/backfill, which adds a chart mark and a journal entry for each day. Nothing is
// traded or reviewed for those days.
//
// Usage: npm run backfill -- 2026-12-08 2026-12-09 [--dry-run]
// Needs UPLOAD_SECRET in .env (the same value as in Vercel); SITE_URL overrides the site.
import { CONTROLS, type GapDay } from '../src/lib/experiment'
import { fetchCloses } from '../src/lib/quotes'

const SITE = (process.env.SITE_URL ?? 'https://stocks.ben-moshe.org').replace(/\/$/, '')
const SECRET = process.env.UPLOAD_SECRET
const DRY = process.argv.includes('--dry-run')
const dates = process.argv.slice(2).filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)).sort()

async function main() {
  if (dates.length === 0) throw new Error('give the dates to fill, e.g. 2026-12-08 2026-12-09')
  if (!SECRET && !DRY) throw new Error('UPLOAD_SECRET is missing from .env')
  const status = (await (await fetch(`${SITE}/api/upload/status`, { cache: 'no-store' })).json()) as { held: number[] }
  const funds = { sp500: CONTROLS.sp500.id, ta125: CONTROLS.ta125.id }
  const closes = await fetchCloses([...status.held, funds.sp500, funds.ta125], dates[0])

  const missing: string[] = []
  const need = (id: number, date: string) => {
    const p = closes[id]?.[date]
    if (p == null) missing.push(`${id} on ${date}`)
    return p ?? 0
  }
  const days: GapDay[] = dates.map((date) => ({
    date,
    prices: Object.fromEntries(status.held.map((id) => [String(id), need(id, date)])),
    sp500: need(funds.sp500, date),
    ta125: need(funds.ta125, date),
  }))
  for (const d of days) console.log(d.date, `S&P 500 ${d.sp500}, TA-125 ${d.ta125},`, Object.entries(d.prices).map(([id, p]) => `${id}:${p}`).join(' '))
  if (missing.length) throw new Error(`no closing price for ${missing.join(', ')}`)
  if (DRY) return console.log('dry run: nothing sent')

  const res = await fetch(`${SITE}/api/upload/backfill`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${SECRET}` },
    body: JSON.stringify({ days }),
  })
  console.log(`backfill: HTTP ${res.status} ${await res.text()}`)
  if (!res.ok) process.exitCode = 1
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
})
