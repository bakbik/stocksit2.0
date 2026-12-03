// The screening process from "פעולות בגיליון מניות היתר בכל הרבעונים.xlsx" (reference_data/),
// as code. One algorithm per reporting quarter; each stock runs the one for its latest report.
//
// Steps 1–5, the same after every quarter:
//   1. P/E between 2 and 40
//   2. equity / total assets > 20%  (latest quarter)
//   3. profit implied by the price = market cap / P/E
//   4. net profit of the last 4 quarters
//   5. |(4) / (3) − 1| < 5%
//   → stocks meeting 1, 2 and 5 are the group to work on ("עוברת סינון")
//
// After Q1 (not relevant to half-yearly reporters):
//   6. last year's net profit vs the year before            ★
//   7. expected revenue = Q1 revenue × 4
//   8. (7) vs last year's revenue                            ★
//   9. expected profit  = Q1 net profit × 4
//  10. (9) vs last year's net profit                         ★
//  11. Q1 net profit vs Q1 net profit last year              ★
//   buy when all four ★ are positive.
//
// After Q2:
//   6. expected revenue = (Q1 + Q2 revenue) × 2
//   7. (6) vs last year's revenue                            ★
//   8. expected profit  = (Q1 + Q2 net profit) × 2
//   9. (8) vs last year's net profit                         ★
//  10. potential = (8) / (3) − 1                             ★  → sort by this
//   buy when 7, 9 and 10 are positive.
//
// After Q3:
//   6. expected revenue = (Q1 + Q2 + Q3 revenue) / 3 × 4
//   7. (6) vs last year's revenue                            ★
//   8. expected profit  = (Q1 + Q2 + Q3 net profit) / 3 × 4
//   9. (8) vs last year's net profit                         ★
//  10. potential = (8) / (3) − 1                             ★  → sort by this
//   buy when 7, 9 and 10 are positive.
//
// After Q4 (annual report):
//   6. this year's revenue vs last year's                    ★
//   7. this year's net profit vs last year's                 ★
//   8. Q4 vs Q3 net profit, this year                        ★
//   9. Q4 net profit vs Q4 last year                         ★
//   buy when all four ★ are positive.
//
// Growth is (current − base) / |base|. That equals the sheet's "current / base − 1"
// whenever the base is positive, and keeps the sign meaningful when the base is a loss.
import type { FinancialPeriod, StockData } from './types'

export const PE_MIN = 2
export const PE_MAX = 40
export const EQUITY_RATIO_MIN = 0.2
export const GAP_MAX = 0.05

export type Mode = 'q1' | 'q2' | 'q3' | 'q4'

export interface ScreenResult {
  mode: Mode | null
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

  prevYearProfitGrowth: number | null // q1: last year vs the year before
  expectedRevenue: number | null // q1–q3: annualised ; q4: the year's actual
  revenueGrowth: number | null
  expectedProfit: number | null
  profitGrowth: number | null
  q1VsLastQ1: number | null // q1 only
  potential: number | null // q2, q3 only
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
const allPositive = (xs: (number | null)[]) => xs.every((v) => v != null && v > 0)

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
    prevYearProfitGrowth: null,
    expectedRevenue: null,
    revenueGrowth: null,
    expectedProfit: null,
    profitGrowth: null,
    q1VsLastQ1: null,
    potential: null,
    q4VsQ3: null,
    q4VsLastQ4: null,
    buy: false,
  }
  if (!latest || !lp || lp.kind !== 'Q') return r
  const { year: Y, q: n } = lp
  r.mode = `q${n}` as Mode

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
  const revSoFar = sum(thisYear.map((p) => p?.revenue ?? null))
  const profitSoFar = sum(thisYear.map((p) => p?.netProfit ?? null))
  const prevRevenue = yr(Y - 1)?.revenue ?? null
  const prevProfit = yr(Y - 1)?.netProfit ?? null

  if (n === 1) {
    r.prevYearProfitGrowth = growth(prevProfit, yr(Y - 2)?.netProfit ?? null) // 6
    r.expectedRevenue = revSoFar == null ? null : revSoFar * 4 // 7
    r.revenueGrowth = growth(r.expectedRevenue, prevRevenue) // 8
    r.expectedProfit = profitSoFar == null ? null : profitSoFar * 4 // 9
    r.profitGrowth = growth(r.expectedProfit, prevProfit) // 10
    r.q1VsLastQ1 = growth(q(1, Y)?.netProfit ?? null, q(1, Y - 1)?.netProfit ?? null) // 11
    r.buy = r.passes && allPositive([r.prevYearProfitGrowth, r.revenueGrowth, r.profitGrowth, r.q1VsLastQ1])
  } else if (n === 2 || n === 3) {
    // Q2: sum × 2 ; Q3: sum / 3 × 4 — both are "this year so far, annualised"
    r.expectedRevenue = revSoFar == null ? null : n === 2 ? revSoFar * 2 : (revSoFar / 3) * 4 // 6
    r.revenueGrowth = growth(r.expectedRevenue, prevRevenue) // 7
    r.expectedProfit = profitSoFar == null ? null : n === 2 ? profitSoFar * 2 : (profitSoFar / 3) * 4 // 8
    r.profitGrowth = growth(r.expectedProfit, prevProfit) // 9
    r.potential = r.expectedProfit != null && r.impliedProfit ? r.expectedProfit / r.impliedProfit - 1 : null // 10
    r.buy = r.passes && allPositive([r.revenueGrowth, r.profitGrowth, r.potential])
  } else {
    // the year's totals: prefer the annual report, else the 4 quarters
    r.expectedRevenue = yr(Y)?.revenue ?? revSoFar
    r.expectedProfit = yr(Y)?.netProfit ?? profitSoFar
    r.revenueGrowth = growth(r.expectedRevenue, prevRevenue) // 6
    r.profitGrowth = growth(r.expectedProfit, prevProfit) // 7
    r.q4VsQ3 = growth(q(4, Y)?.netProfit ?? null, q(3, Y)?.netProfit ?? null) // 8
    r.q4VsLastQ4 = growth(q(4, Y)?.netProfit ?? null, q(4, Y - 1)?.netProfit ?? null) // 9
    r.buy = r.passes && allPositive([r.revenueGrowth, r.profitGrowth, r.q4VsQ3, r.q4VsLastQ4])
  }
  return r
}

export interface ScreenedStock {
  stock: StockData
  result: ScreenResult
}

/**
 * Buy first, then passing stocks, then the rest. Within each group: by potential (step 10 after
 * Q2 and Q3, as the sheet says); stocks without potential (after Q1 or Q4) by their profit change.
 */
export function screenAll(stocks: StockData[]): ScreenedStock[] {
  const rank = (r: ScreenResult) => (r.buy ? 0 : r.passes ? 1 : 2)
  const key = (r: ScreenResult) => r.potential ?? r.profitGrowth ?? -Infinity
  return stocks
    .map((stock) => ({ stock, result: screenStock(stock) }))
    .sort((a, b) => rank(a.result) - rank(b.result) || key(b.result) - key(a.result))
}
