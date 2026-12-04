// The paper-portfolio experiment: 10,000 virtual ₪ managed by the screener's own buy list,
// against two control groups that sit in the S&P 500 and in TA-125 the whole time.
//
// Pure logic, no I/O: `step` takes yesterday's state, today's snapshot and today's index
// quotes, and returns the new state. The refresh job calls it once per snapshot.
//
// Rulebook v1 (also shown on the /experiment page):
//   start    buy the top 10 of the buy list, equal money in each
//   daily    after the Tel Aviv close, review every holding against that day's snapshot
//   sell     a holding that is off the buy list on 3 consecutive reviews
//   buy      only a stock that has been on the buy list for 3 consecutive reviews
//            (3, not 1, both ways: the list flickers from day to day, and Bizportal's
//            P/E lags a new report by a day or two)
//   swap     when the best stock we don't hold has a potential at least 15 points above
//            the weakest one we do: sell the weak one, buy the strong one (one swap a day)
//   refill   free cash goes to the highest-ranked buy-list stocks we don't hold yet
//   costs    0.1% commission on every trade after the opening (the opening purchase is the
//            same in all three groups, so it is left free and everyone starts at ₪10,000)
//   prices   the snapshot's price (the day's close); fractional units allowed
import { pct as rawPct } from './format'
import { screenAll, type ScreenedStock } from './screen'
import type { Snapshot } from './types'

export const RULES = {
  initial: 10_000, // ₪
  positions: 10,
  feeRate: 0.001,
  offListDays: 3,
  onListDays: 3,
  swapGap: 0.15, // potential, as a ratio: 15 percentage points
  minTrade: 100, // ₪; smaller leftovers stay in cash
} as const

export interface Holding {
  id: number
  name: string
  units: number
  cost: number // ₪ paid, commission included
  buyPrice: number // agorot
  buyDate: string // YYYY-MM-DD
  buyPotential: number | null
  period: string | null // latest reported quarter the last time we looked
  lastPrice: number // agorot, latest snapshot
  reviewPrice: number // agorot, at the last daily review
  offDays: number // consecutive reviews off the buy list
}

export interface ControlPosition {
  units: number
  startLevel: number // ₪ per unit at the start
}

export interface Levels {
  sp500: number // index points, USD
  usdIls: number
  ta125: number // index points
}

export interface Mark {
  date: string // YYYY-MM-DD, Israel
  portfolio: number // ₪
  sp500: number // ₪
  ta125: number // ₪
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
  profit?: number // ₪, on a sale: proceeds minus what the position cost
}

export type Tone = 'buy' | 'sell' | 'hold' | 'watch' | 'note'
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
  version: 1
  startedAt: string
  startDate: string
  initial: number
  cash: number
  holdings: Holding[]
  controls: { sp500: ControlPosition; ta125: ControlPosition }
  levels: Levels // last known index levels
  marks: Mark[] // one per day, oldest first
  trades: Trade[] // oldest first
  journal: JournalEntry[] // oldest first
  lastReviewDate: string | null
  streak: Record<string, number> // stock id → consecutive reviews on the buy list
}

/** Today's quotes; a null means the source failed and the last known level is used. */
export type Quotes = { [K in keyof Levels]: number | null }

export type StepAction = 'started' | 'reviewed' | 'marked' | 'waiting'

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
 * Monday–Friday, to about 17:25 (14:00 on Friday). Decisions are only made on closing prices.
 */
export function afterClose(iso: string): boolean {
  const { weekday, minutes } = israelParts(iso)
  if (weekday === 'Sat' || weekday === 'Sun') return false
  return minutes >= (weekday === 'Fri' ? 14 * 60 + 30 : 17 * 60 + 45)
}

// ---------- helpers ----------

const round2 = (v: number) => Math.round(v * 100) / 100
// Numbers inside Hebrew sentences are wrapped in left-to-right isolates, so signs and % stay put.
const ltr = (s: string) => `⁦${s}⁩`
const pct = (...a: Parameters<typeof rawPct>) => ltr(rawPct(...a))
const shekels = (v: number) => ltr(`₪${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(v))}`)
const usable = (x: ScreenedStock) => !x.stock.error && x.stock.price != null && x.stock.price > 0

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
export const portfolioValue = (e: Experiment) => e.cash + holdingsValue(e)
export function controlValues(e: Experiment): { sp500: number; ta125: number } {
  return {
    sp500: e.controls.sp500.units * e.levels.sp500 * e.levels.usdIls,
    ta125: e.controls.ta125.units * e.levels.ta125,
  }
}

function buy(e: Experiment, x: ScreenedStock, budget: number, date: string, reason: string, feeRate: number): Trade {
  const price = x.stock.price!
  const fee = (budget * feeRate) / (1 + feeRate)
  const amount = budget - fee
  const units = amount / (price / 100)
  e.cash -= budget
  e.holdings.push({
    id: x.stock.id, name: x.stock.name, units, cost: budget, buyPrice: price, buyDate: date,
    buyPotential: x.result.potential, period: x.result.latestPeriod, lastPrice: price, reviewPrice: price, offDays: 0,
  })
  const t: Trade = { date, side: 'buy', id: x.stock.id, name: x.stock.name, units, price, amount: round2(amount), fee: round2(fee), reason }
  e.trades.push(t)
  return t
}

function sell(e: Experiment, h: Holding, date: string, reason: string): Trade {
  const amount = (h.units * h.lastPrice) / 100
  const fee = amount * RULES.feeRate
  e.cash += amount - fee
  e.holdings = e.holdings.filter((o) => o !== h)
  const t: Trade = {
    date, side: 'sell', id: h.id, name: h.name, units: h.units, price: h.lastPrice,
    amount: round2(amount), fee: round2(fee), reason, profit: round2(amount - fee - h.cost),
  }
  e.trades.push(t)
  return t
}

/** Spend free cash on the best buy-list stocks we don't hold, equal money per open slot. */
function refill(e: Experiment, list: ScreenedStock[], date: string, skip: Set<number>, lines: JournalLine[], reason: string, opts: { noteLeftover?: boolean; feeRate?: number } = {}) {
  const { noteLeftover = true, feeRate = RULES.feeRate } = opts
  const held = new Set(e.holdings.map((h) => h.id))
  const candidates = list.filter((x) => !held.has(x.stock.id) && !skip.has(x.stock.id))
  let slots = RULES.positions - e.holdings.length
  for (const x of candidates) {
    if (slots <= 0 || e.cash < RULES.minTrade) break
    const budget = e.cash / slots
    if (budget < RULES.minTrade) break
    const t = buy(e, x, budget, date, reason, feeRate)
    slots--
    const pot = x.result.potential != null ? `פוטנציאל ${pct(x.result.potential)}` : `שינוי ברווח ${pct(x.result.profitGrowth)}`
    lines.push({ tone: 'buy', id: t.id, name: t.name, text: `נקנתה ב-${shekels(budget)} (${reason}). ${pot}, מכפיל ${x.stock.pe}.` })
  }
  if (noteLeftover && slots > 0 && e.cash >= RULES.minTrade)
    lines.push({ tone: 'note', text: `אין ברשימת הקנייה מניות נוספות שאינן בתיק; ${shekels(e.cash)} נשארים במזומן.` })
}

function mark(e: Experiment, date: string) {
  const c = controlValues(e)
  const m: Mark = { date, portfolio: round2(portfolioValue(e)), sp500: round2(c.sp500), ta125: round2(c.ta125) }
  const i = e.marks.findIndex((x) => x.date === date)
  if (i >= 0) e.marks[i] = m
  else e.marks.push(m)
}

// ---------- the daily step ----------

export function step(prev: Experiment | null, snap: Snapshot, quotes: Quotes): { exp: Experiment | null; action: StepAction; note?: string } {
  const date = israelDate(snap.takenAt)
  const list = buyList(snap)

  if (!prev) {
    const { sp500, usdIls, ta125 } = quotes
    if (!sp500 || !usdIls || !ta125) return { exp: null, action: 'waiting', note: 'index quotes unavailable; the experiment starts on the next refresh' }
    if (list.length === 0) return { exp: null, action: 'waiting', note: 'buy list is empty; the experiment starts when it is not' }

    const e: Experiment = {
      version: 1, startedAt: snap.takenAt, startDate: date, initial: RULES.initial, cash: RULES.initial,
      holdings: [],
      controls: {
        sp500: { units: RULES.initial / (sp500 * usdIls), startLevel: sp500 * usdIls },
        ta125: { units: RULES.initial / ta125, startLevel: ta125 },
      },
      levels: { sp500, usdIls, ta125 },
      marks: [], trades: [], journal: [], lastReviewDate: date,
      streak: Object.fromEntries(list.map((x) => [x.stock.id, 1])),
    }
    const lines: JournalLine[] = []
    refill(e, list, date, new Set(), lines, 'פתיחת התיק', { feeRate: 0 })
    lines.push({
      tone: 'note',
      text: `קבוצות הביקורת: ${shekels(RULES.initial)} במדד S&P 500 (${sp500.toLocaleString('en-US')} נק׳, דולר ${usdIls}) ו-${shekels(RULES.initial)} במדד ת"א 125 (${ta125.toLocaleString('en-US')} נק׳). קניית הפתיחה בלי עמלה בשלוש הקבוצות; מכאן 0.1% על כל קנייה ומכירה.`,
    })
    e.journal.push({
      date, takenAt: snap.takenAt, kind: 'start',
      headline: `התיק נפתח: ${shekels(RULES.initial)} ב-${e.holdings.length} המניות הראשונות ברשימת הקנייה (מתוך ${list.length}), סכום שווה בכל אחת`,
      lines,
    })
    mark(e, date)
    return { exp: e, action: 'started' }
  }

  const e: Experiment = structuredClone(prev)
  e.levels = { sp500: quotes.sp500 || e.levels.sp500, usdIls: quotes.usdIls || e.levels.usdIls, ta125: quotes.ta125 || e.levels.ta125 }
  const byId = new Map(screenAll(snap.stocks).map((x) => [x.stock.id, x]))

  // prices move every snapshot; decisions only once a day, on the close
  const review = afterClose(snap.takenAt) && e.lastReviewDate !== date
  const lines: JournalLine[] = []
  const sold = new Set<number>()
  const before = e.trades.length

  for (const h of [...e.holdings]) {
    const x = byId.get(h.id)
    if (!x || !usable(x)) {
      if (review) lines.push({ tone: 'note', id: h.id, name: h.name, text: 'אין נתונים מביזפורטל היום; השער האחרון נשמר ואין החלטה.' })
      continue
    }
    const price = x.stock.price!
    if (review && x.stock.changePct != null) {
      const moved = price / h.reviewPrice - 1
      if (Math.abs(moved - x.stock.changePct / 100) > 0.03)
        lines.push({ tone: 'note', id: h.id, name: h.name, text: `השער זז ${pct(moved)} מאז הבדיקה הקודמת, אבל ביזפורטל מדווח שינוי יומי של ${pct(x.stock.changePct / 100)}. ייתכן דיבידנד, פיצול או יום שחסר; לבדוק ידנית.` })
    }
    h.lastPrice = price
    if (!review) continue
    h.reviewPrice = price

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
      const t = sell(e, h, date, `מחוץ לרשימת הקנייה ${RULES.offListDays} בדיקות ברצף: ${why}`)
      sold.add(h.id)
      lines.push({ tone: 'sell', id: h.id, name: h.name, text: `${report}נמכרה: ${RULES.offListDays} בדיקות ברצף מחוץ לרשימת הקנייה. ${why}. ${t.profit! >= 0 ? 'רווח' : 'הפסד'} ${shekels(Math.abs(t.profit!))} על הפוזיציה.` })
    } else {
      lines.push({ tone: 'watch', id: h.id, name: h.name, text: `${report}ירדה מרשימת הקנייה (בדיקה ${h.offDays} מתוך ${RULES.offListDays} לפני מכירה). ${why}.` })
    }
  }

  if (review) {
    // swap: potential that has played out makes room for potential that has not
    const held = new Set(e.holdings.map((h) => h.id))
    const pot = (id: number) => byId.get(id)?.result.potential ?? null
    const weakest = e.holdings
      .filter((h) => h.offDays === 0 && pot(h.id) != null)
      .sort((a, b) => pot(a.id)! - pot(b.id)!)[0]
    // only stocks that have stayed on the list long enough can be bought
    e.streak = Object.fromEntries(list.map((x) => [x.stock.id, (e.streak[x.stock.id] ?? 0) + 1]))
    const seasoned = list.filter((x) => e.streak[x.stock.id] >= RULES.onListDays)
    const outside = list.filter((x) => !held.has(x.stock.id) && x.result.potential != null).sort((a, b) => b.result.potential! - a.result.potential!)
    const best = outside.find((x) => seasoned.includes(x))
    const fresh = outside[0]
    if (weakest && fresh && fresh !== best && fresh.result.potential! - pot(weakest.id)! >= RULES.swapGap)
      lines.push({ tone: 'note', id: fresh.stock.id, name: fresh.stock.name, text: `חדשה ברשימת הקנייה, פוטנציאל ${pct(fresh.result.potential)} (בדיקה ${e.streak[fresh.stock.id]} מתוך ${RULES.onListDays} לפני שאפשר לקנות).` })
    if (weakest && best) {
      const gap = best.result.potential! - pot(weakest.id)!
      const cmp = `${best.stock.name} (פוטנציאל ${pct(best.result.potential)}) מול החלשה בתיק, ${weakest.name} (${pct(pot(weakest.id))})`
      if (gap >= RULES.swapGap) {
        const was = weakest.buyPotential != null ? `נקנתה בפוטנציאל ${pct(weakest.buyPotential)}, נשאר ${pct(pot(weakest.id))}` : `נשאר פוטנציאל ${pct(pot(weakest.id))}`
        const t = sell(e, weakest, date, `החלפה: ל-${best.stock.name} פוטנציאל גבוה ב-${Math.round(gap * 100)} נק׳`)
        sold.add(weakest.id)
        lines.push({ tone: 'sell', id: weakest.id, name: weakest.name, text: `נמכרה לטובת ${best.stock.name}: ${was}, ול-${best.stock.name} ${pct(best.result.potential)}. ${t.profit! >= 0 ? 'רווח' : 'הפסד'} ${shekels(Math.abs(t.profit!))} על הפוזיציה.` })
        refill(e, [best], date, sold, lines, `במקום ${weakest.name}`, { noteLeftover: false })
      } else if (gap > 0) {
        lines.push({ tone: 'note', text: `המועמדת הבאה מחוץ לתיק: ${cmp}. פער של ${Math.round(gap * 100)} נק׳, פחות מ-${Math.round(RULES.swapGap * 100)}: לא מחליפים.` })
      } else {
        lines.push({ tone: 'note', text: `אין מה להחליף: למועמדת הטובה מחוץ לתיק, ${best.stock.name}, פוטנציאל ${pct(best.result.potential)}, לא יותר מהחלשה בתיק, ${weakest.name} (${pct(pot(weakest.id))}).` })
      }
    }
    refill(e, seasoned, date, sold, lines, 'מזומן פנוי')

    const sells = e.trades.slice(before).filter((t) => t.side === 'sell').map((t) => t.name)
    const buys = e.trades.slice(before).filter((t) => t.side === 'buy').map((t) => t.name)
    const watching = e.holdings.filter((h) => h.offDays > 0).length
    const headline =
      sells.length || buys.length
        ? [sells.length ? `נמכרו: ${sells.join(', ')}` : '', buys.length ? `נקנו: ${buys.join(', ')}` : ''].filter(Boolean).join(' · ')
        : watching
          ? `אין פעולות. ${watching === 1 ? 'מניה אחת' : `${watching} מניות`} במעקב לפני מכירה`
          : `אין פעולות. כל ${e.holdings.length} המניות עדיין ברשימת הקנייה`
    e.journal.push({ date, takenAt: snap.takenAt, kind: 'review', headline, lines })
    e.lastReviewDate = date
  }

  mark(e, date)
  return { exp: e, action: review ? 'reviewed' : 'marked' }
}
