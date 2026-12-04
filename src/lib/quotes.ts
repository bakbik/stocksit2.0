// Index levels for the experiment's control groups.
// S&P 500 and TA-125 come from Bizportal's index pages (the same source as the stocks);
// the dollar from the Bank of Israel's representative rate, which has three decimals
// where Bizportal's forex page shows two.
import * as cheerio from 'cheerio'
import { fetchText, toNumber } from './bizportal'
import type { Quotes } from './experiment'

const INDEX = 'https://www.bizportal.co.il/capitalmarket/indices/generalview/'
export const SP500_URL = INDEX + '11111026'
export const TA125_URL = INDEX + '33333333'
const USD_BIZPORTAL = 'https://www.bizportal.co.il/forex/quote/generalview/20001' // representative rate, 2 decimals
const USD_BOI = 'https://boi.org.il/PublicApi/GetExchangeRate?key=USD'

/** The headline figure of a Bizportal index or forex page. */
export function parseLevel(html: string): number | null {
  const v = toNumber(cheerio.load(html)('.paper_rate').first().text())
  return v != null && v > 0 ? v : null
}

const quiet = <T>(p: Promise<T | null>): Promise<T | null> => p.catch(() => null)

async function usd(): Promise<number | null> {
  const boi = await quiet(
    (async () => {
      const res = await fetch(USD_BOI, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
      if (!res.ok) return null
      const rate = (await res.json())?.currentExchangeRate
      return typeof rate === 'number' && rate > 0 ? rate : null
    })(),
  )
  return boi ?? quiet(fetchText(USD_BIZPORTAL).then(parseLevel))
}

export async function fetchQuotes(): Promise<Quotes> {
  const [sp500, ta125, usdIls] = await Promise.all([
    quiet(fetchText(SP500_URL).then(parseLevel)),
    quiet(fetchText(TA125_URL).then(parseLevel)),
    usd(),
  ])
  return { sp500, usdIls, ta125 }
}
