// Market data the experiment needs beyond the Yeter snapshot, all from Bizportal:
// the closing price of the two funds the control groups hold, and the dividend table
// of every stock in the portfolio.
import * as cheerio from 'cheerio'
import { fetchText, toNumber } from './bizportal'
import { CONTROLS, type CorporateEvent, type Market } from './experiment'

const BASE = 'https://www.bizportal.co.il/'
export const fundUrl = (id: number) => `${BASE}tradedfund/quote/generalview/${id}`
/** A stock's dividends page sits beside its overview page, whatever sector path that is under. */
export const dividendsUrl = (stockUrl: string) => stockUrl.replace('generalview', 'dividends')

/** A traded fund's last price in agorot: the figure beside its name. */
export function parseFundPrice(html: string): number | null {
  const $ = cheerio.load(html)
  const v = toNumber($('.paper_h1').first().parent().find('.num').first().text())
  return v != null && v > 0 ? v : null
}

/** "24/11/2026" → "2026-11-24" */
function isoDate(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim())
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

/** Rows of a stock's "דיבידנדים" page: event, payment per share (agorot), payment date, ex-date, tax %. */
export function parseEvents(html: string): CorporateEvent[] {
  const $ = cheerio.load(html)
  const out: CorporateEvent[] = []
  $('table.biz_tbl tr').each((_, tr) => {
    const td = $(tr)
      .children('td')
      .toArray()
      .map((c) => $(c).text().trim())
    if (td.length < 5) return
    const exDate = isoDate(td[4])
    if (!exDate) return
    const perShare = toNumber(td[2])
    out.push({
      kind: td[1] === 'דיבידנד' && perShare != null ? 'dividend' : 'other',
      label: td[1],
      exDate,
      payDate: isoDate(td[3]),
      perShare,
      taxPct: toNumber(td[5]),
    })
  })
  return out
}

const quiet = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null)

export async function fetchMarket(holdings: { id: number; url: string }[]): Promise<Market> {
  const [sp500, ta125, ...tables] = await Promise.all([
    quiet(fetchText(fundUrl(CONTROLS.sp500.id)).then(parseFundPrice)),
    quiet(fetchText(fundUrl(CONTROLS.ta125.id)).then(parseFundPrice)),
    ...holdings.map((h) => quiet(fetchText(dividendsUrl(h.url)).then(parseEvents))),
  ])
  const events: Market['events'] = {}
  holdings.forEach((h, i) => {
    const t = tables[i]
    if (t) events[h.id] = t
  })
  return { sp500, ta125, events }
}
