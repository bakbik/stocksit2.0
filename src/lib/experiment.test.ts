import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  RULES, afterClose, allocate, backfill, commission, verifyCloses, controlValue, fillOpeningSameDay, israelDate, maxUnits, portfolioValue, potentialWeights, sizeOrders, step,
  type CorporateEvent, type Experiment, type Market,
} from './experiment'
import { screenStock } from './screen'
import type { FinancialPeriod, Snapshot, StockData } from './types'

const P = (period: string, revenue: number, netProfit: number): FinancialPeriod => ({ period, totalAssets: 1000, equity: 500, revenue, netProfit })

/** A Q3 stock whose screen gives exactly this potential (negative = not a buy). Price in agorot. */
function mk(id: number, potential: number, price = 1000, over: Partial<StockData> = {}): StockData {
  const q4 = 400 / (1 + potential) - 300 // makes last-4-quarters profit equal the implied profit
  return {
    id, name: `s${id}`, url: '', price, changePct: 0, pe: 10, peRaw: '10', marketCap: (300 + q4) * 10, turnover: 1000,
    quarters: [P('Q3/2026', 100, 100), P('Q2/2026', 100, 100), P('Q1/2026', 100, 100), P('Q4/2025', 100, q4), P('Q3/2025', 100, 50)],
    years: [P('Y/2025', 300, 200)],
    returns: { m3: null, m12: null, y3: null }, error: null, ...over,
  }
}

// 20:00 UTC is 22:00 in Israel, after the close
const DAYS = ['2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']
const at = (d: number) => `${DAYS[d]}T20:00:00.000Z`
const SAT = '2026-12-05T20:00:00.000Z'
const MON_NOON = '2026-12-07T10:00:00.000Z'

/** Fund prices drift a little every day, so a trading day never looks like a holiday. */
const market = (d: number, events: Record<string, CorporateEvent[]> = {}): Market => ({ sp500: 26000 + d * 10, ta125: 4000 + d, events })
const snap = (takenAt: string, stocks: StockData[]): Snapshot => ({ takenAt, stocks })
const near = (a: number, b: number, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`)

// 12 buys: s1 has the highest potential (60%), s12 the lowest (5%)
const base = () => Array.from({ length: 12 }, (_, i) => mk(i + 1, 0.6 - i * 0.05))
const change = (stocks: StockData[], id: number, to: StockData) => stocks.map((s) => (s.id === id ? to : s))
const start = () => step(null, snap(at(0), base()), market(0)).exp
/** Run consecutive days from `e`; `stocksOn(d)` gives that day's stocks. */
function run(e: Experiment, from: number, to: number, stocksOn: (d: number) => StockData[] = base, events: Record<string, CorporateEvent[]> = {}) {
  for (let d = from; d <= to; d++) e = step(e, snap(at(d), stocksOn(d)), market(d, events)).exp
  return e
}
const ids = (e: Experiment) => e.holdings.map((h) => h.id).sort((a, b) => a - b)
const last = (e: Experiment) => e.journal.at(-1)!

test('the helper builds stocks with the potential it was asked for', () => {
  const r = screenStock(mk(1, 0.3))
  assert.equal(r.buy, true)
  near(r.potential!, 0.3, 1e-9)
  assert.equal(screenStock(mk(2, -0.1)).buy, false)
})

test('Israel dates and the closing bell', () => {
  assert.equal(israelDate('2026-12-04T22:30:00.000Z'), '2026-12-05')
  assert.equal(afterClose(at(0)), true)
  assert.equal(afterClose('2026-12-04T11:00:00.000Z'), false) // Friday 13:00
  assert.equal(afterClose(SAT), false)
  assert.equal(afterClose('2026-12-06T20:00:00.000Z'), false) // Sunday: no trading
  assert.equal(afterClose(MON_NOON), false)
  assert.equal(afterClose(at(1)), true)
})

test('commission has a floor, and shares come whole', () => {
  assert.equal(commission(1000), 5)
  assert.equal(commission(10_000), 10)
  assert.equal(maxUnits(1000, 100), 9) // 10 shares would cost 1,000 + 5
  assert.equal(maxUnits(1000, 99.5), 10) // 995 + 5
  assert.equal(maxUnits(50, 100), 0)
})

test('allocate: equal shares first, then the leftover to the smallest positions, never over budget', () => {
  const prices = [340.2, 248.6, 63.42, 26.89, 7.31, 7.515, 3.812, 1.973, 1.433, 238.8]
  const units = allocate(10_000, prices)
  const spent = units.reduce((sum, u, i) => sum + u * prices[i] + commission(u * prices[i]), 0)
  assert.ok(units.every((u) => Number.isInteger(u) && u > 0))
  assert.ok(spent <= 10_000)
  assert.ok(10_000 - spent < 1.433 + 0.01, `left ${10_000 - spent}`) // not even the cheapest share fits
  const amounts = units.map((u, i) => u * prices[i])
  assert.ok(Math.max(...amounts) - Math.min(...amounts) < 340.2 + 1, 'positions differ by less than the dearest share')
})

test('start: nothing is bought yet. Orders wait for the next trading day', () => {
  const { exp: e, action } = step(null, snap(at(0), base()), market(0))
  assert.equal(action, 'started')
  assert.equal(e.holdings.length, 0)
  assert.deepEqual(e.orders.map((o) => o.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.equal(e.cash, RULES.initial)
  // every order names its share count and what it may spend; together they fit in the cash
  for (const o of e.orders) {
    assert.ok(Number.isInteger(o.units) && o.units! >= 99, String(o.units))
    assert.equal(o.planPrice, 1000)
    assert.ok(o.budget! >= o.units! * 10 + 5)
  }
  assert.ok(e.orders.reduce((sum, o) => sum + o.budget!, 0) <= RULES.initial + 0.01)
  assert.ok(e.journal[0].lines.some((l) => l.id === 1 && l.text.includes('פקודת קנייה ל-') && l.text.includes('מניות')))
  assert.deepEqual(e.marks, [{ date: DAYS[0], portfolio: 10_000, sp500: 10_000, ta125: 10_000, weighted: 10_000 }])
  assert.equal(e.journal[0].kind, 'start')
})

test('orders fill at the next close, at that day\'s prices, in whole shares, with commission', () => {
  const monday = base().map((s) => ({ ...s, price: 1100 })) // everything closed 10% higher than when we decided
  const ordered = start().orders
  const e = step(start(), snap(at(1), monday), market(1)).exp
  assert.deepEqual(ids(e), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.equal(e.orders.length, 0)
  for (const h of e.holdings) {
    assert.equal(h.buyPrice, 1100)
    assert.equal(h.buyDate, DAYS[1])
    assert.ok(Number.isInteger(h.units))
    near(h.cost, h.units * 11 + 5)
    // dearer than planned: fewer shares than ordered, so the order stays inside its budget
    const o = ordered.find((k) => k.id === h.id)!
    assert.ok(h.units < o.units! && h.cost <= o.budget!)
    assert.equal(h.units, maxUnits(o.budget!, 11))
  }
  assert.ok(last(e).lines.some((l) => l.tone === 'buy' && l.text.includes('הוזמנו')))
  near(e.totals.fees, 50)
  assert.ok(e.cash >= 0 && e.cash < 10 * 11 + 1)
  near(portfolioValue(e), 10_000 - 50)
  // the controls bought the same day, on the same terms
  for (const [c, price] of [[e.controls.sp500, 26010], [e.controls.ta125, 4001]] as const) {
    assert.equal(c.buyDate, DAYS[1])
    assert.equal(c.units, maxUnits(10_000, price / 100))
    near(controlValue(c), 10_000 - c.fee)
    assert.ok(c.cash < price / 100 + 10)
  }
  assert.match(last(e).headline, /נקנו 10 מניות/)
})

test('at the planned price, or below it, exactly the ordered number of shares is bought', () => {
  for (const price of [1000, 900]) {
    const ordered = start().orders
    const e = step(start(), snap(at(1), base().map((s) => ({ ...s, price }))), market(1)).exp
    for (const h of e.holdings) assert.equal(h.units, ordered.find((o) => o.id === h.id)!.units)
  }
})

test('before the close and on weekends: prices are marked, nothing fills, nothing is decided', () => {
  for (const when of [SAT, MON_NOON]) {
    const { exp, action } = step(start(), snap(when, base()), market(1))
    assert.equal(action, 'marked')
    assert.equal(exp.orders.length, 10)
    assert.equal(exp.journal.length, 1)
  }
})

test('one review per day, and a weekday where nothing moved is a holiday', () => {
  const a = step(start(), snap(at(1), base()), market(1))
  assert.equal(a.action, 'reviewed')
  assert.equal(step(a.exp, snap('2026-12-07T21:00:00.000Z', base()), market(1)).action, 'marked')
  assert.equal(step(a.exp, snap(at(2), base()), market(1)).action, 'marked') // same fund prices, same stock prices
  assert.equal(step(a.exp, snap(at(2), base()), market(2)).action, 'reviewed')
})

test('a quiet day says so, and names the next candidate', () => {
  const e = run(start(), 1, 2)
  assert.match(last(e).headline, /אין פעולות/)
  assert.equal(e.trades.length, 10)
  assert.ok(last(e).lines.some((l) => l.tone === 'note' && l.text.includes('s11')))
})

test('off the buy list three reviews in a row: a sell order, filled the day after, tax withheld, the place refilled', () => {
  // from Tuesday s10 has a negative potential and trades at 12.00
  const off = (d: number) => (d >= 2 ? change(base(), 10, mk(10, -0.05, 1200)) : base())
  let e = run(start(), 1, 3, off)
  assert.equal(e.holdings.find((h) => h.id === 10)!.offDays, 2)
  assert.ok(last(e).lines.some((l) => l.tone === 'watch' && l.id === 10))

  e = run(e, 4, 4, off) // third review: orders only
  assert.deepEqual(e.orders.map((o) => `${o.side} ${o.id}`), ['sell 10', 'buy 11'])
  const [sell, buy] = e.orders
  assert.equal(sell.units, e.holdings.find((x) => x.id === 10)!.units) // the whole holding
  assert.ok(buy.units! > 0 && buy.budget! <= e.cash + sell.units! * 12) // sized on the cash the sale should bring
  assert.deepEqual(ids(e), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  const h = e.holdings.find((x) => x.id === 10)!

  e = run(e, 5, 5, off)
  assert.deepEqual(ids(e), [1, 2, 3, 4, 5, 6, 7, 8, 9, 11])
  const sale = e.trades.find((t) => t.side === 'sell')!
  near(sale.amount, h.units * 12)
  near(sale.profit!, h.units * 12 - 5 - h.cost)
  near(sale.tax!, sale.profit! * 0.25)
  near(e.totals.tax, sale.tax!)
  const bought = e.holdings.find((x) => x.id === 11)!
  assert.ok(bought.units > 0 && Number.isInteger(bought.units))
  assert.ok(e.cash >= 0)
  assert.match(last(e).headline, /נמכרו: s10 · נקנו: s11/)
})

test('back on the list before the third review: the count starts over', () => {
  const off = change(base(), 10, mk(10, -0.05))
  let e = run(start(), 1, 3, (d) => (d >= 2 ? off : base())) // off on Tue, Wed
  e = run(e, 4, 4) // back on Thursday
  assert.equal(e.holdings.find((h) => h.id === 10)!.offDays, 0)
  e = run(e, 5, 5, () => off)
  assert.equal(e.holdings.find((h) => h.id === 10)!.offDays, 1)
  assert.equal(e.orders.length, 0)
})

test('swap: realised potential makes room for a stock with 15 points more', () => {
  // by Wednesday s1 ran up (2% potential left, price 15.00); s11 offers 20% → 18 points apart
  const swap = (d: number) => (d >= 3 ? change(change(base(), 1, mk(1, 0.02, 1500)), 11, mk(11, 0.2)) : base())
  let e = run(start(), 1, 3, swap)
  assert.deepEqual(e.orders.map((o) => `${o.side} ${o.id}`), ['sell 1', 'buy 11'])
  e = run(e, 4, 4, swap)
  assert.deepEqual(ids(e), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  const [sale, purchase] = e.trades.slice(-2)
  assert.equal(sale.id, 1)
  assert.equal(purchase.id, 11)
  assert.ok(sale.tax! > 0)
})

test('no swap under 15 points, and no second swap while orders are open', () => {
  const closeBy = (d: number) => (d >= 3 ? change(change(base(), 1, mk(1, 0.02)), 11, mk(11, 0.16)) : base())
  assert.equal(run(start(), 1, 3, closeBy).orders.length, 0)

  const two = (d: number) =>
    d >= 3 ? [mk(1, 0.01), mk(2, 0.02), ...base().slice(2, 10), mk(11, 0.4), mk(12, 0.39)] : base()
  const e = run(start(), 1, 3, two)
  assert.deepEqual(e.orders.map((o) => `${o.side} ${o.id}`), ['sell 1', 'buy 11'])
})

test('a stock new to the buy list waits three reviews before it can be ordered', () => {
  const withNew = () => [...base(), mk(13, 0.9)]
  let e = run(start(), 1, 1, withNew) // first sighting
  assert.ok(last(e).lines.some((l) => l.id === 13 && l.text.includes('בדיקה 1 מתוך 3')))
  e = run(e, 2, 2, withNew)
  assert.equal(e.orders.length, 0)
  e = run(e, 3, 3, withNew)
  assert.deepEqual(e.orders.map((o) => `${o.side} ${o.id}`), ['sell 10', 'buy 13']) // s10, the weakest, makes room

  // a stock that drops off the list for a day starts its count again
  let f = run(start(), 1, 1, withNew)
  f = run(f, 2, 2)
  f = run(f, 3, 3, withNew)
  assert.equal(f.streak[13], 1)
  assert.equal(f.orders.length, 0)
})

test('thin trading: an order bigger than 20% of the day\'s turnover waits; a buy order gives up after 5 days', () => {
  // from Monday s3 trades ₪2,000 a day: a ₪1,000 order is half of it
  const thin = () => change(base(), 3, mk(3, 0.5, 1000, { turnover: 2 }))
  let e = run(start(), 1, 1, thin)
  assert.deepEqual(ids(e), [1, 2, 4, 5, 6, 7, 8, 9, 10])
  assert.deepEqual(e.orders.map((o) => [o.id, o.tries]), [[3, 1]])
  assert.ok(e.cash > 900, 'the unfilled order keeps its money')
  assert.ok(last(e).lines.some((l) => l.id === 3 && l.text.includes('מחזור')))

  const filled = run(e, 2, 2) // turnover is back: fills at Tuesday's close
  assert.equal(filled.holdings.find((h) => h.id === 3)!.buyDate, DAYS[2])

  e = run(e, 2, 5, thin) // four more thin days: cancelled, and the place goes to the next stock on the list
  assert.ok(e.journal.some((j) => j.lines.some((l) => l.id === 3 && l.text.includes('בוטלה'))))
  assert.deepEqual(e.orders.map((o) => `${o.side} ${o.id}`), ['buy 11'])
  e = run(e, 6, 7, thin)
  assert.deepEqual(ids(e), [1, 2, 4, 5, 6, 7, 8, 9, 10, 11])
  assert.equal(e.orders.length, 0) // s3 is left alone for a month
})

test('no order is sent for a stock that is too thin on the day of the decision', () => {
  const e = step(null, snap(at(0), change(base(), 2, mk(2, 0.55, 1000, { turnover: 3 }))), market(0)).exp
  assert.deepEqual(e.orders.map((o) => o.id), [1, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  assert.ok(e.journal[0].lines.some((l) => l.text.includes('דילגנו על s2')))
})

test('a sell order in a thin stock keeps waiting, and the holding stays in the books', () => {
  const off = (d: number) => (d >= 2 ? change(base(), 10, mk(10, -0.05, 1000, { turnover: d >= 5 ? 1 : 1000 })) : base())
  const e = run(start(), 1, 6, off) // order on Thursday, no depth on Friday or Monday
  assert.ok(e.holdings.some((h) => h.id === 10))
  assert.deepEqual(e.orders.filter((o) => o.side === 'sell').map((o) => [o.id, o.tries]), [[10, 2]])
})

test('a share that costs more than the money for one position is passed over', () => {
  const dear = () => change(base(), 4, mk(4, 0.45, 250_000)) // ₪2,500 a share
  const e0 = step(null, snap(at(0), dear()), market(0)).exp
  assert.deepEqual(e0.orders.map((o) => o.id), [1, 2, 3, 5, 6, 7, 8, 9, 10, 11]) // the next on the list takes its place
  assert.ok(e0.journal[0].lines.some((l) => l.text.includes('דילגנו על s4') && l.text.includes('מניה אחת עולה יותר')))
  assert.equal(run(e0, 1, 1, dear).holdings.length, 10)
})

test('an order from before orders carried a quantity is sized, and the journal says how', () => {
  const legacy = start()
  for (const o of legacy.orders) {
    delete o.units
    delete o.budget
    delete o.planPrice
  }
  const copy = structuredClone(legacy)
  assert.equal(sizeOrders(copy, () => 1000).length, 10)
  assert.deepEqual(copy.orders.map((o) => o.units), start().orders.map((o) => o.units))
  const e = step(legacy, snap(SAT, base()), market(0)).exp // any step sizes them, even a weekend one
  assert.ok(e.orders.every((o) => Number.isInteger(o.units) && o.budget! > 0))
  assert.ok(e.journal[0].lines.at(-1)!.text.includes('כמויות לפקודות הקנייה'))
})

test('dividends: a claim from the ex-date, cash on the payment date, net of tax; none for shares bought on the ex-date', () => {
  const div = (exDate: string, payDate: string): CorporateEvent => ({ kind: 'dividend', label: 'דיבידנד', exDate, payDate, perShare: 50, taxPct: 25 })
  const events = { 2: [div(DAYS[3], DAYS[5])], 3: [div(DAYS[1], DAYS[2])] } // s3's ex-date is the day we buy
  let e = run(start(), 1, 3, base, events)
  const units = e.holdings.find((h) => h.id === 2)!.units
  const net = Math.round(units * 0.5 * 0.75 * 100) / 100
  assert.deepEqual(e.receivables.map((r) => [r.id, r.amount, r.payDate]), [[2, net, DAYS[5]]])
  const cash = e.cash
  near(portfolioValue(e), cash + units * 10 * 0 + e.holdings.reduce((s, h) => s + h.units * 10, 0) + net)
  e = run(e, 4, 5, base, events)
  assert.equal(e.receivables.length, 0)
  near(e.cash, cash + net)
  near(e.totals.dividends, net)
  assert.equal(run(e, 6, 6, base, events).totals.dividends, e.totals.dividends) // counted once
})

test('an event the experiment cannot compute is flagged, not guessed', () => {
  const events = { 5: [{ kind: 'other', label: 'הטבה', exDate: DAYS[2], payDate: null, perShare: null, taxPct: null } as CorporateEvent] }
  const e = run(start(), 1, 2, base, events)
  assert.ok(last(e).lines.some((l) => l.id === 5 && l.text.includes('הטבה')))
  assert.equal(e.receivables.length, 0)
})

test('tax: a later loss gets back tax withheld on an earlier gain', () => {
  // s9 is sold at a gain (order Thu, fill Fri), s10 at a loss (order Fri, fill Mon)
  const stocks = (d: number) => {
    let s = base()
    if (d >= 2) s = change(s, 9, mk(9, -0.05, 1500))
    if (d >= 3) s = change(s, 10, mk(10, -0.05, 700))
    return s
  }
  const e = run(start(), 1, 6, stocks)
  const [gain, loss] = e.trades.filter((t) => t.side === 'sell')
  assert.equal(gain.id, 9)
  assert.ok(gain.tax! > 0)
  assert.equal(loss.id, 10)
  assert.ok(loss.profit! < 0 && loss.tax! < 0)
  near(e.tax.paid, 0.25 * Math.max(0, gain.profit! + loss.profit!), 0.02)
  near(e.totals.tax, e.tax.paid, 0.02)
})

test('a stock that did not trade at all (no turnover figure) cannot be bought', () => {
  const e = step(null, snap(at(0), change(base(), 1, mk(1, 0.6, 1000, { turnover: null }))), market(0)).exp
  assert.equal(e.orders.some((o) => o.id === 1), false)
})

test('a holding with no data today keeps its last price and gets no decision', () => {
  const e = run(start(), 1, 2, (d) => (d === 2 ? change(base(), 3, { ...mk(3, 0.5), price: null, error: 'HTTP 500' }) : base()))
  const h = e.holdings.find((x) => x.id === 3)!
  assert.equal(h.lastPrice, 1000)
  assert.equal(h.offDays, 0)
  assert.ok(last(e).lines.some((l) => l.id === 3 && l.tone === 'note'))
})

test('a new report is noted, and the holding is judged by it', () => {
  const next = (s: StockData): StockData => ({ ...s, quarters: [P('Q4/2026', 100, 100), ...s.quarters.slice(0, 4)], years: [P('Y/2026', 400, 400), P('Y/2025', 300, 200)] })
  const e = run(start(), 1, 2, (d) => (d === 2 ? change(base(), 2, next(mk(2, 0.55))) : base()))
  assert.equal(e.holdings.find((x) => x.id === 2)!.period, 'Q4/2026')
  assert.ok(last(e).lines.some((l) => l.id === 2 && l.text.includes('דוח חדש (Q4/2026)')))
})

test('controls follow their fund after the purchase; a failed quote keeps the last price', () => {
  const e1 = run(start(), 1, 1)
  const { sp500, ta125 } = e1.controls
  const e2 = step(e1, snap(at(2), base()), { sp500: 28611, ta125: null, events: {} }).exp
  near(e2.marks.at(-1)!.sp500, sp500.cash + sp500.units * 286.11)
  near(e2.marks.at(-1)!.ta125, ta125.cash + ta125.units * 40.01)
})

test('the first, unrealistic version of the experiment is replaced, and the journal says so', () => {
  const old = { version: 1, holdings: [{ id: 1, units: 15.772 }], marks: [{ date: '2026-12-04', portfolio: 10_000 }] } as unknown as Experiment
  const { exp, action } = step(old, snap(at(0), base()), market(0))
  assert.equal(action, 'started')
  assert.equal(exp.version, 2)
  assert.ok(exp.journal[0].lines.some((l) => l.text.includes('הותחל מחדש')))
})

test('step does not mutate the state it was given', () => {
  const e0 = run(start(), 1, 1)
  const copy = structuredClone(e0)
  step(e0, snap(at(2), base().map((s) => ({ ...s, price: 900 }))), market(2))
  assert.deepEqual(e0, copy)
})

// ---------- the second portfolio: money by potential ----------

test('allocate with caps: no position above its cap, and what it cannot take goes to the others', () => {
  // ₪10,000 over two stocks at ₪19.42 and ₪10; the first may take at most ₪1,000
  const units = allocate(10_000, [19.42, 10], undefined, [1000, Infinity])
  assert.equal(units[0], 51) // 52 shares would be ₪1,009.84
  assert.ok(units[0] * 19.42 <= 1000)
  const spent = units.reduce((sum, u, i) => sum + u * [19.42, 10][i] + commission(u * [19.42, 10][i]), 0)
  assert.ok(10_000 - spent < 10 + 0.01, `left ${10_000 - spent}`) // the rest went to the second stock
})

test("an order is never sized above the day's turnover limit, so it is not refused for it the next day", () => {
  // s1 trades ₪5,000 a day: ₪1,000 is the most one order may be, and the leftover must not push it over
  const thin = () => change(base().map((s) => ({ ...s, price: 1942 })), 1, mk(1, 0.6, 1942, { turnover: 5 }))
  const e = step(null, snap(at(0), thin()), market(0)).exp
  const o = e.orders.find((k) => k.id === 1)!
  assert.ok(o.units! * 19.42 <= 1000, `${o.units} shares`)
  assert.equal(run(e, 1, 1, thin).holdings.some((h) => h.id === 1), true)
})

test('potential weights: in proportion, summing to one, capped at 20% with the excess shared out', () => {
  const w = potentialWeights([0.6, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.15, 0.15])
  near(w.reduce((a, b) => a + b, 0), 1, 1e-9)
  near(w[1] / w[8], 2, 1e-9) // twice the potential, twice the money
  assert.ok(w[0] <= 0.2 + 1e-9)

  const capped = potentialWeights([1, 0.1, 0.1, 0.1, 0.1, 0.1])
  near(capped[0], 0.2, 1e-9)
  for (const v of capped.slice(1)) near(v, 0.16, 1e-9)

  near(potentialWeights([0.4, null, 0.2])[1], 0.3 / 0.9, 1e-9) // no figure: the average
  assert.deepEqual(potentialWeights([0.5]), [1]) // one stock: the cap cannot hold
})

test('allocate with weights: whole shares, inside the budget, close to each share of the money', () => {
  const prices = [63.42, 1.973, 248.6, 26.89, 340.2]
  const weights = [0.3, 0.25, 0.2, 0.15, 0.1]
  const units = allocate(10_000, prices, weights)
  const spent = units.reduce((sum, u, i) => sum + u * prices[i] + commission(u * prices[i]), 0)
  assert.ok(spent <= 10_000)
  units.forEach((u, i) => assert.ok(Math.abs(u * prices[i] - 10_000 * weights[i]) < prices[i] + 6, `${i}: ${u * prices[i]}`))
})

test('the weighted portfolio orders the same stocks, more money where the potential is higher', () => {
  const e = start()
  const w = e.weighted!
  assert.deepEqual(w.orders.map((o) => o.id), e.orders.map((o) => o.id))
  assert.equal(w.cash, RULES.initial)
  const amount = (id: number) => {
    const o = w.orders.find((k) => k.id === id)!
    return o.units! * 10
  }
  // base(): s1 has 60% potential, s10 15% → four times the money, within a share or two
  assert.ok(Math.abs(amount(1) / amount(10) - 4) < 0.15, `${amount(1)} / ${amount(10)}`)
  assert.ok(w.orders.reduce((sum, o) => sum + o.budget!, 0) <= RULES.initial + 0.01)
  assert.ok(amount(1) <= RULES.initial * RULES.maxWeight + 10)
  assert.ok(e.journal[0].weighted!.some((l) => l.id === 1 && l.text.includes('מהכסף')))
})

test('both portfolios fill on the same day at the same prices, and each keeps its own books', () => {
  const e = run(start(), 1, 1)
  const w = e.weighted!
  assert.deepEqual(w.holdings.map((h) => h.id).sort((a, b) => a - b), ids(e))
  for (const h of w.holdings) assert.equal(h.buyPrice, e.holdings.find((k) => k.id === h.id)!.buyPrice)
  assert.ok(w.holdings.find((h) => h.id === 1)!.units > e.holdings.find((h) => h.id === 1)!.units)
  assert.ok(w.holdings.find((h) => h.id === 10)!.units < e.holdings.find((h) => h.id === 10)!.units)
  near(w.totals.fees, 50)
  near(portfolioValue(w), 10_000 - 50)
  near(e.marks.at(-1)!.weighted!, 10_000 - 50)
  assert.match(last(e).weightedHeadline!, /נקנו 10 מניות/)
  assert.equal(last(e).weighted!.filter((l) => l.tone === 'buy').length, 10)
  assert.equal(last(e).lines.filter((l) => l.tone === 'buy').length, 10)
})

test('the two portfolios diverge when the stock with the big potential moves', () => {
  // s1 (60% potential) gains 20% after the purchase
  const up = (d: number) => (d >= 2 ? change(base(), 1, mk(1, 0.6, 1200)) : base())
  const e = run(start(), 1, 2, up)
  const m = e.marks.at(-1)!
  assert.ok(m.weighted! > m.portfolio, `${m.weighted} vs ${m.portfolio}`)
})

test('the weighted portfolio sells and refills by the same rules, with its own cash and tax', () => {
  const off = (d: number) => (d >= 2 ? change(base(), 10, mk(10, -0.05, 1200)) : base())
  const e = run(start(), 1, 5, off)
  const w = e.weighted!
  assert.deepEqual(w.holdings.map((h) => h.id).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 11])
  const [mine, theirs] = [w, e].map((b) => b.trades.find((t) => t.side === 'sell')!)
  assert.ok(mine.units < theirs.units) // s10 was its smallest position
  near(mine.tax!, mine.profit! * 0.25)
  near(w.totals.tax, mine.tax!)
})

test('an experiment that started without the second portfolio gets it on the next step, with the same stocks', () => {
  const old = start()
  delete old.weighted
  delete old.journal[0].weighted
  delete old.journal[0].weightedHeadline
  const e = step(old, snap(SAT, base()), market(0)).exp // a weekend step is enough
  const w = e.weighted!
  assert.deepEqual(w.orders.map((o) => o.id), e.orders.map((o) => o.id))
  assert.ok(w.orders.every((o) => Number.isInteger(o.units) && o.budget! > 0))
  assert.equal(w.cash, RULES.initial)
  assert.ok(e.journal[0].weighted!.some((l) => l.text.includes('נוסף לניסוי תיק שני')))
  assert.equal(e.marks.at(-1)!.weighted, 10_000)
  // and it fills with the first portfolio on the next trading day
  const filled = run(e, 1, 1)
  assert.equal(filled.weighted!.holdings.length, 10)

  // if the first portfolio had already bought, the second orders what it holds
  const late = run(start(), 1, 1)
  delete late.weighted
  const joined = step(late, snap(at(2), base()), market(2)).exp
  assert.deepEqual(joined.weighted!.orders.map((o) => o.id).sort((a, b) => a - b), ids(late))
  assert.equal(joined.weighted!.holdings.length, 0) // placed today, so not filled at today's close
  assert.equal(run(joined, 3, 3).weighted!.holdings.length, 10)
})

// ---------- the one-time same-day opening fill ----------

test('opening orders can fill at the opening day\'s close, once, in both portfolios and the controls', () => {
  const later = '2026-12-04T21:00:00.000Z' // the same Friday, after the close
  const { exp: e, filled } = fillOpeningSameDay(start(), snap(later, base()), market(0))
  assert.equal(filled, true)
  for (const b of [e, e.weighted!]) {
    assert.equal(b.holdings.length, 10)
    assert.equal(b.orders.length, 0)
    for (const h of b.holdings) {
      assert.equal(h.buyDate, DAYS[0])
      assert.equal(h.buyPrice, 1000)
    }
    near(b.totals.fees, 50)
    near(portfolioValue(b), 10_000 - 50)
  }
  assert.equal(e.controls.sp500.buyDate, DAYS[0])
  assert.equal(e.controls.sp500.units, maxUnits(10_000, 260))
  assert.equal(e.lastReviewDate, DAYS[0])
  const entry = last(e)
  assert.equal(entry.date, DAYS[0])
  assert.ok(entry.lines[0].text.includes('חריגה מהכללים'))
  assert.match(entry.headline, /נקנו 10 מניות/)
  assert.deepEqual(e.marks.map((m) => m.date), [DAYS[0]]) // the opening day's mark, now invested
  near(e.marks[0].portfolio, 9950)

  // nothing left to fill: a second call does nothing
  assert.equal(fillOpeningSameDay(e, snap(later, base()), market(0)).filled, false)
  // and the next trading day carries on as usual
  const monday = step(e, snap(at(1), base()), market(1))
  assert.equal(monday.action, 'reviewed')
  assert.equal(monday.exp.trades.length, 10)
})

test('the same-day fill keeps the turnover limit: a too-big order is cut to what the day allows', () => {
  const thin = change(base(), 1, mk(1, 0.6, 1000, { turnover: 7 })) // ₪7,000 a day: ₪1,400 is the most one order may be
  const e0 = step(null, snap(at(0), base()), market(0)).exp // sized on a day with plenty of turnover
  const { exp: e } = fillOpeningSameDay(e0, snap('2026-12-04T21:00:00.000Z', thin), market(0))
  assert.equal(e.holdings.find((h) => h.id === 1)!.units, e0.orders.find((o) => o.id === 1)!.units) // ₪1,000 fits as it is
  const w = e.weighted!.holdings.find((h) => h.id === 1)!
  assert.equal(w.units, 140) // ₪2,000 was ordered; ₪1,400 at ₪10 is what the day allows
  assert.equal(w.buyDate, DAYS[0])
  assert.equal(e.weighted!.orders.length, 0)
  assert.ok(last(e).weighted!.some((l) => l.id === 1 && l.text.includes('הוקטנה')))
})

test('a second same-day fill finishes an opening order the first one left waiting, in the same journal entry', () => {
  const later = '2026-12-04T21:00:00.000Z'
  const gap = change(base(), 3, { ...mk(3, 0.5), price: null, error: 'HTTP 500' }) // no data for s3 at the first fill
  const { exp: e } = fillOpeningSameDay(start(), snap(later, gap), market(0))
  assert.deepEqual(e.orders.map((o) => o.id), [3])
  assert.ok(last(e).headline.includes('פקודה אחת ממתינה'))

  const again = fillOpeningSameDay(e, snap('2026-12-04T21:30:00.000Z', base()), market(0))
  assert.equal(again.filled, true)
  assert.equal(again.exp.orders.length, 0)
  assert.equal(again.exp.holdings.find((h) => h.id === 3)!.buyDate, DAYS[0])
  near(again.exp.controls.sp500.fee, e.controls.sp500.fee) // the controls are not bought twice
  assert.equal(again.exp.controls.sp500.units, e.controls.sp500.units)
  const entries = again.exp.journal.filter((j) => j.date === DAYS[0] && j.kind === 'review')
  assert.equal(entries.length, 1)
  assert.match(entries[0].headline, /נקנו 10 מניות/)
  assert.equal(entries[0].lines.filter((l) => l.text.includes('חריגה מהכללים')).length, 1)
  assert.equal(fillOpeningSameDay(again.exp, snap('2026-12-04T21:45:00.000Z', base()), market(0)).filled, false)
  // and Monday carries on as usual
  assert.equal(step(again.exp, snap(at(1), base()), market(1)).action, 'reviewed')
})

test('the same-day fill refuses another day, a snapshot before the close, or a portfolio that has traded', () => {
  assert.equal(fillOpeningSameDay(start(), snap(at(1), base()), market(1)).filled, false)
  assert.equal(fillOpeningSameDay(start(), snap('2026-12-04T10:00:00.000Z', base()), market(0)).filled, false)
  assert.equal(fillOpeningSameDay(run(start(), 1, 1), snap(at(0), base()), market(0)).filled, false)
})

// ---------- backfill: a trading day no snapshot reached ----------

const gapDay = (e: Experiment, date: string, price: number) => ({
  date,
  prices: Object.fromEntries([...e.holdings, ...(e.weighted?.holdings ?? [])].map((h) => [String(h.id), price])),
  sp500: 26_500,
  ta125: 4_100,
})

test('backfill: a missed day gets a mark at its closing prices and a journal entry; the books stay as they are', () => {
  // filled on day 1, reviewed on day 2, day 3 never arrived, reviewed again on day 4
  let e = run(start(), 1, 2)
  e = step(e, snap(at(4), base()), market(4)).exp
  const before = structuredClone(e)
  const out = backfill(e, gapDay(e, DAYS[3], 1100))

  assert.deepEqual(out.marks.map((m) => m.date), [DAYS[0], DAYS[1], DAYS[2], DAYS[3], DAYS[4]])
  const m = out.marks[3]
  near(m.portfolio, e.cash + e.holdings.reduce((sum, h) => sum + h.units * 11, 0))
  near(m.weighted!, e.weighted!.cash + e.weighted!.holdings.reduce((sum, h) => sum + h.units * 11, 0))
  near(m.sp500, e.controls.sp500.cash + e.controls.sp500.units * 265)
  near(m.ta125, e.controls.ta125.cash + e.controls.ta125.units * 41)

  const j = out.journal.find((x) => x.date === DAYS[3])!
  assert.equal(j.kind, 'gap')
  assert.ok(j.weightedHeadline, 'shows on the weighted tab too')
  assert.deepEqual(out.journal.map((x) => x.date), [...out.journal.map((x) => x.date)].sort())

  // nothing but the mark and the entry changed, and the input was not touched
  assert.deepEqual(e, before)
  assert.deepEqual({ ...out, marks: e.marks, journal: e.journal }, e)
})

test('backfill refuses what it cannot know', () => {
  let e = run(start(), 1, 2)
  e = step(e, snap(at(4), base()), market(4)).exp
  const ok = gapDay(e, DAYS[3], 1100)
  assert.throws(() => backfill(e, { ...ok, date: DAYS[2] }), /already/) // has a mark
  assert.throws(() => backfill(e, { ...ok, date: DAYS[5] }), /between/) // after the last mark
  assert.throws(() => backfill(e, { ...ok, date: '2026-12-05' }), /trading day/) // Saturday
  const { [String(e.holdings[0].id)]: _, ...short } = ok.prices
  assert.throws(() => backfill(e, { ...ok, prices: short }), /price/)
  assert.throws(() => backfill(e, { ...ok, sp500: 0 }), /fund/)

  // the orders filled on day 2, after a missed day 1: the day-1 holdings are not today's
  let late = start()
  late = step(late, snap(at(2), base()), market(2)).exp
  assert.throws(() => backfill(late, gapDay(late, DAYS[1], 1100)), /after/)
})

// ---------- verifyCloses: the next day, check the last mark against the official closes ----------

test('verifyCloses: a price that differs from the official close is corrected in the mark and noted in that day\'s journal', () => {
  const e = run(start(), 1, 2)
  const before = structuredClone(e)
  const official = gapDay(e, DAYS[2], 1000) // the stored prices are 1000 too
  const s1 = String(e.holdings[0].id)
  official.prices[s1] = 1200
  official.sp500 = e.controls.sp500.lastPrice! + 130
  official.ta125 = e.controls.ta125.lastPrice! // agrees

  const { exp: out, fixed } = verifyCloses(e, official)
  assert.equal(fixed.length, 2)
  const m = out.marks.at(-1)!
  assert.equal(m.date, DAYS[2])
  near(m.portfolio, e.marks.at(-1)!.portfolio + e.holdings[0].units * 2)
  const w = e.weighted!.holdings.find((h) => String(h.id) === s1)!
  near(m.weighted!, e.marks.at(-1)!.weighted! + w.units * 2)
  near(m.sp500, e.marks.at(-1)!.sp500 + e.controls.sp500.units * 1.3)
  assert.equal(m.ta125, e.marks.at(-1)!.ta125)
  // the books show what the mark shows; the prices the next review compares against are kept
  near(portfolioValue(out), m.portfolio)
  near(controlValue(out.controls.sp500), m.sp500)
  assert.equal(out.holdings[0].reviewPrice, e.holdings[0].reviewPrice)
  assert.equal(out.controls.sp500.reviewPrice, e.controls.sp500.reviewPrice)
  // one note in that day's entry, in both tabs
  const j = out.journal.filter((x) => x.date === DAYS[2]).at(-1)!
  assert.ok(j.lines.at(-1)!.text.includes('שערי הנעילה הרשמיים'))
  assert.ok(j.weighted!.at(-1)!.text.includes('שערי הנעילה הרשמיים'))
  assert.deepEqual(e, before)
})

test('verifyCloses: nothing to correct changes nothing; a missing official price keeps the stored one', () => {
  const e = run(start(), 1, 2)
  const same = gapDay(e, DAYS[2], 1000)
  same.sp500 = e.controls.sp500.lastPrice!
  same.ta125 = e.controls.ta125.lastPrice!
  delete same.prices[String(e.holdings[0].id)]
  const { exp, fixed } = verifyCloses(e, same)
  assert.deepEqual(fixed, [])
  assert.deepEqual(exp, e)
})

test('verifyCloses only checks the last mark, the state the books are still in', () => {
  const e = run(start(), 1, 2)
  assert.throws(() => verifyCloses(e, gapDay(e, DAYS[1], 1000)), /last mark/)
  assert.throws(() => verifyCloses(e, gapDay(e, DAYS[3], 1000)), /last mark/)
})
