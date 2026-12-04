// The experiment: ₪10,000 on paper in each of two portfolios run by the buy list (equal money
// per stock, and money by potential), against an S&P 500 fund and a TA-125 fund.
// State is written by the daily refresh (src/lib/experimentRun.ts); this page only reads it.
import Link from 'next/link'
import { ProfitChart } from '@/components/ProfitChart'
import {
  CONTROLS, RULES, commission, maxUnits, portfolioValue, receivablesValue, sizeOrders,
  type Book, type JournalEntry, type JournalLine, type Mark, type Tone,
} from '@/lib/experiment'
import { dayLabel, pct, price, shekel } from '@/lib/format'
import { screenAll, type ScreenedStock } from '@/lib/screen'
import { getExperiment, getSnapshot } from '@/lib/store'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'ניסוי' }

const TONE: Record<Tone, string> = { buy: 'קנייה', sell: 'מכירה', order: 'פקודה', hold: 'נשארת', watch: 'מעקב', income: 'דיבידנד', note: 'הערה' }
const JOURNAL_SHOWN = 30

const dayNo = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}
const signed = (v: number | null, digits = 2) => <span className={`num${v != null && v < 0 ? ' neg' : ''}`}>{pct(v, { digits })}</span>
const N = ({ children }: { children: React.ReactNode }) => <span className="num">{children}</span>

function Rules() {
  const p = (v: number) => <N>{Math.round(v * 100)}</N>
  return (
    <ol className="rules">
      <li>שני תיקים, אותן מניות ואותם כללים, <N>{shekel(RULES.initial)}</N> בכל אחד. ההבדל היחיד הוא איך הכסף מתחלק: בתיק השווה כל מניה מקבלת אותו סכום; בתיק לפי פוטנציאל מניה עם פוטנציאל כפול מקבלת סכום כפול, ולא יותר מ-{p(RULES.maxWeight)}% מהכסף למניה אחת. כך הניסוי בודק גם אם רשימת הקנייה עובדת וגם אם גודל הפוטנציאל חשוב.</li>
      <li>פתיחה: פקודות קנייה ל-{RULES.positions} המניות הראשונות ברשימת &quot;לקנות&quot; (לפי פוטנציאל), שנסחרות מספיק ושמניה אחת שלהן לא יקרה מדי.</li>
      <li>החלטה היום, ביצוע מחר: כל פקודה מתבצעת בשער הנעילה של יום המסחר הבא. אף עסקה לא נעשית בשער שכבר היה ידוע בזמן ההחלטה. חריגה אחת, לבקשת בעל האתר: פקודות הפתיחה בוצעו בשער הנעילה של יום הפתיחה.</li>
      <li>מניות שלמות בלבד. מספר המניות נקבע כשהפקודה נשלחת, לפי השער האחרון, והעודף מוסיף מניה אחת בכל פעם לפוזיציה שהכי רחוקה מהחלק שלה. אם השער עולה עד הביצוע, נקנות פחות מניות כך שהפקודה נשארת בתקציב שלה. מה שלא מספיק למניה נשאר במזומן.</li>
      <li>עמלה של <N>{RULES.feeRate * 100}%</N> ולפחות <N>{shekel(RULES.feeMin)}</N> על כל פקודה, כמו בחשבון מסחר עצמאי בבית השקעות. גם קבוצות הביקורת משלמות אותה.</li>
      <li>סחירות: פקודה מתבצעת רק אם היא לא יותר מ-{p(RULES.maxShareOfTurnover)}% ממחזור המסחר של המניה באותו יום. אחרת היא ממתינה ליום הבא. פקודת קנייה שלא התבצעה {RULES.buyOrderDays} ימי מסחר מתבטלת.</li>
      <li>כל ערב אחרי נעילת המסחר בתל אביב, כל מניה בכל תיק נבדקת מול הסינון של אותו יום. ההחלטות נרשמות ביומן.</li>
      <li>מכירה: מניה שנמצאת {RULES.offListDays} בדיקות ברצף מחוץ לרשימת הקנייה. קנייה: רק מניה שנמצאת {RULES.onListDays} בדיקות ברצף ברשימה. לא אחרי יום אחד, כי הרשימה מהבהבת מיום ליום ומכפיל הרווח בביזפורטל מתעדכן באיחור אחרי דוח חדש.</li>
      <li>החלפה: כשלמניה מחוץ לתיק יש פוטנציאל גבוה ב-{p(RULES.swapGap)} נקודות אחוז או יותר מהחלשה שבתיק, נשלחות פקודת מכירה לחלשה ופקודת קנייה לחזקה. לא בזמן שפקודות אחרות פתוחות.</li>
      <li>דוח רבעוני חדש לא משנה את הכללים: המניה נבדקת לפי האלגוריתם של הרבעון החדש, ונשארת כל עוד היא ברשימה.</li>
      <li>דיבידנד במזומן נזקף לתיק מיום האקס ונכנס למזומן ביום התשלום, אחרי המס שמנוכה במקור.</li>
      <li>מס רווחי הון: {p(RULES.taxRate)}% מהרווח מנוכה בכל מכירה ברווח, והפסד מקזז רווחים קודמים באותה שנה, כמו שעושה בית ההשקעות.</li>
      <li>קבוצות הביקורת קונות קרן סל אמיתית שנסחרת בתל אביב בשקלים, באותו יום ובאותם תנאים, ולא נוגעות בה: {CONTROLS.sp500.name} ו-{CONTROLS.ta125.name}. דמי הניהול של הקרנות כבר בתוך המחיר שלהן.</li>
      <li>מה עדיין לא מציאותי: שער הנעילה מתקבל גם כשהפקודה שלנו הייתה מזיזה אותו; פיצולים ומניות הטבה מסומנים ביומן לבדיקה ולא מחושבים; דמי טיפול חודשיים בחשבון לא נספרים (הם זהים לכל הקבוצות).</li>
    </ol>
  )
}

function Lines({ lines }: { lines: JournalLine[] }) {
  if (lines.length === 0) return null
  return (
    <ul className="j-lines">
      {lines.map((l, i) => (
        <li key={i} className={l.tone}>
          <span className="j-tone">{TONE[l.tone]}</span>
          <span>
            {l.id != null && (
              <>
                <Link href={`/stock/${l.id}`}>{l.name}</Link>:{' '}
              </>
            )}
            {l.text}
          </span>
        </li>
      ))}
    </ul>
  )
}

type Side = 'equal' | 'weighted'

/** One day in one portfolio's journal. */
function Entry({ entry, side, mark, prev, startDate }: { entry: JournalEntry; side: Side; mark?: Mark; prev?: Mark; startDate: string }) {
  const change = (k: 'portfolio' | 'weighted' | 'sp500' | 'ta125') => {
    const a = mark?.[k]
    const b = prev?.[k]
    return a != null && b != null ? a / b - 1 : null
  }
  const day = dayNo(entry.date) - dayNo(startDate)
  const headline = side === 'weighted' ? (entry.weightedHeadline ?? entry.headline) : entry.headline
  const lines = side === 'weighted' ? (entry.weighted ?? []) : entry.lines
  return (
    <li>
      <div className="j-date">
        <b className="num">{dayLabel(entry.date)}</b>
        <span>{day === 0 ? 'פתיחה' : <>יום <N>{day}</N></>}</span>
      </div>
      <div>
        <h3>{headline}</h3>
        {mark && prev && (
          <p className="j-day">
            <span>התיק {signed(change(side === 'weighted' ? 'weighted' : 'portfolio'))}</span>
            <span>S&amp;P 500 {signed(change('sp500'))}</span>
            <span>ת&quot;א 125 {signed(change('ta125'))}</span>
          </p>
        )}
        <Lines lines={lines} />
      </div>
    </li>
  )
}

/** One portfolio: its pending orders, then what it holds. */
function BookView({ book, weighted, initial, screened }: { book: Book; weighted: boolean; initial: number; screened: Map<number, ScreenedStock> }) {
  const total = portfolioValue(book)
  const owed = receivablesValue(book)
  const selling = new Set(book.orders.filter((o) => o.side === 'sell').map((o) => o.id))
  const holdings = book.holdings
    .map((h) => {
      const value = (h.units * h.lastPrice) / 100
      return { h, value, gain: value - h.cost, now: screened.get(h.id) }
    })
    .sort((a, b) => b.value - a.value)

  // orders stored before orders carried a quantity are sized here the way the next step will size them
  const view = structuredClone(book)
  sizeOrders(view, (id) => screened.get(id)?.stock.price ?? null)
  const orders = view.orders
  const buys = orders.filter((o) => o.side === 'buy' && o.units != null && o.planPrice != null)
  const amountOf = (o: (typeof orders)[number]) => (o.units! * o.planPrice!) / 100
  const buyAmount = buys.reduce((sum, o) => sum + amountOf(o), 0)
  const buyFees = buys.reduce((sum, o) => sum + commission(amountOf(o)), 0)
  const buyBudget = buys.reduce((sum, o) => sum + (o.budget ?? 0), 0)
  const byPrice = [...buys].sort((a, b) => b.planPrice! - a.planPrice!)
  const byAmount = [...buys].sort((a, b) => amountOf(b) - amountOf(a))
  const [dearest, cheapest] = [byPrice[0], byPrice.at(-1)]
  const [biggest, smallest] = [byAmount[0], byAmount.at(-1)]

  return (
    <section className="book">
      {orders.length > 0 && (
        <>
          <h2 className="sec">פקודות ממתינות</h2>
          {buys.length > 0 && !weighted && (
            <p className="xp-how">
              <N>{shekel(buyBudget)}</N> מתחלקים שווה בין <N>{buys.length}</N> {buys.length === 1 ? 'מניה' : 'מניות'}, כ-<N>{shekel(buyBudget / buys.length)}</N> לכל אחת.
              מספר המניות בכל פקודה הוא כמה מניות שלמות נכנסות בסכום הזה אחרי עמלה של <N>{shekel(RULES.feeMin)}</N>, לפי השער האחרון. מה שנשאר מוסיף מניה
              אחת בכל פעם לפוזיציה הקטנה ביותר.
              {dearest && cheapest && dearest !== cheapest && (
                <>
                  {' '}לכן {dearest.name}, ב-<N>{shekel(dearest.planPrice! / 100, 2)}</N> למניה, מקבלת <N>{price(dearest.units)}</N> מניות, ו{cheapest.name}, ב-
                  <N>{shekel(cheapest.planPrice! / 100, 2)}</N> למניה, מקבלת <N>{price(cheapest.units)}</N>.
                </>
              )}
            </p>
          )}
          {buys.length > 0 && weighted && (
            <p className="xp-how">
              <N>{shekel(buyBudget)}</N> מתחלקים בין <N>{buys.length}</N> {buys.length === 1 ? 'מניה' : 'מניות'} לפי הפוטנציאל של כל אחת: פוטנציאל כפול, סכום כפול, ולא יותר
              מ-<N>{Math.round(RULES.maxWeight * 100)}%</N> מהכסף למניה אחת.
              {biggest && smallest && biggest !== smallest && (
                <>
                  {' '}לכן {biggest.name}, עם פוטנציאל של <N>{pct(biggest.potential)}</N>, מקבלת כ-<N>{shekel(amountOf(biggest))}</N>, ו{smallest.name}, עם{' '}
                  <N>{pct(smallest.potential)}</N>, כ-<N>{shekel(amountOf(smallest))}</N>.
                </>
              )}
            </p>
          )}
          <div className="tablewrap scroll">
            <table className="fin hold">
              <thead>
                <tr>
                  <th>מניה</th>
                  <th>פקודה</th>
                  <th>מניות</th>
                  <th>שער אחרון</th>
                  <th>סכום משוער</th>
                  <th className="w">עמלה</th>
                  <th>חלק מהתיק</th>
                  <th className="w">פוטנציאל</th>
                  <th className="reason">סיבה</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const amount = o.units != null && o.planPrice != null ? (o.units * o.planPrice) / 100 : null
                  return (
                    <tr key={o.side + o.id}>
                      <td className="name"><Link href={`/stock/${o.id}`}>{o.name}</Link></td>
                      <td>{o.side === 'buy' ? 'קנייה' : 'מכירה'}</td>
                      <td className="num"><b>{price(o.units)}</b></td>
                      <td className="num">{price(o.planPrice)}</td>
                      <td className="num">{shekel(amount, 2)}</td>
                      <td className="num w">{amount != null ? shekel(commission(amount), 2) : '—'}</td>
                      <td className="num">{amount != null ? pct(amount / total, { signed: false }) : '—'}</td>
                      <td className="w">{o.potential != null ? <span className="num pot">{pct(o.potential)}</span> : ''}</td>
                      <td className="reason">{o.reason}{o.tries > 0 && <> · ממתינה <N>{o.tries}</N> ימי מסחר</>}</td>
                    </tr>
                  )
                })}
              </tbody>
              {buys.length > 1 && (
                <tfoot>
                  <tr className="total">
                    <td>סך הקניות</td>
                    <td /><td /><td />
                    <td className="num">{shekel(buyAmount, 2)}</td>
                    <td className="num w">{shekel(buyFees, 2)}</td>
                    <td className="num">{pct(buyAmount / total, { signed: false })}</td>
                    <td className="w" /><td className="reason" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <p className="note">
            הפקודות מתבצעות בשער הנעילה של יום המסחר הבא, אם מחזור המסחר במניה מספיק. הסכומים לפי השער האחרון; אם השער יעלה עד אז, ייקנו פחות מניות כך
            שכל פקודה תישאר בתקציב שלה.
            {buys.length > 0 && (
              <>
                {' '}אחרי הקניות והעמלות יישארו כ-<N>{shekel(Math.max(0, book.cash - buyAmount - buyFees), 2)}</N> במזומן.
              </>
            )}
          </p>
        </>
      )}

      <h2 className="sec">מה בתיק</h2>
      <div className="tablewrap scroll">
        <table className="fin hold">
          <thead>
            <tr>
              <th>מניה</th>
              <th>מניות</th>
              <th className="w">שער קנייה</th>
              <th className="w">שער אחרון</th>
              <th>שילמנו</th>
              <th>שווי היום</th>
              <th>רווח / הפסד</th>
              <th>חלק מהתיק</th>
              <th className="w">פוטנציאל: בקנייה, היום</th>
              <th>מצב</th>
            </tr>
          </thead>
          <tbody>
            {holdings.map(({ h, value, gain, now }) => (
              <tr key={h.id}>
                <td className="name"><Link href={`/stock/${h.id}`}>{h.name}</Link><small>נקנתה <N>{dayLabel(h.buyDate)}</N></small></td>
                <td className="num"><b>{price(h.units)}</b></td>
                <td className="num w">{price(h.buyPrice)}</td>
                <td className="num w">{price(h.lastPrice)}</td>
                <td className="num">{shekel(h.cost, 2)}</td>
                <td className="num">{shekel(value, 2)}</td>
                <td><span className={`num${gain < 0 ? ' neg' : ''}`}>{shekel(gain, 2)}</span> <small>{signed(gain / h.cost, 1)}</small></td>
                <td className="num">{pct(value / total, { signed: false })}</td>
                <td className="w">
                  <N>{pct(h.buyPotential)}</N>
                  {' ← '}
                  {now?.result.potential != null ? <span className={`num${now.result.potential > 0 ? ' pot' : ' neg'}`}>{pct(now.result.potential)}</span> : <N>—</N>}
                </td>
                <td className={`state${h.offDays > 0 || selling.has(h.id) ? ' off' : ''}`}>
                  {selling.has(h.id) ? (
                    'פקודת מכירה ממתינה'
                  ) : h.offDays > 0 ? (
                    <>מחוץ לרשימה, <N>{h.offDays}</N> מתוך <N>{RULES.offListDays}</N></>
                  ) : now && !now.stock.error ? (
                    'ברשימת הקנייה'
                  ) : (
                    'אין נתונים'
                  )}
                </td>
              </tr>
            ))}
            {holdings.length === 0 && (
              <tr><td colSpan={10} className="state">עוד אין מניות בתיק: הפקודות ממתינות לנעילה של יום המסחר הבא.</td></tr>
            )}
          </tbody>
          <tfoot>
            {owed > 0 && (
              <tr>
                <td>דיבידנד שטרם שולם</td>
                <td /><td className="w" /><td className="w" /><td />
                <td className="num">{shekel(owed, 2)}</td>
                <td /><td className="num">{pct(owed / total, { signed: false })}</td><td className="w" /><td />
              </tr>
            )}
            <tr>
              <td>מזומן</td>
              <td /><td className="w" /><td className="w" /><td />
              <td className="num">{shekel(book.cash, 2)}</td>
              <td /><td className="num">{pct(book.cash / total, { signed: false })}</td><td className="w" /><td />
            </tr>
            <tr className="total">
              <td>סך הכול</td>
              <td /><td className="w" /><td className="w" />
              <td className="num">{shekel(initial, 2)}</td>
              <td className="num">{shekel(total, 2)}</td>
              <td><span className={`num${total < initial ? ' neg' : ''}`}>{shekel(total - initial, 2)}</span> <small>{signed(total / initial - 1)}</small></td>
              <td /><td className="w" /><td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="note">
        שערים באגורות. &quot;שילמנו&quot; כולל את עמלת הקנייה, ולכן כל פוזיציה מתחילה בהפסד קטן. עד היום שילם התיק <N>{shekel(book.totals.fees, 2)}</N> עמלות
        ו-<N>{shekel(book.totals.tax, 2)}</N> מס רווחי הון, וקיבל <N>{shekel(book.totals.dividends, 2)}</N> דיבידנדים נטו.
      </p>
    </section>
  )
}

export default async function ExperimentPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const side: Side = (await searchParams).tab === 'weighted' ? 'weighted' : 'equal'
  const [exp, snap] = await Promise.all([getExperiment(), getSnapshot()])

  if (!exp || exp.version !== 2 || exp.marks.length === 0) {
    return (
      <div className="prose">
        <h1>הניסוי מתחיל בעדכון הבא</h1>
        <p>
          בעדכון הנתונים הבא ייפתחו שני תיקים על הנייר, <N>{shekel(RULES.initial)}</N> בכל אחד: פקודות קנייה ל-{RULES.positions} המניות הראשונות ברשימת
          &quot;לקנות&quot;, פעם בסכום שווה ופעם לפי הפוטנציאל. לצדם שתי קבוצות ביקורת באותו סכום, בקרן סל על S&amp;P 500 ובקרן סל על ת&quot;א 125. העדכון רץ
          כל ערב ב-22:00.
        </p>
        <h2>כללי הניסוי</h2>
        <Rules />
      </div>
    )
  }

  const last = exp.marks.at(-1)!
  const second = exp.weighted ?? null
  const days = dayNo(last.date) - dayNo(exp.startDate)
  const ret = (v: number) => v / exp.initial - 1
  const idle = exp.holdings.length === 0 && exp.trades.length === 0
  const lead = (mine: number, other: number, label: string) => {
    const diff = (mine - other) / exp.initial
    const pts = <N>{Math.abs(diff * 100).toFixed(1)}</N>
    return Math.abs(diff) < 0.0005 ? <>צמוד ל{label}</> : diff > 0 ? <>מקדים את {label} ב-{pts} נק׳</> : <>מפגר אחרי {label} ב-{pts} נק׳</>
  }

  const screened = new Map((snap ? screenAll(snap.stocks) : []).map((x) => [x.stock.id, x]))
  const markBy = new Map(exp.marks.map((m, i) => [m.date, { mark: m, prev: exp.marks[i - 1] }]))
  const shown: Side = side === 'weighted' && second ? 'weighted' : 'equal'
  const book = shown === 'weighted' ? second! : exp
  const journal = [...exp.journal].reverse().filter((j) => shown === 'equal' || j.weightedHeadline != null || (j.weighted?.length ?? 0) > 0)
  const trades = [...book.trades].reverse()
  const entry = (e: JournalEntry) => (
    <Entry key={e.date + e.kind} entry={e} side={shown} mark={markBy.get(e.date)?.mark} prev={markBy.get(e.date)?.prev} startDate={exp.startDate} />
  )
  const valueOf = (k: Side) => (k === 'weighted' ? (last.weighted ?? exp.initial) : last.portfolio)
  const tabs: { key: Side; label: string; href: string }[] = [
    { key: 'equal', label: 'התיק השווה', href: '/experiment' },
    ...(second ? [{ key: 'weighted' as const, label: 'התיק לפי פוטנציאל', href: '/experiment?tab=weighted' }] : []),
  ]

  return (
    <>
      <div className="head">
        <h1 className="count wide">
          <b className={`num${ret(valueOf(shown)) < 0 ? ' neg' : ''}`}>{pct(ret(valueOf(shown)), { digits: 2 })}</b>
          <span>{shown === 'weighted' ? 'התיק לפי פוטנציאל' : 'התיק השווה'}, מאז <N>{dayLabel(exp.startDate, true)}</N></span>
        </h1>
        <div className="funnel xp-strip" aria-label="שווי היום של שני התיקים ושל קבוצות הביקורת">
          <div>
            <b className="num">{shekel(last.portfolio)}</b>
            <i className="key" aria-hidden="true" />התיק השווה
          </div>
          {last.weighted != null && (
            <div>
              <b className="num">{shekel(last.weighted)}</b>
              <i className="key w" aria-hidden="true" />לפי פוטנציאל <small>{signed(ret(last.weighted))}</small>
            </div>
          )}
          <div>
            <b className="num">{shekel(last.sp500)}</b>
            <i className="key s" aria-hidden="true" />S&amp;P 500 <small>{signed(ret(last.sp500))}</small>
          </div>
          <div>
            <b className="num">{shekel(last.ta125)}</b>
            <i className="key t" aria-hidden="true" />ת&quot;א 125 <small>{signed(ret(last.ta125))}</small>
          </div>
          <div>
            <b className="num">{days}</b>ימים
          </div>
        </div>
      </div>

      <p className="xp-lede">
        {idle ? (
          <strong>
            הניסוי נפתח ב-<N>{dayLabel(exp.startDate, true)}</N>. כל הקבוצות עדיין במזומן: הפקודות מתבצעות בשער הנעילה של יום המסחר הבא.
          </strong>
        ) : (
          <strong>
            {days === 0 ? <>ביום הפתיחה</> : <>אחרי <N>{days}</N> ימים</>} התיק השווה {lead(last.portfolio, last.sp500, 'S&P 500')} ו{lead(last.portfolio, last.ta125, 'ת"א 125')}
            {last.weighted != null && <>, והתיק לפי פוטנציאל {lead(last.weighted, last.portfolio, 'התיק השווה')}</>}.
          </strong>
        )}{' '}
        <N>{shekel(exp.initial)}</N> על הנייר בכל אחת מארבע קבוצות: שני תיקים של מניות מרשימת &quot;לקנות&quot; לפי <a href="#rules">כללים קבועים</a> (באחד סכום
        שווה לכל מניה, בשני סכום לפי הפוטנציאל שלה), קרן סל על S&amp;P 500 וקרן סל על ת&quot;א 125. מניות שלמות, עמלות, מס ודיבידנדים כמו בחשבון אמיתי.
        כסף וירטואלי, לא המלצת השקעה.
      </p>

      <section className="chartpanel" aria-label="שווי ארבע הקבוצות לאורך זמן">
        <ProfitChart points={exp.marks} initial={exp.initial} />
      </section>
      <details className="fold">
        <summary>הנתונים בטבלה</summary>
        <div className="tablewrap scroll">
          <table className="fin hold">
            <thead>
              <tr><th>תאריך</th><th>התיק השווה</th><th>לפי פוטנציאל</th><th>S&amp;P 500</th><th>ת&quot;א 125</th></tr>
            </thead>
            <tbody>
              {[...exp.marks].reverse().map((m) => (
                <tr key={m.date}>
                  <td className="num">{dayLabel(m.date, true)}</td>
                  <td className="num">{shekel(m.portfolio, 2)}</td>
                  <td className="num">{shekel(m.weighted, 2)}</td>
                  <td className="num">{shekel(m.sp500, 2)}</td>
                  <td className="num">{shekel(m.ta125, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <nav className="tabs xp-tabs" aria-label="איזה תיק להציג">
        {tabs.map((t) => (
          <Link key={t.key} href={t.href} scroll={false} aria-current={t.key === shown ? 'page' : undefined}>
            {t.label}
            <span className="n">
              <N>{shekel(valueOf(t.key))}</N> {signed(ret(valueOf(t.key)))}
            </span>
          </Link>
        ))}
      </nav>
      <p className="xp-tabnote">
        {shown === 'weighted'
          ? <>אותן מניות ואותם כללים כמו בתיק השווה, אבל הכסף מתחלק לפי הפוטנציאל של כל מניה, ולא יותר מ-<N>{Math.round(RULES.maxWeight * 100)}%</N> למניה אחת.</>
          : <>כל מניה מקבלת סכום שווה.</>}{' '}
        הגרף למעלה מציג תמיד את ארבע הקבוצות.
      </p>

      <div className="xp-panel">
        <BookView book={book} weighted={shown === 'weighted'} initial={exp.initial} screened={screened} />

        <section className="xp-sec">
          <h2 className="sec">יומן</h2>
          <ol className="journal">{journal.slice(0, JOURNAL_SHOWN).map(entry)}</ol>
          {journal.length > JOURNAL_SHOWN && (
            <details className="j-more">
              <summary>ימים קודמים (<N>{journal.length - JOURNAL_SHOWN}</N>)</summary>
              <ol className="journal" style={{ marginTop: 8 }}>{journal.slice(JOURNAL_SHOWN).map(entry)}</ol>
            </details>
          )}
        </section>

        {trades.length > 0 && (
          <details className="fold xp-sec">
            <summary>כל העסקאות של התיק (<N>{trades.length}</N>)</summary>
            <div className="tablewrap scroll">
              <table className="fin hold">
                <thead>
                  <tr><th>תאריך</th><th>פעולה</th><th>מניה</th><th>מניות</th><th>שער</th><th>סכום</th><th>עמלה</th><th>רווח</th><th>מס</th></tr>
                </thead>
                <tbody>
                  {trades.map((t, i) => (
                    <tr key={i} title={t.reason}>
                      <td className="num">{dayLabel(t.date, true)}</td>
                      <td>{t.side === 'buy' ? 'קנייה' : 'מכירה'}</td>
                      <td className="name"><Link href={`/stock/${t.id}`}>{t.name}</Link></td>
                      <td className="num">{price(t.units)}</td>
                      <td className="num">{price(t.price)}</td>
                      <td className="num">{shekel(t.amount, 2)}</td>
                      <td className="num">{shekel(t.fee, 2)}</td>
                      <td>{t.profit != null ? <span className={`num${t.profit < 0 ? ' neg' : ''}`}>{shekel(t.profit, 2)}</span> : ''}</td>
                      <td className="num">{t.tax != null ? shekel(t.tax, 2) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>

      <section className="xp-sec">
        <h2 className="sec">קבוצות הביקורת</h2>
        <div className="tablewrap scroll">
          <table className="fin hold">
            <thead>
              <tr><th>קרן סל</th><th>יחידות</th><th className="w">שער קנייה</th><th>שער אחרון</th><th>שילמנו</th><th>מזומן</th><th>שווי היום</th></tr>
            </thead>
            <tbody>
              {(['sp500', 'ta125'] as const).map((k) => {
                const c = exp.controls[k]
                const plan = !c.buyDate && c.lastPrice != null ? maxUnits(c.cash, c.lastPrice / 100) : null
                return (
                  <tr key={k}>
                    <td className="name">{CONTROLS[k].name}{!c.buyDate && <small>פקודת קנייה ממתינה</small>}</td>
                    <td className="num"><b>{c.buyDate ? price(c.units) : plan != null ? `כ-${price(plan)}` : '—'}</b></td>
                    <td className="num w">{price(c.buyPrice)}</td>
                    <td className="num">{price(c.lastPrice)}</td>
                    <td className="num">
                      {c.buyDate && c.buyPrice != null
                        ? shekel((c.units * c.buyPrice) / 100 + c.fee, 2)
                        : plan != null && c.lastPrice != null
                          ? `כ-${shekel((plan * c.lastPrice) / 100 + commission((plan * c.lastPrice) / 100), 2)}`
                          : '—'}
                    </td>
                    <td className="num">{shekel(c.cash, 2)}</td>
                    <td className="num">{shekel(last[k], 2)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="note">כל קבוצה קונה כמה יחידות שלמות שנכנסות ב-<N>{shekel(exp.initial)}</N> אחרי העמלה, באותו יום שבו נקנות המניות, ולא נוגעת בהן יותר.</p>
      </section>

      <section className="xp-sec" id="rules">
        <h2 className="sec">כללי הניסוי</h2>
        <Rules />
      </section>

    </>
  )
}
