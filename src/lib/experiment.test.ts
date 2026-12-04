import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RULES, afterClose, israelDate, portfolioValue, controlValues, step, type Experiment, type Quotes } from './experiment'
import { screenStock } from './screen'
import type { FinancialPeriod, Snapshot, StockData } from './types'

const P = (period: string, revenue: number, netProfit: number): FinancialPeriod => ({ period, totalAssets: 1000, equity: 500, revenue, netProfit })

/** A Q3 stock whose screen gives exactly this potential (negative = not a buy). */
function mk(id: number, potential: number, price = 1000, over: Partial<StockData> = {}): StockData {
  const q4 = 400 / (1 + potential) - 300 // makes last-4-quarters profit equal the implied profit
  return {
    id, name: `s${id}`, url: '', price, changePct: 0, pe: 10, peRaw: '10', marketCap: (300 + q4) * 10,
    quarters: [P('Q3/2026', 100, 100), P('Q2/2026', 100, 100), P('Q1/2026', 100, 100), P('Q4/2025', 100, q4), P('Q3/2025', 100, 50)],
    years: [P('Y/2025', 300, 200)],
    returns: { m3: null, m12: null, y3: null }, error: null, ...over,
  }
}

const FRI = '2026-12-04T20:00:00.000Z' // 22:00 in Israel, after the close
const SAT = '2026-12-05T20:00:00.000Z'
const MON_NOON = '2026-12-07T10:00:00.000Z'
const MON = '2026-12-07T20:00:00.000Z'
const TUE = '2026-12-08T20:00:00.000Z'
const WED = '2026-12-09T20:00:00.000Z'
const THU = '2026-12-10T20:00:00.000Z'

const Q: Quotes = { sp500: 7000, usdIls: 3.3, ta125: 4000 }
const snap = (takenAt: string, stocks: StockData[]): Snapshot => ({ takenAt, stocks })
const near = (a: number, b: number, eps = 0.02) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`)

// 12 buys: s1 has the highest potential (60%), s12 the lowest (5%)
const base = () => Array.from({ length: 12 }, (_, i) => mk(i + 1, 0.6 - i * 0.05))
const start = () => step(null, snap(FRI, base()), Q).exp!
/** Started, plus one quiet Monday: by Tuesday every stock on the list has been there 3 reviews. */
const settled = () => step(start(), snap(MON, base()), Q).exp!
const ids = (e: Experiment) => e.holdings.map((h) => h.id).sort((a, b) => a - b)

test('the helper builds stocks with the potential it was asked for', () => {
  const r = screenStock(mk(1, 0.3))
  assert.equal(r.buy, true)
  near(r.potential!, 0.3, 1e-9)
  assert.equal(screenStock(mk(2, -0.1)).buy, false)
})

test('Israel dates and the closing bell', () => {
  assert.equal(israelDate('2026-12-04T22:30:00.000Z'), '2026-12-05')
  assert.equal(afterClose(FRI), true)
  assert.equal(afterClose('2026-12-04T11:00:00.000Z'), false) // Friday 13:00
  assert.equal(afterClose(SAT), false)
  assert.equal(afterClose('2026-12-06T20:00:00.000Z'), false) // Sunday: no trading
  assert.equal(afterClose(MON_NOON), false)
  assert.equal(afterClose(MON), true)
})

test('start: top 10 of the buy list, equal money, all three groups at exactly the initial sum', () => {
  const { exp, action } = step(null, snap(FRI, base()), Q)
  const e = exp!
  assert.equal(action, 'started')
  assert.deepEqual(ids(e), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  for (const h of e.holdings) near(h.cost, 1000, 1e-6)
  near(e.cash, 0, 1e-6)
  const net = RULES.initial
  near(portfolioValue(e), net)
  near(controlValues(e).sp500, net)
  near(controlValues(e).ta125, net)
  assert.equal(e.trades.length, 10)
  assert.equal(e.journal.length, 1)
  assert.equal(e.journal[0].kind, 'start')
  assert.deepEqual(e.marks.map((m) => m.date), ['2026-12-04'])
})

test('no start without index quotes or without a buy list', () => {
  assert.equal(step(null, snap(FRI, base()), { ...Q, usdIls: null }).action, 'waiting')
  assert.equal(step(null, snap(FRI, [mk(1, -0.2)]), Q).action, 'waiting')
})

test('before the close and on weekends: prices are marked, nothing is decided', () => {
  const e0 = start()
  const stocks = base().map((s) => ({ ...s, price: 1100 })) // +10% everywhere
  for (const at of [SAT, MON_NOON]) {
    const { exp, action } = step(e0, snap(at, stocks), Q)
    assert.equal(action, 'marked')
    assert.equal(exp!.journal.length, 1)
    assert.equal(exp!.trades.length, 10)
    near(exp!.marks.at(-1)!.portfolio, RULES.initial * 1.1)
  }
})

test('one review per day', () => {
  const a = step(start(), snap(MON, base()), Q)
  assert.equal(a.action, 'reviewed')
  const b = step(a.exp, snap('2026-12-07T21:00:00.000Z', base()), Q)
  assert.equal(b.action, 'marked')
  assert.equal(b.exp!.journal.length, 2)
  assert.equal(b.exp!.marks.length, 2)
})

test('a quiet day says so, and names the next candidate', () => {
  const e = step(settled(), snap(TUE, base()), Q).exp!
  const entry = e.journal.at(-1)!
  assert.match(entry.headline, /אין פעולות/)
  assert.equal(e.trades.length, 10)
  assert.ok(entry.lines.some((l) => l.tone === 'note' && l.text.includes('s11')))
})

test('off the buy list three reviews in a row: sold, and the cash goes to the next on the list', () => {
  // s10 drops to a negative potential; s11 and s12 stay too close for a swap
  const day = () => base().map((s) => (s.id === 10 ? mk(10, -0.05, 1200) : s))
  let e = step(start(), snap(MON, day()), Q).exp!
  assert.equal(e.holdings.find((h) => h.id === 10)!.offDays, 1)
  assert.ok(e.journal.at(-1)!.lines.some((l) => l.tone === 'watch' && l.id === 10))
  e = step(e, snap(TUE, day()), Q).exp!
  assert.equal(e.holdings.find((h) => h.id === 10)!.offDays, 2)
  e = step(e, snap(WED, day()), Q).exp!
  assert.deepEqual(ids(e), [1, 2, 3, 4, 5, 6, 7, 8, 9, 11])
  const sale = e.trades.find((t) => t.side === 'sell')!
  assert.equal(sale.id, 10)
  near(sale.profit!, 200 - 1.2, 0.01) // +20% on ₪1,000, less the 0.1% selling commission
  near(e.cash, 0, 1e-6)
  assert.match(e.journal.at(-1)!.headline, /נמכרו: s10 · נקנו: s11/)
})

test('back on the list before the third review: the count starts over', () => {
  const off = () => base().map((s) => (s.id === 10 ? mk(10, -0.05) : s))
  let e = step(start(), snap(MON, off()), Q).exp!
  e = step(e, snap(TUE, off()), Q).exp!
  e = step(e, snap(WED, base()), Q).exp!
  assert.equal(e.holdings.find((h) => h.id === 10)!.offDays, 0)
  e = step(e, snap(THU, off()), Q).exp!
  assert.equal(e.holdings.find((h) => h.id === 10)!.offDays, 1)
  assert.equal(e.trades.length, 10)
})

test('swap: realised potential makes room for a stock with 15 points more', () => {
  // s1 ran up: potential left 2%. s11 offers 20% → gap 18 points → swap
  const stocks = base().map((s) => (s.id === 1 ? mk(1, 0.02, 1500) : s.id === 11 ? mk(11, 0.2) : s))
  const e = step(settled(), snap(TUE, stocks), Q).exp!
  assert.deepEqual(ids(e), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  const [sale, purchase] = e.trades.slice(-2)
  assert.equal(sale.side, 'sell')
  assert.equal(sale.id, 1)
  assert.equal(purchase.id, 11)
  near(e.holdings.find((h) => h.id === 11)!.cost, sale.amount - sale.fee, 0.01)
})

test('no swap under 15 points, and at most one swap a day', () => {
  const close = base().map((s) => (s.id === 1 ? mk(1, 0.02) : s.id === 11 ? mk(11, 0.16) : s))
  assert.equal(step(settled(), snap(TUE, close), Q).exp!.trades.length, 10)

  const two = base().map((s) => (s.id === 1 ? mk(1, 0.01) : s.id === 2 ? mk(2, 0.02) : s.id === 11 ? mk(11, 0.4) : s.id === 12 ? mk(12, 0.39) : s))
  const e = step(settled(), snap(TUE, two), Q).exp!
  assert.equal(e.trades.length, 12)
  assert.deepEqual(ids(e), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
})

test('a stock new to the buy list waits three reviews before it can be bought', () => {
  // s13 shows up on Monday with a potential far above the weakest holding
  const withNew = () => [...base(), mk(13, 0.9)]
  let e = step(start(), snap(MON, withNew()), Q).exp!
  assert.equal(e.trades.length, 10)
  assert.ok(e.journal.at(-1)!.lines.some((l) => l.id === 13 && l.text.includes('בדיקה 1 מתוך 3')))
  e = step(e, snap(TUE, withNew()), Q).exp!
  assert.equal(e.trades.length, 10)
  e = step(e, snap(WED, withNew()), Q).exp!
  assert.deepEqual(ids(e), [1, 2, 3, 4, 5, 6, 7, 8, 9, 13]) // s10, the weakest, made room

  // a stock that drops off the list for a day starts its count again
  let f = step(start(), snap(MON, withNew()), Q).exp!
  f = step(f, snap(TUE, base()), Q).exp!
  f = step(f, snap(WED, withNew()), Q).exp!
  assert.equal(f.streak[13], 1)
  assert.equal(f.trades.length, 10)
})

test('a holding with no data today keeps its last price and gets no decision', () => {
  const stocks = base().map((s) => (s.id === 3 ? { ...s, price: null, error: 'HTTP 500' } : s))
  const e = step(start(), snap(MON, stocks), Q).exp!
  const h = e.holdings.find((x) => x.id === 3)!
  assert.equal(h.lastPrice, 1000)
  assert.equal(h.offDays, 0)
  assert.ok(e.journal.at(-1)!.lines.some((l) => l.id === 3 && l.tone === 'note'))
})

test('a new report is noted, and the holding is judged by it', () => {
  const next = (s: StockData): StockData => ({ ...s, quarters: [P('Q4/2026', 100, 100), ...s.quarters.slice(0, 4)], years: [P('Y/2026', 400, 400), P('Y/2025', 300, 200)] })
  const stocks = base().map((s) => (s.id === 2 ? next(s) : s))
  const e = step(start(), snap(MON, stocks), Q).exp!
  const h = e.holdings.find((x) => x.id === 2)!
  assert.equal(h.period, 'Q4/2026')
  assert.ok(e.journal.at(-1)!.lines.some((l) => l.id === 2 && l.text.includes('דוח חדש (Q4/2026)')))
})

test('controls follow their index; a failed quote keeps the last level', () => {
  const e0 = start()
  const net = RULES.initial
  const up = step(e0, snap(MON, base()), { sp500: 7700, usdIls: 3.3, ta125: 3600 }).exp!
  near(up.marks.at(-1)!.sp500, net * 1.1)
  near(up.marks.at(-1)!.ta125, net * 0.9)
  const fx = step(up, snap(TUE, base()), { sp500: null, usdIls: 3.63, ta125: null }).exp!
  near(fx.marks.at(-1)!.sp500, net * 1.1 * 1.1)
  near(fx.marks.at(-1)!.ta125, net * 0.9)
})

test('step does not mutate the state it was given', () => {
  const e0 = start()
  const copy = structuredClone(e0)
  step(e0, snap(MON, base().map((s) => ({ ...s, price: 900 }))), Q)
  assert.deepEqual(e0, copy)
})
