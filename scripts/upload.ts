// The daily refresh, run on the owner's PC: scrape the Yeter index and the experiment's market
// data from Bizportal, and upload them to the site (/api/upload). Since 8.12.2026 Bizportal
// blocks cloud networks, so the site can no longer scrape for itself.
//
// Runs from the Windows scheduled task "Stocksit daily upload" (scripts/daily-upload.cmd) at
// 22:00, and as soon as the PC is back if it was off then. Before the Tel Aviv open and at
// weekends Bizportal still shows the last close, so such a run is dated to that close (22:00
// Israel time on the last trading day), and skipped when the site already has it.
//
// The upload also carries the official closing prices of the last day the site has a mark for,
// from Bizportal's price history (which gets a day only the next day); the site corrects that
// day's chart point if the evening price differed (verifyCloses).
//
// Usage: npm run upload [-- --dry-run]
// Needs UPLOAD_SECRET in .env (the same value as in Vercel); SITE_URL overrides the site.
import { scrapeYeter } from '../src/lib/bizportal'
import { CONTROLS, type GapDay } from '../src/lib/experiment'
import { fetchCloses, fetchMarket } from '../src/lib/quotes'

const SITE = (process.env.SITE_URL ?? 'https://stocks.ben-moshe.org').replace(/\/$/, '')
const SECRET = process.env.UPLOAD_SECRET
const DRY = process.argv.includes('--dry-run')
const OPEN = 9 * 60 + 45 // minutes after midnight, Israel time: before this, Bizportal shows yesterday's close

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a)

function israel(at: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(at)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, weekday: get('weekday'), minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10) }
}

/** 22:00 Israel time on this date, as an ISO timestamp (winter UTC+2, summer UTC+3). */
function at22(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  for (const utcHour of [20, 19]) {
    const t = new Date(Date.UTC(y, m - 1, d, utcHour))
    if (israel(t).minutes === 22 * 60) return t.toISOString()
  }
  throw new Error(`cannot place 22:00 Israel time on ${date}`)
}

/** The last Monday–Friday strictly before this date. */
function previousTradingDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  do t.setUTCDate(t.getUTCDate() - 1)
  while (t.getUTCDay() === 0 || t.getUTCDay() === 6)
  return t.toISOString().slice(0, 10)
}

/** The official closes of the site's last marked day, if that day is before this snapshot's and the history has it. Never throws. */
async function officialCloses(lastMark: string | null, held: number[], today: string): Promise<GapDay | null> {
  if (!lastMark || lastMark >= today) return null
  try {
    const funds = { sp500: CONTROLS.sp500.id, ta125: CONTROLS.ta125.id }
    const closes = await fetchCloses([...held, funds.sp500, funds.ta125], lastMark)
    const prices = Object.fromEntries(held.flatMap((id) => (closes[id]?.[lastMark] ? [[String(id), closes[id][lastMark]]] : [])))
    const day: GapDay = { date: lastMark, prices, sp500: closes[funds.sp500]?.[lastMark] ?? 0, ta125: closes[funds.ta125]?.[lastMark] ?? 0 }
    log(`official closes of ${lastMark}: ${Object.keys(prices).length}/${held.length} stocks, S&P 500 ${day.sp500 || 'missing'}, TA-125 ${day.ta125 || 'missing'}`)
    return Object.keys(prices).length || day.sp500 || day.ta125 ? day : null
  } catch (e) {
    log(`official closes of ${lastMark}: failed (${e instanceof Error ? e.message : e}); uploading without them`)
    return null
  }
}

async function main() {
  if (!SECRET && !DRY) throw new Error('UPLOAD_SECRET is missing from .env')
  const status = (await (await fetch(`${SITE}/api/upload/status`, { cache: 'no-store' })).json()) as { lastSnapshot: string | null; held: number[]; lastMark?: string | null }
  log(`site: last snapshot ${status.lastSnapshot ?? 'none'}, ${status.held.length} stocks held`)

  const now = new Date()
  const il = israel(now)
  let takenAt = now.toISOString()
  if (il.weekday === 'Sat' || il.weekday === 'Sun' || il.minutes < OPEN) {
    const day = previousTradingDay(il.date)
    const close = at22(day)
    if (status.lastSnapshot && Date.parse(status.lastSnapshot) >= Date.parse(close)) {
      log(`nothing new: the site already has the close of ${day}`)
      return
    }
    takenAt = close
    log(`before the open: dating this snapshot to the close of ${day} (${close})`)
  }

  const t0 = Date.now()
  const stocks = await scrapeYeter({ concurrency: 8 })
  const failed = stocks.filter((s) => s.error)
  log(`scraped ${stocks.length} stocks in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${failed.length} failed`)
  for (const s of failed.slice(0, 10)) log(`  failed ${s.id} ${s.name}: ${s.error}`)

  const urls = new Map(stocks.map((s) => [s.id, s.url]))
  const market = await fetchMarket(status.held.flatMap((id) => (urls.has(id) ? [{ id, url: urls.get(id)! }] : [])))
  log(`funds: S&P 500 ${market.sp500 ?? 'missing'}, TA-125 ${market.ta125 ?? 'missing'}; dividend tables for ${Object.keys(market.events).length}/${status.held.length} holdings`)

  const closes = await officialCloses(status.lastMark ?? null, status.held, israel(new Date(takenAt)).date)

  if (DRY) return log('dry run: not uploading')
  const res = await fetch(`${SITE}/api/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SECRET}` },
    body: JSON.stringify({ snapshot: { takenAt, stocks }, market, ...(closes ? { closes } : {}) }),
  })
  const body = await res.text()
  log(`upload: HTTP ${res.status} ${body.slice(0, 600)}`)
  if (!res.ok) process.exitCode = 1
}

main()
  .catch((e) => {
    log('failed:', e instanceof Error ? e.stack ?? e.message : e)
    process.exitCode = 1
  })
  .finally(() => setTimeout(() => process.exit(process.exitCode ?? 0), 100))
