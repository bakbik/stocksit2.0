// The paper-portfolio experiment: ₪10,000 managed by the screener's own buy list, against
// two control groups that buy an S&P 500 fund and a TA-125 fund once and hold them.
//
// Pure logic, no I/O: `step` takes yesterday's state, today's snapshot and today's market
// data (fund prices, dividend tables), and returns the new state. The refresh job calls it
// once per snapshot.
//
// Rulebook v2: everything an investor with a small account at an Israeli online broker
// would actually face.
//   orders   a decision made tonight becomes an order that fills at the closing price of
//            the NEXT trading day; nothing trades at a price that was already known
//   shares   whole shares only; money is spread as evenly as whole shares allow, and what
//            is left stays in cash. An order names its number of shares when it is
//            placed (sized at the last known price); if the price is higher at the fill,
//            fewer shares are bought so the order stays within its budget
//   costs    0.1% commission, at least ₪5, on every order, the control groups' included
//   depth    an order fills only when it is at most 20% of that day's turnover in the
//            stock; otherwise it waits (a buy order is cancelled after 5 trading days),
//            and no buy order is sent for a stock that was too thin on the day of the
//            decision, or whose single share costs more than one position's money
//   income   cash dividends are credited on the payment date, net of the tax withheld
//   tax      25% of realised gains is withheld at the sale, losses offset earlier gains
//   start    buy orders for the top 10 of the buy list, equal money in each
//   sell     a holding that is off the buy list on 3 consecutive reviews
//   buy      only a stock that has been on the buy list for 3 consecutive reviews
//            (3, not 1, both ways: the list flickers from day to day, and Bizportal's
//            P/E lags a new report by a day or two)
//   swap     when the best stock we don't hold has a potential at least 15 points above
//            the weakest one we do: sell the weak one, buy the strong one
//   refill   free cash goes to the highest-ranked buy-list stocks we don't hold yet
import { pct as rawPct } from './format'
import { screenAll, type ScreenedStock } from './screen'
import type { Snapshot, StockData } from './types'

export const RULES = {
  initial: 10_000, // ₪
  positions: 10,
  feeRate: 0.001,
  feeMin: 5, // ₪ per order
  taxRate: 0.25,
  offListDays: 3,
  onListDays: 3,
  swapGap: 0.15, // potential, as a ratio: 15 percentage points
  minTrade: 300, // ₪; a smaller position is not worth a ₪5 commission
  maxShareOfTurnover: 0.2,
  buyOrderDays: 5,
  avoidDays: 30, // after a cancelled buy order, leave the stock alone this long
} as const

/** The funds the control groups buy: traded on the Tel Aviv exchange in ₪, like the stocks. */
export const CONTROLS = {
  sp500: { id: 1146471, name: 'קסם S&P 500 ETF', label: 'S&P 500' },
  ta125: { id: 1143718, name: 'תכלית סל ת"א 125', label: 'ת"א 125' },
} as const
export type ControlKey = keyof typeof CONTROLS

export interface Holding {
  id: number
  name: string
  units: number // whole shares
  cost: number // ₪ paid, commission included
  buyPrice: number // agorot
  buyDate: string // YYYY-MM-DD, the day the order filled
  buyPotential: number | null // when the order was placed
  period: string | null // latest reported quarter the last time we looked
  lastPrice: number // agorot, latest snapshot
  reviewPrice: number // agorot, at the last daily review
  offDays: number // consecutive reviews off the buy list
  exDates: string[] // ex-dates already handled
}

export interface Order {
  side: 'buy' | 'sell'
  id: number
  name: string
  placed: string // YYYY-MM-DD
  reason: string
  tries: number // trading days it could not fill
  potential: number | null // when placed
  units?: number // shares ordered (a sale: the whole holding)
  budget?: number // ₪ a buy order may spend, commission included
  planPrice?: number // agorot: the last price when the order was sized
}

export interface ControlPosition {
  units: number
  cash: number // ₪: everything before the purchase, the remainder after it
  buyDate: string | null
  buyPrice: number | null // agorot
  fee: number
  lastPrice: number | null // agorot
  reviewPrice: number | null
}

export interface Receivable {
  id: number
  name: string
  amount: number // ₪, net of the tax withheld
  exDate: string
  payDate: string
}

export interface Mark {
  date: string // YYYY-MM-DD, Israel
  portfolio: number // ₪
  sp500: number
  ta125: number
}

export interface Trade {
  date: string
  side: 'buy' | 'sell'
  id: number
  name: string
  units: number
  price: number // agorot
  amount: number // ₪ before commission
  fee: number // ₪
  reason: string
  profit?: number // ₪, on a sale: proceeds after commission, minus what the position cost
  tax?: number // ₪ withheld on this sale (negative: a refund against an earlier gain)
}

export type Tone = 'buy' | 'sell' | 'order' | 'hold' | 'watch' | 'income' | 'note'
export interface JournalLine {
  tone: Tone
  id?: number
  name?: string
  text: string
}
export interface JournalEntry {
  date: string
  takenAt: string
  kind: 'start' | 'review'
  headline: string
  lines: JournalLine[]
}

export interface Experiment {
  version: 2
  startedAt: string
  startDate: string
  initial: number
  cash: number
  holdings: Holding[]
  orders: Order[] // waiting for the next trading day's close
  controls: Record<ControlKey, ControlPosition>
  receivables: Receivable[] // dividends past their ex-date, not yet paid
  tax: { year: number; realized: number; paid: number } // this tax year's realised result
  totals: { fees: number; dividends: number; tax: number } // the portfolio's running costs and income
  marks: Mark[] // one per day, oldest first
  trades: Trade[] // oldest first
  journal: JournalEntry[] // oldest first
  lastReviewDate: string | null
  streak: Record<string, number> // stock id → consecutive reviews on the buy list
  avoid: Record<string, string> // stock id → the date its buy order was cancelled
}

export interface CorporateEvent {
  kind: 'dividend' | 'other'
  label: string // as Bizportal names it
  exDate: string // YYYY-MM-DD
  payDate: string | null
  perShare: number | null // agorot
  taxPct: number | null
}

/** Today's market data beyond the snapshot; a null price means the source failed. */
export interface Market {
  sp500: number | null // fund price, agorot
  ta125: number | null
  events: Record<string, CorporateEvent[]> // stock id → its dividend table
}

export type StepAction = 'started' | 'reviewed' | 'marked'

// ---------- time (Israel) ----------

const TZ = 'Asia/Jerusalem'
function israelParts(iso: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, weekday: get('weekday'), minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10) }
}
export const israelDate = (iso: string) => israelParts(iso).date

/**
 * True when the snapshot was taken after that day's Tel Aviv close: trading runs
 * Monday–Friday, to about 17:25 (14:00 on Friday). Orders fill and decisions are made
 * only on closing prices.
 */
export function afterClose(iso: string): boolean {
  const { weekday, minutes } = israelParts(iso)
  if (weekday === 'Sat' || weekday === 'Sun') return false
  return minutes >= (weekday === 'Fri' ? 14 * 60 + 30 : 17 * 60 + 45)
}

// ---------- money ----------

const round2 = (v: number) => Math.round(v * 100) / 100
export const commission = (amount: number) => Math.max(RULES.feeMin, amount * RULES.feeRate)
/** What `units` shares cost at `price` ₪, commission included. */
const costOf = (units: number, price: number) => (units === 0 ? 0 : units * price + commission(units * price))

/** The most whole shares `budget` ₪ buys at `price` ₪ once the commission is paid. */
export function maxUnits(budget: number, price: number): number {
  let u = Math.floor(budget / price)
  while (u > 0 && costOf(u, price) > budget + 1e-9) u--
  return u
}

/**
 * Split `budget` ₪ over stocks at these ₪ prices: an equal share each, in whole shares,
 * then the leftover one share at a time to whichever position has the least money in it.
 */
export function allocate(budget: number, prices: number[]): number[] {
  const n = prices.length
  if (n === 0) return []
  const units = prices.map((p) => maxUnits(budget / n, p))
  let left = budget - units.reduce((sum, u, i) => sum + costOf(u, prices[i]), 0)
  for (;;) {
    let pick = -1
    for (let i = 0; i < n; i++) {
      const extra = costOf(units[i] + 1, prices[i]) - costOf(units[i], prices[i])
      if (extra > left + 1e-9) continue
      if (pick < 0 || units[i] * prices[i] < units[pick] * prices[pick]) pick = i
    }
    if (pick < 0) return units
    left -= costOf(units[pick] + 1, prices[pick]) - costOf(units[pick], prices[pick])
    units[pick]++
  }
}

// ---------- helpers ----------

// Numbers inside Hebrew sentences are wrapped in left-to-right isolates, so signs and % stay put.
const ltr = (s: string) => `⁦${s}⁩`
const pct = (...a: Parameters<typeof rawPct>) => ltr(rawPct(...a))
const nis = (v: number, digits = 0) =>
  ltr(`${v < 0 ? '−' : ''}₪${new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(v))}`)
const num = (v: number) => ltr(new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(v))
const usable = (x: ScreenedStock) => !x.stock.error && x.stock.price != null && x.stock.price > 0
/**
 * An order of `value` ₪ fills when the day's turnover is deep enough. Bizportal shows no figure
 * for a stock that did not trade (null: no depth at all); only a snapshot from before the
 * field existed (undefined) gets the benefit of the doubt.
 */
const liquid = (s: StockData, value: number) => s.turnover === undefined || (s.turnover ?? 0) * 1000 * RULES.maxShareOfTurnover >= value
/** One share, with its commission, fits in the money meant for one position. */
const affordable = (s: StockData, slot: number) => costOf(1, s.price! / 100) <= slot
const gainText = (profit: number) => `${profit >= 0 ? 'רווח' : 'הפסד'} ${nis(Math.abs(profit))}`

/** The stocks to buy today, in the site's own order (by potential, else by profit change). */
export function buyList(snap: Snapshot): ScreenedStock[] {
  return screenAll(snap.stocks).filter((x) => x.result.buy && usable(x))
}

/** Why a stock is not on the buy list, in the sheet's terms. */
export function whyNot({ stock: s, result: r }: ScreenedStock): string {
  const out: string[] = []
  if (!r.peOk) out.push(s.pe == null ? `אין מכפיל רווח (${s.peRaw ?? 'חסר'})` : `מכפיל רווח ${s.pe} מחוץ לטווח 2–40`)
  if (!r.equityOk) out.push(r.equityRatio == null ? 'חסר יחס הון למאזן' : `יחס הון למאזן ${pct(r.equityRatio, { signed: false })}, לא מעל 20%`)
  if (!r.gapOk) out.push(r.gap == null ? 'חסר נתון לחישוב ההפרש' : `הפרש ${pct(r.gap)} בין רווח 4 רבעונים לרווח הגלום, מעל 5%`)
  const neg = (v: number | null, label: string) => {
    if (v == null) out.push(`חסר נתון: ${label}`)
    else if (v <= 0) out.push(`${label} ${pct(v)}`)
  }
  if (r.mode === 'q1') {
    neg(r.prevYearProfitGrowth, 'שינוי ברווח בשנה הקודמת')
    neg(r.revenueGrowth, 'שינוי בהכנסות')
    neg(r.profitGrowth, 'שינוי ברווח')
    neg(r.q1VsLastQ1, 'רבעון 1 מול רבעון 1 אשתקד')
  } else if (r.mode === 'q4') {
    neg(r.revenueGrowth, 'שינוי בהכנסות')
    neg(r.profitGrowth, 'שינוי ברווח')
    neg(r.q4VsQ3, 'רבעון 4 מול רבעון 3')
    neg(r.q4VsLastQ4, 'רבעון 4 מול רבעון 4 אשתקד')
  } else if (r.mode) {
    neg(r.revenueGrowth, 'שינוי בהכנסות')
    neg(r.profitGrowth, 'שינוי ברווח')
    if (r.potential != null && r.potential <= 0) out.push(`הפוטנציאל מומש (${pct(r.potential)})`)
    else if (r.potential == null) out.push('חסר נתון: פוטנציאל')
  } else out.push('אין דוח רבעוני')
  return out.join(' · ')
}

export function holdingsValue(e: Experiment): number {
  return e.holdings.reduce((sum, h) => sum + (h.units * h.lastPrice) / 100, 0)
}
export const receivablesValue = (e: Experiment) => e.receivables.reduce((sum, r) => sum + r.amount, 0)
export const portfolioValue = (e: Experiment) => e.cash + holdingsValue(e) + receivablesValue(e)
export const controlValue = (c: ControlPosition) => c.cash + (c.units * (c.lastPrice ?? 0)) / 100

function mark(e: Experiment, date: string) {
  const m: Mark = {
    date, portfolio: round2(portfolioValue(e)), sp500: round2(controlValue(e.controls.sp500)), ta125: round2(controlValue(e.controls.ta125)),
  }
  const i = e.marks.findIndex((x) => x.date === date)
  if (i >= 0) e.marks[i] = m
  else e.marks.push(m)
}

const potText = (x: ScreenedStock) => (x.result.potential != null ? `פוטנציאל ${pct(x.result.potential)}` : `שינוי ברווח ${pct(x.result.profitGrowth)}`)

interface Pick { x: ScreenedStock; reason: string }

/**
 * Buy orders are sized when they are placed, as a real order is: `available` ₪ split over
 * the picks at the last known prices gives each order its share count and its budget.
 */
function placeBuys(e: Experiment, picks: Pick[], available: number, date: string, lines: JournalLine[]) {
  if (picks.length === 0) return
  const prices = picks.map(({ x }) => x.stock.price! / 100)
  const units = allocate(available, prices)
  const slack = Math.max(0, available - units.reduce((sum, u, i) => sum + costOf(u, prices[i]), 0)) / picks.length
  picks.forEach(({ x, reason }, i) => {
    const s = x.stock
    const amount = units[i] * prices[i]
    if (amount < RULES.minTrade) {
      e.avoid[s.id] = date
      lines.push({ tone: 'note', id: s.id, name: s.name, text: `לא נשלחה פקודת קנייה: בחלק של ${nis(available / picks.length)} אי אפשר לקנות פוזיציה של ${nis(RULES.minTrade)} לפחות (מניה אחת עולה ${nis(prices[i], 2)}).` })
      return
    }
    e.orders.push({
      side: 'buy', id: s.id, name: s.name, placed: date, reason, tries: 0, potential: x.result.potential,
      units: units[i], budget: round2(costOf(units[i], prices[i]) + slack), planPrice: s.price!,
    })
    lines.push({ tone: 'order', id: s.id, name: s.name, text: `פקודת קנייה ל-${num(units[i])} מניות בנעילה של יום המסחר הבא (${reason}): כ-${nis(amount)} לפי השער האחרון, ${num(s.price!)}, ועוד עמלה ${nis(commission(amount), 2)}. ${potText(x)}, מכפיל ${s.pe}.` })
  })
}
function placeSell(e: Experiment, h: Holding, date: string, reason: string, lines: JournalLine[], text: string) {
  e.orders.push({ side: 'sell', id: h.id, name: h.name, placed: date, reason, tries: 0, potential: null, units: h.units, planPrice: h.lastPrice })
  lines.push({ tone: 'order', id: h.id, name: h.name, text: `פקודת מכירה לכל ${num(h.units)} המניות בנעילה של יום המסחר הבא, כ-${nis((h.units * h.lastPrice) / 100)} לפי השער האחרון. ${text}` })
}

/**
 * Orders placed before orders carried a quantity get one now, at the latest prices.
 * Returns the buy orders it sized.
 */
export function sizeOrders(e: Experiment, priceOf: (id: number) => number | null): Order[] {
  for (const o of e.orders) {
    const h = o.side === 'sell' && o.units == null ? e.holdings.find((k) => k.id === o.id) : null
    if (h) Object.assign(o, { units: h.units, planPrice: h.lastPrice })
  }
  const todo = e.orders.filter((o) => o.side === 'buy' && o.units == null && priceOf(o.id) != null)
  if (todo.length === 0) return []
  const available = e.cash - e.orders.reduce((sum, o) => sum + (o.side === 'buy' ? (o.budget ?? 0) : 0), 0)
  const prices = todo.map((o) => priceOf(o.id)! / 100)
  const units = allocate(available, prices)
  const slack = Math.max(0, available - units.reduce((sum, u, i) => sum + costOf(u, prices[i]), 0)) / todo.length
  todo.forEach((o, i) => Object.assign(o, { units: units[i], budget: round2(costOf(units[i], prices[i]) + slack), planPrice: priceOf(o.id)! }))
  return todo
}

// ---------- filling yesterday's orders at today's close ----------

function fillOrders(e: Experiment, byId: Map<number, ScreenedStock>, date: string, lines: JournalLine[]) {
  const keep: Order[] = []
  const wait = (o: Order, why: string) => {
    o.tries++
    if (o.side === 'buy' && o.tries >= RULES.buyOrderDays) {
      e.avoid[o.id] = date
      lines.push({ tone: 'note', id: o.id, name: o.name, text: `פקודת הקנייה בוטלה אחרי ${RULES.buyOrderDays} ימי מסחר בלי ביצוע. ${why}` })
    } else {
      keep.push(o)
      lines.push({ tone: 'note', id: o.id, name: o.name, text: `פקודת ה${o.side === 'buy' ? 'קנייה' : 'מכירה'} לא בוצעה היום וממתינה ליום המסחר הבא. ${why}` })
    }
  }
  const thin = (s: StockData, value: number) =>
    `מחזור המסחר היום ${nis((s.turnover ?? 0) * 1000)}, והפקודה (${nis(value)}) גדולה מ-${ltr(`${Math.round(RULES.maxShareOfTurnover * 100)}%`)} ממנו.`

  // sales first: their proceeds pay for the purchases
  for (const o of e.orders.filter((o) => o.side === 'sell')) {
    const h = e.holdings.find((x) => x.id === o.id)
    if (!h) continue
    const x = byId.get(o.id)
    if (!x || !usable(x)) { wait(o, 'אין נתוני מסחר מביזפורטל.'); continue }
    const price = x.stock.price!
    const amount = (h.units * price) / 100
    if (!liquid(x.stock, amount)) { wait(o, thin(x.stock, amount)); continue }

    const fee = commission(amount)
    const profit = amount - fee - h.cost
    e.tax.realized += profit
    const due = RULES.taxRate * Math.max(0, e.tax.realized)
    const tax = due - e.tax.paid
    e.tax.paid = due
    e.cash += amount - fee - tax
    e.totals.fees += fee
    e.totals.tax += tax
    e.holdings = e.holdings.filter((k) => k !== h)
    e.trades.push({ date, side: 'sell', id: h.id, name: h.name, units: h.units, price, amount: round2(amount), fee: round2(fee), reason: o.reason, profit: round2(profit), tax: round2(tax) })
    const taxText = tax > 0.005 ? ` נוכה מס ${nis(tax, 2)}.` : tax < -0.005 ? ` הוחזר מס ${nis(-tax, 2)} כנגד רווח קודם.` : ''
    lines.push({ tone: 'sell', id: h.id, name: h.name, text: `נמכרו ${num(h.units)} מניות בשער ${num(price)}: ${nis(amount, 2)}, עמלה ${nis(fee, 2)}. ${gainText(profit)} על הפוזיציה.${taxText}` })
  }

  // purchases: the quantity that was ordered, as far as the order's budget and the cash allow at today's price
  for (const o of e.orders.filter((o) => o.side === 'buy')) {
    const x = byId.get(o.id)
    if (!x || !usable(x)) { wait(o, 'אין נתוני מסחר מביזפורטל.'); continue }
    const price = x.stock.price!
    const planned = o.units ?? 0
    const units = Math.min(planned, maxUnits(Math.min(o.budget ?? 0, e.cash), price / 100))
    const amount = (units * price) / 100
    if (amount < RULES.minTrade) {
      e.avoid[o.id] = date
      lines.push({ tone: 'note', id: o.id, name: o.name, text: `פקודת הקנייה בוטלה: בשער של היום (${num(price)}) התקציב של ${nis(o.budget ?? 0)} לא מספיק לפוזיציה של ${nis(RULES.minTrade)} לפחות.` })
      continue
    }
    if (!liquid(x.stock, amount)) { wait(o, thin(x.stock, amount)); continue }
    const fee = commission(amount)
    e.cash -= amount + fee
    e.totals.fees += fee
    e.holdings.push({
      id: o.id, name: o.name, units, cost: amount + fee, buyPrice: price, buyDate: date, buyPotential: o.potential,
      period: x.result.latestPeriod, lastPrice: price, reviewPrice: price, offDays: 0, exDates: [],
    })
    e.trades.push({ date, side: 'buy', id: o.id, name: o.name, units, price, amount: round2(amount), fee: round2(fee), reason: o.reason })
    const fewer = units < planned ? ` הוזמנו ${num(planned)}; השער עלה מ-${num(o.planPrice ?? price)} והתקציב של הפקודה (${nis(o.budget ?? 0)}) הספיק לפחות.` : ''
    lines.push({ tone: 'buy', id: o.id, name: o.name, text: `נקנו ${num(units)} מניות בשער ${num(price)}: ${nis(amount, 2)} ועוד עמלה ${nis(fee, 2)}, סך הכול ${nis(amount + fee, 2)}.${fewer}` })
  }
  e.orders = keep
}

function fillControls(e: Experiment, date: string, lines: JournalLine[]) {
  for (const key of Object.keys(CONTROLS) as ControlKey[]) {
    const c = e.controls[key]
    if (c.buyDate || c.lastPrice == null) continue
    const price = c.lastPrice / 100
    const units = maxUnits(c.cash, price)
    if (units === 0) continue
    const fee = commission(units * price)
    c.units = units
    c.cash = round2(c.cash - units * price - fee)
    c.buyDate = date
    c.buyPrice = c.lastPrice
    c.fee = round2(fee)
    lines.push({ tone: 'note', text: `קבוצת הביקורת ${CONTROLS[key].label}: נקנו ${num(units)} יחידות של ${CONTROLS[key].name} בשער ${num(c.lastPrice)}, עמלה ${nis(fee, 2)}. נשארו ${nis(c.cash, 2)} במזומן.` })
  }
}

/** Dividends: a claim from the ex-date (when the price drops by it), cash on the payment date. */
function income(e: Experiment, market: Market, date: string, lines: JournalLine[]) {
  for (const h of e.holdings) {
    for (const ev of market.events[h.id] ?? []) {
      if (ev.exDate <= h.buyDate || ev.exDate > date || h.exDates.includes(ev.exDate)) continue
      h.exDates.push(ev.exDate)
      if (ev.kind === 'dividend' && ev.perShare != null) {
        const gross = (h.units * ev.perShare) / 100
        const amount = round2(gross * (1 - (ev.taxPct ?? RULES.taxRate * 100) / 100))
        const payDate = ev.payDate ?? ev.exDate
        e.receivables.push({ id: h.id, name: h.name, amount, exDate: ev.exDate, payDate })
        lines.push({ tone: 'income', id: h.id, name: h.name, text: `יום האקס לדיבידנד של ${num(ev.perShare)} אג׳ למניה: ${nis(gross, 2)} על ${num(h.units)} מניות, ${nis(amount, 2)} אחרי מס במקור. התשלום ב-${ltr(payDate.split('-').reverse().join('.'))}.` })
      } else {
        lines.push({ tone: 'note', id: h.id, name: h.name, text: `אירוע חברה שהניסוי לא יודע לחשב (${ev.label}). ייתכן שמספר המניות או השער השתנו; לבדוק ידנית.` })
      }
    }
  }
  for (const r of e.receivables.filter((r) => r.payDate <= date)) {
    e.cash += r.amount
    e.totals.dividends += r.amount
    lines.push({ tone: 'income', id: r.id, name: r.name, text: `התקבל דיבידנד: ${nis(r.amount, 2)} נכנסו למזומן.` })
  }
  e.receivables = e.receivables.filter((r) => r.payDate > date)
}

// ---------- the daily step ----------

function open(snap: Snapshot, market: Market, date: string, list: ScreenedStock[], replaced: boolean): Experiment {
  const control = (price: number | null): ControlPosition => ({ units: 0, cash: RULES.initial, buyDate: null, buyPrice: null, fee: 0, lastPrice: price, reviewPrice: price })
  const e: Experiment = {
    version: 2, startedAt: snap.takenAt, startDate: date, initial: RULES.initial, cash: RULES.initial,
    holdings: [], orders: [],
    controls: { sp500: control(market.sp500), ta125: control(market.ta125) },
    receivables: [],
    tax: { year: parseInt(date.slice(0, 4), 10), realized: 0, paid: 0 },
    totals: { fees: 0, dividends: 0, tax: 0 },
    marks: [], trades: [], journal: [], lastReviewDate: date,
    streak: Object.fromEntries(list.map((x) => [x.stock.id, 1])),
    avoid: {},
  }
  const lines: JournalLine[] = []
  const per = RULES.initial / RULES.positions
  const deep = list.filter((x) => liquid(x.stock, per) && affordable(x.stock, per))
  placeBuys(e, deep.slice(0, RULES.positions).map((x) => ({ x, reason: 'פתיחת התיק' })), e.cash, date, lines)
  const passed = list.slice(0, list.indexOf(deep[Math.min(RULES.positions, deep.length) - 1]) + 1).filter((x) => !deep.includes(x))
  const dear = passed.filter((x) => !affordable(x.stock, per))
  const skipped = passed.filter((x) => !dear.includes(x))
  if (dear.length)
    lines.push({ tone: 'note', text: `דילגנו על ${dear.map((x) => x.stock.name).join(', ')}: מניה אחת עולה יותר מהסכום לפוזיציה, ${nis(per)}.` })
  if (skipped.length)
    lines.push({ tone: 'note', text: `דילגנו על ${skipped.map((x) => x.stock.name).join(', ')}: מחזור המסחר היום קטן מדי לפקודה של ${nis(per)} (הפקודה לא יותר מ-${ltr(`${Math.round(RULES.maxShareOfTurnover * 100)}%`)} מהמחזור).` })
  lines.push({ tone: 'note', text: `קבוצות הביקורת: ${nis(RULES.initial)} לקרן ${CONTROLS.sp500.name} ו-${nis(RULES.initial)} לקרן ${CONTROLS.ta125.name}, באותו יום ובאותם תנאים: שער הנעילה, יחידות שלמות, עמלה של ${ltr('0.1%')} ולפחות ${nis(RULES.feeMin)}.` })
  if (replaced) lines.push({ tone: 'note', text: 'הניסוי הותחל מחדש בכללים מציאותיים. הגרסה הקודמת קנתה שברי מניות בשער שכבר היה ידוע, בלי עמלת מינימום, והתוצאות שלה נמחקו.' })
  e.journal.push({
    date, takenAt: snap.takenAt, kind: 'start',
    headline: `הניסוי נפתח: ${nis(RULES.initial)} במזומן, ופקודות קנייה ל-${e.orders.length} המניות הראשונות ברשימת הקנייה (מתוך ${list.length})`,
    lines,
  })
  mark(e, date)
  return e
}

export function step(prev: Experiment | null, snap: Snapshot, market: Market): { exp: Experiment; action: StepAction } {
  const date = israelDate(snap.takenAt)
  const list = buyList(snap)
  if (!prev || prev.version !== 2) return { exp: open(snap, market, date, list, !!prev), action: 'started' }

  const e: Experiment = structuredClone(prev)
  const byId = new Map(screenAll(snap.stocks).map((x) => [x.stock.id, x]))
  const priceOf = (id: number) => {
    const x = byId.get(id)
    return x && usable(x) ? x.stock.price! : null
  }

  // orders from before orders carried a quantity: size them, and say so in the journal
  const sized = sizeOrders(e, priceOf)
  if (sized.length && e.journal.length)
    e.journal.at(-1)!.lines.push({ tone: 'note', text: `כמויות לפקודות הקנייה, לפי השער האחרון: ${sized.map((o) => `${o.name} ${num(o.units!)} מניות (כ-${nis((o.units! * o.planPrice!) / 100)})`).join(', ')}.` })

  // A weekday on which nothing moved at all is an exchange holiday: nothing fills, nothing is decided.
  const funds = (Object.keys(CONTROLS) as ControlKey[]).map((k) => ({ c: e.controls[k], now: market[k] }))
  const still =
    funds.every(({ c, now }) => c.reviewPrice != null && now === c.reviewPrice) && e.holdings.every((h) => priceOf(h.id) === h.reviewPrice)
  const review = afterClose(snap.takenAt) && e.lastReviewDate !== date && !still

  for (const { c, now } of funds) if (now) c.lastPrice = now
  for (const h of e.holdings) h.lastPrice = priceOf(h.id) ?? h.lastPrice

  if (review) {
    const year = parseInt(date.slice(0, 4), 10)
    if (year !== e.tax.year) e.tax = { year, realized: Math.min(0, e.tax.realized), paid: 0 } // a loss carries into the new year
    const lines: JournalLine[] = []
    const before = e.trades.length

    fillOrders(e, byId, date, lines)
    fillControls(e, date, lines)
    income(e, market, date, lines)

    const selling = () => new Set(e.orders.filter((o) => o.side === 'sell').map((o) => o.id))
    const soldToday = new Set(e.trades.slice(before).filter((t) => t.side === 'sell').map((t) => t.id))

    for (const h of e.holdings) {
      const x = byId.get(h.id)
      if (!x || !usable(x)) {
        lines.push({ tone: 'note', id: h.id, name: h.name, text: 'אין נתונים מביזפורטל היום; השער האחרון נשמר ואין החלטה.' })
        continue
      }
      const price = x.stock.price!
      if (h.buyDate !== date && x.stock.changePct != null && !h.exDates.includes(date)) {
        const moved = price / h.reviewPrice - 1
        if (Math.abs(moved - x.stock.changePct / 100) > 0.03)
          lines.push({ tone: 'note', id: h.id, name: h.name, text: `השער זז ${pct(moved)} מאז הבדיקה הקודמת, אבל ביזפורטל מדווח שינוי יומי של ${pct(x.stock.changePct / 100)}. ייתכן פיצול, הטבה או יום שחסר; לבדוק ידנית.` })
      }
      h.reviewPrice = price
      if (selling().has(h.id)) continue

      const r = x.result
      const newReport = r.latestPeriod != null && r.latestPeriod !== h.period
      if (newReport) h.period = r.latestPeriod
      const report = newReport ? `דוח חדש (${r.latestPeriod}): ` : ''
      if (r.buy) {
        if (h.offDays > 0) lines.push({ tone: 'hold', id: h.id, name: h.name, text: `${report}חזרה לרשימת הקנייה, נשארת בתיק.` })
        else if (newReport) lines.push({ tone: 'hold', id: h.id, name: h.name, text: `${report}עדיין לקנות${r.potential != null ? `, פוטנציאל ${pct(r.potential)}` : ''}. נשארת בתיק.` })
        h.offDays = 0
        continue
      }
      h.offDays++
      const why = whyNot(x)
      if (h.offDays >= RULES.offListDays) {
        placeSell(e, h, date, `מחוץ לרשימת הקנייה ${RULES.offListDays} בדיקות ברצף: ${why}`, lines, `${report}${RULES.offListDays} בדיקות ברצף מחוץ לרשימת הקנייה. ${why}.`)
      } else {
        lines.push({ tone: 'watch', id: h.id, name: h.name, text: `${report}ירדה מרשימת הקנייה (בדיקה ${h.offDays} מתוך ${RULES.offListDays} לפני מכירה). ${why}.` })
      }
    }
    for (const { c } of funds) c.reviewPrice = c.lastPrice

    // only stocks that have stayed on the list long enough can be bought
    e.streak = Object.fromEntries(list.map((x) => [x.stock.id, (e.streak[x.stock.id] ?? 0) + 1]))
    const seasoned = list.filter((x) => e.streak[x.stock.id] >= RULES.onListDays)
    const held = new Set(e.holdings.map((h) => h.id))
    const ordered = () => new Set(e.orders.map((o) => o.id))
    const avoided = (id: number) => e.avoid[id] != null && (Date.parse(date) - Date.parse(e.avoid[id])) / 86_400_000 < RULES.avoidDays
    const free = (x: ScreenedStock) => !held.has(x.stock.id) && !ordered().has(x.stock.id) && !soldToday.has(x.stock.id) && !avoided(x.stock.id)
    const slotValue = portfolioValue(e) / RULES.positions // roughly what one position is worth
    const deep = (x: ScreenedStock) => liquid(x.stock, slotValue) && affordable(x.stock, slotValue)

    // swap: potential that has played out makes room for potential that has not
    const pot = (id: number) => byId.get(id)?.result.potential ?? null
    const weakest = e.holdings
      .filter((h) => h.offDays === 0 && pot(h.id) != null && !selling().has(h.id))
      .sort((a, b) => pot(a.id)! - pot(b.id)!)[0]
    const outside = list.filter((x) => free(x) && x.result.potential != null).sort((a, b) => b.result.potential! - a.result.potential!)
    const best = outside.find((x) => seasoned.includes(x) && deep(x))
    const fresh = outside.find((x) => deep(x) && !seasoned.includes(x))
    if (weakest && fresh && (!best || fresh.result.potential! > best.result.potential!) && fresh.result.potential! - pot(weakest.id)! >= RULES.swapGap)
      lines.push({ tone: 'note', id: fresh.stock.id, name: fresh.stock.name, text: `חדשה ברשימת הקנייה, פוטנציאל ${pct(fresh.result.potential)} (בדיקה ${e.streak[fresh.stock.id]} מתוך ${RULES.onListDays} לפני שאפשר לקנות).` })
    const picks: Pick[] = []
    if (weakest && best) {
      const gap = best.result.potential! - pot(weakest.id)!
      if (gap >= RULES.swapGap && e.orders.length === 0) {
        const was = weakest.buyPotential != null ? `נקנתה בפוטנציאל ${pct(weakest.buyPotential)}, נשאר ${pct(pot(weakest.id))}` : `נשאר פוטנציאל ${pct(pot(weakest.id))}`
        placeSell(e, weakest, date, `החלפה: ל-${best.stock.name} פוטנציאל גבוה ב-${Math.round(gap * 100)} נק׳`, lines, `החלפה לטובת ${best.stock.name}: ${was}, ול-${best.stock.name} ${pct(best.result.potential)}.`)
        picks.push({ x: best, reason: `במקום ${weakest.name}` })
      } else if (gap >= RULES.swapGap) {
        lines.push({ tone: 'note', text: `יש מקום להחלפה (${best.stock.name}, ${pct(best.result.potential)}, מול ${weakest.name}, ${pct(pot(weakest.id))}), אבל קודם ממתינים לביצוע הפקודות הפתוחות.` })
      } else if (gap > 0) {
        lines.push({ tone: 'note', text: `המועמדת הבאה מחוץ לתיק: ${best.stock.name} (פוטנציאל ${pct(best.result.potential)}) מול החלשה בתיק, ${weakest.name} (${pct(pot(weakest.id))}). פער של ${Math.round(gap * 100)} נק׳, פחות מ-${Math.round(RULES.swapGap * 100)}: לא מחליפים.` })
      } else {
        lines.push({ tone: 'note', text: `אין מה להחליף: למועמדת הטובה מחוץ לתיק, ${best.stock.name}, פוטנציאל ${pct(best.result.potential)}, לא יותר מהחלשה בתיק, ${weakest.name} (${pct(pot(weakest.id))}).` })
      }
    }

    // refill: open places get the next stocks on the list, paid from cash and from sales on their way
    const staying = e.holdings.filter((h) => !selling().has(h.id)).length
    const buying = e.orders.filter((o) => o.side === 'buy').length + picks.length
    const incoming = e.holdings
      .filter((h) => selling().has(h.id))
      .reduce((sum, h) => sum + (h.units * h.lastPrice) / 100 - commission((h.units * h.lastPrice) / 100), 0)
    const reserved = e.orders.reduce((sum, o) => sum + (o.side === 'buy' ? (o.budget ?? 0) : 0), 0)
    const available = e.cash + incoming - reserved
    let slots = RULES.positions - staying - buying
    if (slots > 0 && available / (slots + picks.length) >= RULES.minTrade) {
      for (const x of seasoned.filter(free).filter(deep)) {
        if (slots <= 0) break
        if (picks.some((k) => k.x === x)) continue
        picks.push({ x, reason: 'מקום פנוי בתיק' })
        slots--
      }
      if (slots > 0) lines.push({ tone: 'note', text: `${slots === 1 ? 'מקום אחד פנוי' : `${slots} מקומות פנויים`} בתיק, ואין ברשימת הקנייה מניה שאינה בתיק, ותיקה מספיק ונסחרת מספיק. המזומן ממתין.` })
    }
    placeBuys(e, picks, available, date, lines)

    const done = e.trades.slice(before)
    const names = (side: 'buy' | 'sell') => done.filter((t) => t.side === side).map((t) => t.name)
    const placed = e.orders.filter((o) => o.placed === date)
    const parts = [
      names('sell').length ? `נמכרו: ${names('sell').join(', ')}` : '',
      names('buy').length ? (names('buy').length > 4 ? `נקנו ${names('buy').length} מניות` : `נקנו: ${names('buy').join(', ')}`) : '',
      placed.length ? `פקודות חדשות: ${placed.map((o) => `${o.side === 'buy' ? 'קנייה' : 'מכירה'} ${o.name}`).join(', ')}` : '',
    ].filter(Boolean)
    const watching = e.holdings.filter((h) => h.offDays > 0 && !selling().has(h.id)).length
    const waiting = e.orders.length - placed.length
    const headline = parts.length
      ? parts.join(' · ')
      : waiting
        ? `אין פעולות. ${waiting === 1 ? 'פקודה אחת ממתינה' : `${waiting} פקודות ממתינות`} לביצוע`
        : watching
          ? `אין פעולות. ${watching === 1 ? 'מניה אחת' : `${watching} מניות`} במעקב לפני מכירה`
          : `אין פעולות. כל ${e.holdings.length} המניות עדיין ברשימת הקנייה`
    e.journal.push({ date, takenAt: snap.takenAt, kind: 'review', headline, lines })
    e.lastReviewDate = date
  }

  e.cash = round2(e.cash)
  e.totals = { fees: round2(e.totals.fees), dividends: round2(e.totals.dividends), tax: round2(e.totals.tax) }
  mark(e, date)
  return { exp: e, action: review ? 'reviewed' : 'marked' }
}
