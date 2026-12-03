import { test } from 'node:test'
import assert from 'node:assert/strict'
import { screenStock, growth } from './screen'
import type { FinancialPeriod, StockData } from './types'

const P = (period: string, totalAssets: number | null, equity: number | null, revenue: number | null, netProfit: number | null): FinancialPeriod =>
  ({ period, totalAssets, equity, revenue, netProfit })

const stock = (o: Partial<StockData>): StockData => ({
  id: 1, name: 't', url: '', price: 100, changePct: 0, marketCap: null, peRaw: null, pe: null,
  quarters: [], years: [], returns: { m3: null, m12: null, y3: null }, error: null, ...o,
})

const close = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 1e-9, `${a} != ${b}`)

// Row 3 of sheet "29.11.25 (2)" in פעולות בגיליון מניות היתר ברבעון שלישי.xlsx (ג'נריישן קפיטל),
// checked against the sheet's own formulas F, AI..AP.
test('matches the Q3 Excel sheet formulas', () => {
  const s = stock({
    marketCap: 1836339, pe: 14.13, peRaw: '14.13',
    quarters: [
      P('Q3/2025', 4427802, 2307300, 97536, 42725),
      P('Q2/2025', 4384453, 2277797, 137454, 76993),
      P('Q1/2025', 4275726, 2214876, 66203, 30573),
      P('Q4/2024', 4240213, 2198386, 1614, -20292),
      P('Q3/2024', 4232142, 2195826, 107074, 54333),
    ],
    years: [P('Y/2024', 4240213, 2198386, 244287, 90112), P('Y/2023', 4052839, 2082728, 482217, 277202)],
  })
  const r = screenStock(s)
  const implied = 1836339 / 14.13 // AI = D/E
  const last4 = 42725 + 76993 + 30573 - 20292 // AJ = R+V+Z+AD
  const expRev = ((66203 + 137454 + 97536) / 3) * 4 // AL
  const expProfit = ((30573 + 76993 + 42725) / 3) * 4 // AN
  assert.equal(r.mode, 'q3')
  close(r.equityRatio, 2307300 / 4427802) // F = P/O
  close(r.impliedProfit, implied)
  close(r.last4QProfit, last4)
  close(r.gap, last4 / implied - 1) // AK
  close(r.expectedRevenue, expRev)
  close(r.revenueGrowth, expRev / 244287 - 1) // AM
  close(r.expectedProfit, expProfit)
  close(r.profitGrowth, expProfit / 90112 - 1) // AO
  close(r.potential, expProfit / implied - 1) // AP
  assert.equal(r.peOk, true)
  assert.equal(r.equityOk, true)
  // AK ≈ +0.1% → passes; AM, AO, AP all positive → the sheet marks it "לקנות"
  assert.equal(r.passes, true)
  assert.equal(r.buy, true)
})

test('P/E outside 2..40 fails the screen', () => {
  for (const pe of [1.9, 40.1, null]) {
    const r = screenStock(stock({ pe, marketCap: 1000, quarters: [P('Q1/2026', 100, 50, 10, 10)] }))
    assert.equal(r.peOk, false)
    assert.equal(r.passes, false)
  }
})

test('missing quarter in the last 4 leaves last4QProfit empty', () => {
  const r = screenStock(stock({
    pe: 10, marketCap: 1000,
    quarters: [P('Q3/2026', 100, 50, 1, 1), P('Q2/2026', 100, 50, 1, 1), P('Q1/2026', 100, 50, 1, 1), P('Q2/2025', 100, 50, 1, 1)],
  }))
  assert.equal(r.last4QProfit, null)
  assert.equal(r.passes, false)
})

// "פעולות בגיליון מניות היתר ברבעון ראשון": steps 6–11, buy when 6, 8, 10, 11 are all positive
test('Q1 algorithm: last-year growth, Q1×4 vs last year, Q1 vs Q1 last year; no potential', () => {
  const base = {
    pe: 10, marketCap: 4400,
    quarters: [
      P('Q1/2026', 1000, 500, 300, 120), P('Q4/2025', 1000, 500, 250, 110), P('Q3/2025', 1000, 500, 250, 100),
      P('Q2/2025', 1000, 500, 250, 100), P('Q1/2025', 1000, 500, 240, 90),
    ],
    years: [P('Y/2025', 1000, 500, 1000, 400), P('Y/2024', 1000, 500, 900, 350)],
  }
  const r = screenStock(stock(base))
  assert.equal(r.mode, 'q1')
  close(r.last4QProfit, 120 + 110 + 100 + 100) // step 4
  close(r.prevYearProfitGrowth, 400 / 350 - 1) // step 6
  close(r.expectedRevenue, 300 * 4) // step 7
  close(r.revenueGrowth, 1200 / 1000 - 1) // step 8
  close(r.expectedProfit, 120 * 4) // step 9
  close(r.profitGrowth, 480 / 400 - 1) // step 10
  close(r.q1VsLastQ1, 120 / 90 - 1) // step 11
  assert.equal(r.potential, null)
  assert.equal(r.passes, true)
  assert.equal(r.buy, true)

  // last year shrank vs the year before → step 6 negative → no buy, even with everything else positive
  const shrank = screenStock(stock({ ...base, years: [P('Y/2025', 1000, 500, 1000, 400), P('Y/2024', 1000, 500, 900, 450)] }))
  assert.ok(shrank.prevYearProfitGrowth! < 0)
  assert.equal(shrank.buy, false)

  // Q1 weaker than Q1 last year → step 11 negative → no buy
  const weakQ1 = screenStock(stock({ ...base, quarters: base.quarters.map((p) => (p.period === 'Q1/2025' ? { ...p, netProfit: 130 } : p)) }))
  assert.ok(weakQ1.q1VsLastQ1! < 0)
  assert.equal(weakQ1.buy, false)
})

// "פעולות בגיליון מניות היתר ברבעון שני": two quarters × 2, potential, buy on 7, 9, 10
test('Q2 algorithm: (Q1+Q2)×2 vs last year, potential', () => {
  const r = screenStock(stock({
    pe: 10, marketCap: 4000,
    quarters: [
      P('Q2/2026', 1000, 500, 300, 110), P('Q1/2026', 1000, 500, 280, 100), P('Q4/2025', 1000, 500, 250, 95),
      P('Q3/2025', 1000, 500, 250, 95), P('Q2/2025', 1000, 500, 240, 90),
    ],
    years: [P('Y/2025', 1000, 500, 1000, 380)],
  }))
  assert.equal(r.mode, 'q2')
  close(r.expectedRevenue, (300 + 280) * 2) // step 6
  close(r.revenueGrowth, 1160 / 1000 - 1) // step 7
  close(r.expectedProfit, (110 + 100) * 2) // step 8
  close(r.profitGrowth, 420 / 380 - 1) // step 9
  close(r.potential, 420 / (4000 / 10) - 1) // step 10
  assert.equal(r.q1VsLastQ1, null)
  assert.equal(r.buy, true)
})

test('Q4 mode uses the four Q4 checks', () => {
  const r = screenStock(stock({
    pe: 10, marketCap: 4000,
    quarters: [
      P('Q4/2026', 1000, 500, 300, 120), P('Q3/2026', 1000, 500, 250, 100), P('Q2/2026', 1000, 500, 250, 90),
      P('Q1/2026', 1000, 500, 250, 90), P('Q4/2025', 1000, 500, 200, 80),
    ],
    years: [P('Y/2025', 1000, 500, 900, 300)],
  }))
  assert.equal(r.mode, 'q4')
  close(r.last4QProfit, 400)
  close(r.gap, 400 / 400 - 1)
  close(r.revenueGrowth, 1050 / 900 - 1)
  close(r.profitGrowth, 400 / 300 - 1)
  close(r.q4VsQ3, 120 / 100 - 1)
  close(r.q4VsLastQ4, 120 / 80 - 1)
  assert.equal(r.potential, null)
  assert.equal(r.buy, true)
})

test('growth from a loss keeps a meaningful sign', () => {
  close(growth(50, -100), 1.5) // loss of 100 → profit of 50 is an improvement
  close(growth(-150, -100), -0.5)
  close(growth(120, 100), 0.2) // same as current / base − 1 for a positive base
  assert.equal(growth(10, 0), null)
})
