// The screening process from "פעולות בגיליון מניות היתר" (reference_data/*.xlsx), as code.
//
// Screen (all quarters):
//   1. P/E between 2 and 40
//   2. equity / total assets > 20%  (latest quarter)
//   3. profit implied by the price = market cap / P/E
//   4. net profit of the last 4 quarters
//   5. |(4) / (3) − 1| < 5%
//
// Latest report is Q1–Q3 ("רבעון שלישי" sheet):
//   6. expected revenue  = this year's quarters, averaged × 4
//   7. revenue growth    = (6) vs last year's revenue
//   8. expected profit   = this year's quarterly net profit, averaged × 4
//   9. profit growth     = (8) vs last year's net profit
//  10. potential         = (8) / (3) − 1   → sort by this, high to low
//  buy when the screen passes and 7, 9, 10 are all positive.
//
// Latest report is Q4 ("רבעון רביעי" sheet):
//   6. revenue growth    = this year's revenue vs last year's
//   7. profit growth     = this year's net profit vs last year's
//   8. Q4 vs Q3          = net profit, Q4 vs Q3 of this year
//   9. Q4 vs Q4          = net profit, Q4 this year vs Q4 last year
//  buy when the screen passes and 6–9 are all positive.
//
// Growth is (current − base) / |base|. That equals the sheet's "current / base − 1"
// whenever the base is positive, and keeps the sign meaningful when the base is a loss.
import type { FinancialPeriod, StockData } from './types'

export const PE_MIN = 2
export const PE_MAX = 40
export const EQUITY_RATIO_MIN = 0.2
export const GAP_MAX = 0.05

export interface ScreenResult {
  mode: 'q1-3' | 'q4' | null
  latestPeriod: string | null
  year: number | null
  quarter: number | null

  peOk: boolean
  equityRatio: number | null
  equityOk: boolean
  impliedProfit: number | null // thousands ₪
  last4QProfit: number | null // thousands ₪
  gap: number | null // ratio, 0.03 = 3%
  gapOk: boolean
  passes: boolean // steps 1, 2 and 5

  expectedRevenue: number | null // q1-3: annualised ; q4: the year's actual
  revenueGrowth: number | null
  expectedProfit: number | null
  profitGrowth: number | null
  potential: number | null // q1-3 only
  q4VsQ3: number | null // q4 only
  q4VsLastQ4: number | null // q4 only

  buy: boolean
}

export function parsePeriod(p: string): { kind: 'Q' | 'Y'; q: number; year: number } | null {
  const m = /^(Q([1-4])|Y)\/(\d{4})$/.exec(p.trim())
  if (!m) return null
  return { kind: m[2] ? 'Q' : 'Y', q: m[2] ? parseInt(m[2], 10) : 0, year: parseInt(m[3], 10) }
}

export function growth(current: number | null, base: number | null): number | null {
  if (current == null || base == null || base === 0) return null
  return (current - base) / Math.abs(base)
}

const sum = (xs: (number | null)[]) => (xs.some((x) => x == null) ? null : (xs as number[]).reduce((a, b) => a + b, 0))

export function screenStock(s: StockData): ScreenResult {
  const byPeriod = new Map<string, FinancialPeriod>()
  for (const p of [...s.quarters, ...s.years]) byPeriod.set(p.period, p)
  const q = (n: number, y: number) => byPeriod.get(`Q${n}/${y}`)
  const yr = (y: number) => byPeriod.get(`Y/${y}`)

  const latest = s.quarters[0] ?? null
  const lp = latest ? parsePeriod(latest.period) : null
  const r: ScreenResult = {
    mode: null,
    latestPeriod: latest?.period ?? null,
    year: lp?.year ?? null,
    quarter: lp?.q ?? null,
    peOk: s.pe != null && s.pe >= PE_MIN && s.pe <= PE_MAX,
    equityRatio: null,
    equityOk: false,
    impliedProfit: null,
    last4QProfit: null,
    gap: null,
    gapOk: false,
    passes: false,
    expectedRevenue: null,
    revenueGrowth: null,
    expectedProfit: null,
    profitGrowth: null,
    potential: null,
    q4VsQ3: null,
    q4VsLastQ4: null,
    buy: false,
  }
  if (!latest || !lp || lp.kind !== 'Q') return r
  const { year: Y, q: n } = lp

  // 2. equity ratio, latest quarter
  if (latest.equity != null && latest.totalAssets) {
    r.equityRatio = latest.equity / latest.totalAssets
    r.equityOk = r.equityRatio > EQUITY_RATIO_MIN
  }

  // 3. implied profit
  if (s.pe && s.marketCap != null) r.impliedProfit = s.marketCap / s.pe

  // 4. last 4 consecutive quarters, ending at the latest one
  const last4: (number | null)[] = []
  for (let i = 0; i < 4; i++) {
    const k = n - i > 0 ? q(n - i, Y) : q(n - i + 4, Y - 1)
    last4.push(k?.netProfit ?? null)
  }
  r.last4QProfit = sum(last4)

  // 5. gap between 3 and 4
  if (r.last4QProfit != null && r.impliedProfit) {
    r.gap = r.last4QProfit / r.impliedProfit - 1
    r.gapOk = Math.abs(r.gap) < GAP_MAX
  }
  r.passes = r.peOk && r.equityOk && r.gapOk

  const thisYear = Array.from({ length: n }, (_, i) => q(i + 1, Y))
  const yRevenue = thisYear.map((p) => p?.revenue ?? null)
  const yProfit = thisYear.map((p) => p?.netProfit ?? null)
  const prevRevenue = yr(Y - 1)?.revenue ?? null
  const prevProfit = yr(Y - 1)?.netProfit ?? null

  if (n < 4) {
    r.mode = 'q1-3'
    const rs = sum(yRevenue)
    const ps = sum(yProfit)
    r.expectedRevenue = rs == null ? null : (rs / n) * 4
    r.expectedProfit = ps == null ? null : (ps / n) * 4
    r.revenueGrowth = growth(r.expectedRevenue, prevRevenue)
    r.profitGrowth = growth(r.expectedProfit, prevProfit)
    r.potential = r.expectedProfit != null && r.impliedProfit ? r.expectedProfit / r.impliedProfit - 1 : null
    r.buy =
      r.passes &&
      [r.revenueGrowth, r.profitGrowth, r.potential].every((v) => v != null && v > 0)
  } else {
    r.mode = 'q4'
    // the year's totals: prefer the annual report, else the 4 quarters
    r.expectedRevenue = yr(Y)?.revenue ?? sum(yRevenue)
    r.expectedProfit = yr(Y)?.netProfit ?? sum(yProfit)
    r.revenueGrowth = growth(r.expectedRevenue, prevRevenue)
    r.profitGrowth = growth(r.expectedProfit, prevProfit)
    r.q4VsQ3 = growth(q(4, Y)?.netProfit ?? null, q(3, Y)?.netProfit ?? null)
    r.q4VsLastQ4 = growth(q(4, Y)?.netProfit ?? null, q(4, Y - 1)?.netProfit ?? null)
    r.buy =
      r.passes &&
      [r.revenueGrowth, r.profitGrowth, r.q4VsQ3, r.q4VsLastQ4].every((v) => v != null && v > 0)
  }
  return r
}

export interface ScreenedStock {
  stock: StockData
  result: ScreenResult
}

/** Buy first, then passing stocks, then the rest; each group by potential (q1-3) or profit growth (q4). */
export function screenAll(stocks: StockData[]): ScreenedStock[] {
  const rank = (r: ScreenResult) => (r.buy ? 0 : r.passes ? 1 : 2)
  const key = (r: ScreenResult) => (r.mode === 'q4' ? r.profitGrowth : r.potential) ?? -Infinity
  return stocks
    .map((stock) => ({ stock, result: screenStock(stock) }))
    .sort((a, b) => rank(a.result) - rank(b.result) || key(b.result) - key(a.result))
}
