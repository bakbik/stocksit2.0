// Bizportal scraper for the Yeter index (מדד יתר).
// Plain HTTP, no browser: every page we need is server-rendered, and the yearly
// reports come from the same AJAX endpoint the "שנתיים" button calls.
import * as cheerio from 'cheerio'
import type { FinancialPeriod, StockData } from './types'

const BASE = 'https://www.bizportal.co.il/'
export const INDEX_URL = BASE + 'capitalmarket/indices/indexcomposition/161' // madad yeter
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36'

const NUM_QUARTERS = 5
const NUM_YEARS = 2

export async function fetchPage(url: string, cookie?: string, tries = 3): Promise<{ text: string; cookie: string }> {
  let lastErr: unknown
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const headers: Record<string, string> = { 'User-Agent': UA, 'Accept-Language': 'he,en;q=0.8' }
      if (cookie) headers.Cookie = cookie
      const res = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(30_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      const setCookie = res.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ')
      return { text: await res.text(), cookie: setCookie }
    } catch (e) {
      lastErr = e
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
    }
  }
  throw lastErr
}

export const fetchText = async (url: string, cookie?: string) => (await fetchPage(url, cookie)).text

/** "1,234.5" -> 1234.5 ; "--", "", "הפסד" -> null */
export function toNumber(text: string | undefined | null): number | null {
  if (text == null) return null
  const n = parseFloat(text.replace(/,/g, '').replace('%', '').trim())
  return Number.isFinite(n) ? n : null
}

export interface IndexEntry {
  id: number
  name: string
  url: string
  price: number | null
  changePct: number | null
  marketCap: number | null // thousands ₪
  turnover: number | null // the day's turnover, thousands ₪
}

export function parseIndex(html: string): IndexEntry[] {
  const $ = cheerio.load(html)
  const out: IndexEntry[] = []
  $('#tbl_indices_composition tbody tr').each((_, tr) => {
    const id = $(tr).attr('id') ?? ''
    if (!id.startsWith('tr_')) return // skip header / spacer rows
    const tds = $(tr).children('td')
    const link = tds.eq(0).find('a').first()
    out.push({
      id: parseInt(id.split('_')[1], 10),
      name: link.text().trim(),
      url: new URL(link.attr('href') ?? '', BASE).toString(),
      price: toNumber(tds.eq(2).text()),
      changePct: toNumber(tds.eq(3).text()),
      marketCap: toNumber(tds.eq(6).text()),
      turnover: toNumber(tds.eq(4).text()),
    })
  })
  return out
}

const LABELS = { assets: 'סך מאזן', equity: 'הון עצמי', revenue: 'הכנסות', netProfit: 'רווח נקי' } as const

/** Same logic as create_report in the Python scripts: read the P&L and balance tables. */
export function parseReportTables(html: string, count: number): FinancialPeriod[] {
  const $ = cheerio.load(html)
  const pnl = $('#profit-and-loss-report')
  const bal = $('#balance-report')
  if (!pnl.length || !bal.length) return []

  const headers = pnl
    .find('th')
    .map((_, th) => $(th).text().trim())
    .get()
    .slice(1) // first header is the label column

  const rowValues = (table: cheerio.Cheerio<any>, label: string): (number | null)[] => {
    let values: (number | null)[] = []
    table.find('tr').each((_, tr) => {
      const tds = $(tr).children('td')
      if (tds.length && tds.eq(0).find('label').text().trim() === label) {
        // .toArray() first: cheerio's own .map() drops null results and would shift columns
        values = tds
          .slice(1)
          .toArray()
          .map((td) => toNumber($(td).text()))
      }
    })
    return values
  }

  const assets = rowValues(bal, LABELS.assets)
  const equity = rowValues(bal, LABELS.equity)
  const revenue = rowValues(pnl, LABELS.revenue)
  const netProfit = rowValues(pnl, LABELS.netProfit)

  return headers.slice(0, count).map((period, i) => ({
    period,
    totalAssets: assets[i] ?? null,
    equity: equity[i] ?? null,
    revenue: revenue[i] ?? null,
    netProfit: netProfit[i] ?? null,
  }))
}

export function parsePe(html: string): { raw: string | null; value: number | null } {
  const $ = cheerio.load(html)
  let raw: string | null = null
  $('ul.paper_statistics_row li').each((_, li) => {
    const label = $(li).find('label').text().replace(': ', '').trim()
    if (label === 'מכפיל רווח') raw = $(li).find('span').first().text().trim()
  })
  return { raw, value: toNumber(raw) }
}

export function parseReturns(html: string): StockData['returns'] {
  const $ = cheerio.load(html)
  const want: Record<string, keyof StockData['returns']> = { '3 חודשים': 'm3', '12 חודשים': 'm12', '3 שנים': 'y3' }
  const out: StockData['returns'] = { m3: null, m12: null, y3: null }
  $('div.tbl_performance_wrap1 tr, div.tbl_performance_wrap2 tr').each((_, tr) => {
    const tds = $(tr).children('td')
    const key = want[tds.eq(0).text().trim()]
    if (key) out[key] = toNumber(tds.eq(1).text())
  })
  return out
}

async function scrapeStock(entry: IndexEntry): Promise<StockData> {
  const base: StockData = {
    ...entry,
    peRaw: null,
    pe: null,
    quarters: [],
    years: [],
    returns: { m3: null, m12: null, y3: null },
    error: null,
  }
  try {
    const ajax = (kind: string) =>
      `${BASE}ajax/biz_papers_helper.ashx?action=get_company_financial_report_graph_data_${kind}&paper_id=${entry.id}&period=1`
    const [general, reports, perf] = await Promise.all([
      fetchText(entry.url),
      fetchPage(entry.url.replace('generalview', 'reports')),
      fetchText(entry.url.replace('generalview', 'performance')),
    ])
    // the AJAX endpoint answers empty unless it gets the cookie set by a page view
    const [yPnl, yBal] = await Promise.all([
      fetchText(ajax('profit_and_loss'), reports.cookie),
      fetchText(ajax('balance'), reports.cookie),
    ])
    const pe = parsePe(general)
    const strip = (d: string) => (d.startsWith('~') ? d.slice(d.indexOf('^') + 1) : d) // "~headers^<html>"
    return {
      ...base,
      peRaw: pe.raw,
      pe: pe.value,
      quarters: parseReportTables(reports.text, NUM_QUARTERS),
      years: parseReportTables(strip(yPnl) + strip(yBal), NUM_YEARS),
      returns: parseReturns(perf),
    }
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : String(e) }
  }
}

async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
      }
    }),
  )
  return out
}

export async function scrapeYeter(opts: { concurrency?: number; limit?: number } = {}): Promise<StockData[]> {
  let entries = parseIndex(await fetchText(INDEX_URL))
  if (entries.length === 0) throw new Error('Yeter index table not found on Bizportal')
  if (opts.limit) entries = entries.slice(0, opts.limit)
  return pool(entries, opts.concurrency ?? 8, scrapeStock)
}
