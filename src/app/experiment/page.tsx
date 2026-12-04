// The experiment: ₪10,000 on paper, managed by the buy list, against an S&P 500 fund and a TA-125 fund.
// State is written by the daily refresh (src/lib/experimentRun.ts); this page only reads it.
import Link from 'next/link'
import { ProfitChart } from '@/components/ProfitChart'
import { CONTROLS, RULES, portfolioValue, receivablesValue, type JournalEntry, type Mark, type Tone } from '@/lib/experiment'
import { dayLabel, pct, price, shekel } from '@/lib/format'
import { screenAll } from '@/lib/screen'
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
      <li>פתיחה: פקודות קנייה ל-{RULES.positions} המניות הראשונות ברשימת &quot;לקנות&quot; (לפי פוטנציאל), סכום שווה לכל אחת. הפוטנציאל מדרג את המניות אבל לא קובע כמה לשים בכל אחת: הוא אומדן רועש, ופיזור שווה מגן מפני טעות במניה אחת.</li>
      <li>החלטה היום, ביצוע מחר: כל פקודה מתבצעת בשער הנעילה של יום המסחר הבא. אף עסקה לא נעשית בשער שכבר היה ידוע בזמן ההחלטה.</li>
      <li>מניות שלמות בלבד. הכסף מתחלק שווה ככל שמניות שלמות מאפשרות, והעודף מוסיף מניה אחת בכל פעם לפוזיציה הקטנה ביותר. מה שלא מספיק למניה נשאר במזומן.</li>
      <li>עמלה של <N>{RULES.feeRate * 100}%</N> ולפחות <N>{shekel(RULES.feeMin)}</N> על כל פקודה, כמו בחשבון מסחר עצמאי בבית השקעות. גם קבוצות הביקורת משלמות אותה.</li>
      <li>סחירות: פקודה מתבצעת רק אם היא לא יותר מ-{p(RULES.maxShareOfTurnover)}% ממחזור המסחר של המניה באותו יום. אחרת היא ממתינה ליום הבא. פקודת קנייה שלא התבצעה {RULES.buyOrderDays} ימי מסחר מתבטלת, ולמניה שנסחרת מעט מדי ביום ההחלטה לא נשלחת פקודה.</li>
      <li>כל ערב אחרי נעילת המסחר בתל אביב, כל מניה בתיק נבדקת מול הסינון של אותו יום. ההחלטות נרשמות ביומן.</li>
      <li>מכירה: מניה שנמצאת {RULES.offListDays} בדיקות ברצף מחוץ לרשימת הקנייה. קנייה: רק מניה שנמצאת {RULES.onListDays} בדיקות ברצף ברשימה. לא אחרי יום אחד, כי הרשימה מהבהבת מיום ליום ומכפיל הרווח בביזפורטל מתעדכן באיחור אחרי דוח חדש.</li>
      <li>החלפה: כשלמניה מחוץ לתיק יש פוטנציאל גבוה ב-{p(RULES.swapGap)} נקודות אחוז או יותר מהחלשה שבתיק, נשלחות פקודת מכירה לחלשה ופקודת קנייה לחזקה. לא בזמן שפקודות אחרות פתוחות.</li>
      <li>דוח רבעוני חדש לא משנה את הכללים: המניה נבדקת לפי האלגוריתם של הרבעון החדש, ונשארת כל עוד היא ברשימה.</li>
      <li>דיבידנד במזומן נזקף לתיק מיום האקס ונכנס למזומן ביום התשלום, אחרי המס שמנוכה במקור.</li>
      <li>מס רווחי הון: {p(RULES.taxRate)}% מהרווח מנוכה בכל מכירה ברווח, והפסד מקזז רווחים קודמים באותה שנה, כמו שעושה בית ההשקעות.</li>
      <li>קבוצות הביקורת קונות קרן סל אמיתית שנסחרת בתל אביב בשקלים, באותו יום ובאותם תנאים, ולא נוגעות בה: {CONTROLS.sp500.name} ו-{CONTROLS.ta125.name}. דמי הניהול של הקרנות כבר בתוך המחיר שלהן.</li>
      <li>מה עדיין לא מציאותי: שער הנעילה מתקבל גם כשהפקודה שלנו הייתה מזיזה אותו; פיצולים ומניות הטבה מסומנים ביומן לבדיקה ולא מחושבים; דמי טיפול חודשיים בחשבון לא נספרים (הם זהים לשלוש הקבוצות).</li>
    </ol>
  )
}

function Entry({ entry, mark, prev, startDate }: { entry: JournalEntry; mark?: Mark; prev?: Mark; startDate: string }) {
  const change = (k: 'portfolio' | 'sp500' | 'ta125') => (mark && prev ? mark[k] / prev[k] - 1 : null)
  const day = dayNo(entry.date) - dayNo(startDate)
  return (
    <li>
      <div className="j-date">
        <b className="num">{dayLabel(entry.date)}</b>
        <span>{day === 0 ? 'פתיחה' : <>יום <N>{day}</N></>}</span>
      </div>
      <div>
        <h3>{entry.headline}</h3>
        {mark && prev && (
          <p className="j-day">
            <span>התיק {signed(change('portfolio'))}</span>
            <span>S&amp;P 500 {signed(change('sp500'))}</span>
            <span>ת&quot;א 125 {signed(change('ta125'))}</span>
          </p>
        )}
        {entry.lines.length > 0 && (
          <ul className="j-lines">
            {entry.lines.map((l, i) => (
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
        )}
      </div>
    </li>
  )
}

export default async function ExperimentPage() {
  const [exp, snap] = await Promise.all([getExperiment(), getSnapshot()])

  if (!exp || exp.version !== 2 || exp.marks.length === 0) {
    return (
      <div className="prose">
        <h1>הניסוי מתחיל בעדכון הבא</h1>
        <p>
          בעדכון הנתונים הבא ייפתח תיק על הנייר של <N>{shekel(RULES.initial)}</N>: פקודות קנייה ל-{RULES.positions} המניות הראשונות ברשימת
          &quot;לקנות&quot;, ולצדו שתי קבוצות ביקורת באותו סכום, בקרן סל על S&amp;P 500 ובקרן סל על ת&quot;א 125. העדכון רץ כל ערב ב-22:00.
        </p>
        <h2>כללי הניסוי</h2>
        <Rules />
      </div>
    )
  }

  const last = exp.marks.at(-1)!
  const days = dayNo(last.date) - dayNo(exp.startDate)
  const ret = (v: number) => v / exp.initial - 1
  const invested = exp.holdings.length > 0
  const lead = (other: number, label: string) => {
    const diff = (last.portfolio - other) / exp.initial
    const pts = <N>{Math.abs(diff * 100).toFixed(1)}</N>
    return Math.abs(diff) < 0.0005 ? <>צמוד ל-{label}</> : diff > 0 ? <>מקדים את {label} ב-{pts} נק׳</> : <>מפגר אחרי {label} ב-{pts} נק׳</>
  }

  const screened = new Map((snap ? screenAll(snap.stocks) : []).map((x) => [x.stock.id, x]))
  const total = portfolioValue(exp)
  const owed = receivablesValue(exp)
  const selling = new Set(exp.orders.filter((o) => o.side === 'sell').map((o) => o.id))
  const holdings = exp.holdings
    .map((h) => ({ h, value: (h.units * h.lastPrice) / 100, change: h.lastPrice / h.buyPrice - 1, now: screened.get(h.id) }))
    .sort((a, b) => b.value - a.value)

  const markBy = new Map(exp.marks.map((m, i) => [m.date, { mark: m, prev: exp.marks[i - 1] }]))
  const journal = [...exp.journal].reverse()
  const trades = [...exp.trades].reverse()
  const entry = (e: JournalEntry) => (
    <Entry key={e.date + e.kind} entry={e} mark={markBy.get(e.date)?.mark} prev={markBy.get(e.date)?.prev} startDate={exp.startDate} />
  )

  return (
    <>
      <div className="head">
        <h1 className="count wide">
          <b className={`num${ret(last.portfolio) < 0 ? ' neg' : ''}`}>{pct(ret(last.portfolio), { digits: 2 })}</b>
          <span>התיק לפי השיטה, מאז <N>{dayLabel(exp.startDate, true)}</N></span>
        </h1>
        <div className="funnel xp-strip" aria-label="שווי היום של התיק ושל קבוצות הביקורת">
          <div>
            <b className="num">{shekel(last.portfolio)}</b>
            <i className="key" aria-hidden="true" />התיק
          </div>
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
        {!invested && exp.trades.length === 0 ? (
          <strong>
            הניסוי נפתח ב-<N>{dayLabel(exp.startDate, true)}</N>. שלוש הקבוצות עדיין במזומן: הפקודות מתבצעות בשער הנעילה של יום המסחר הבא.
          </strong>
        ) : (
          <strong>
            אחרי <N>{days}</N> ימים התיק {lead(last.sp500, 'S&P 500')} ו{lead(last.ta125, 'ת"א 125')}.
          </strong>
        )}{' '}
        <N>{shekel(exp.initial)}</N> על הנייר בכל אחת משלוש הקבוצות: מניות מרשימת &quot;לקנות&quot; לפי <a href="#rules">כללים קבועים</a>, קרן סל על
        S&amp;P 500 וקרן סל על ת&quot;א 125. מניות שלמות, עמלות, מס ודיבידנדים כמו בחשבון אמיתי. כסף וירטואלי, לא המלצת השקעה.
      </p>

      <section className="chartpanel" aria-label="שווי שלוש הקבוצות לאורך זמן">
        <ProfitChart points={exp.marks} initial={exp.initial} />
      </section>
      <details className="fold">
        <summary>הנתונים בטבלה</summary>
        <div className="tablewrap scroll">
          <table className="fin hold">
            <thead>
              <tr><th>תאריך</th><th>התיק</th><th>S&amp;P 500</th><th>ת&quot;א 125</th></tr>
            </thead>
            <tbody>
              {[...exp.marks].reverse().map((m) => (
                <tr key={m.date}>
                  <td className="num">{dayLabel(m.date, true)}</td>
                  <td className="num">{shekel(m.portfolio, 2)}</td>
                  <td className="num">{shekel(m.sp500, 2)}</td>
                  <td className="num">{shekel(m.ta125, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <div className="xp-cols">
        <div className="xp-stack">
          {exp.orders.length > 0 && (
            <section>
              <h2 className="sec">פקודות ממתינות</h2>
              <div className="tablewrap scroll">
                <table className="fin hold">
                  <thead>
                    <tr><th>מניה</th><th>פקודה</th><th>נשלחה</th><th className="w">שער אחרון</th><th>פוטנציאל</th><th className="reason">סיבה</th></tr>
                  </thead>
                  <tbody>
                    {exp.orders.map((o) => (
                      <tr key={o.side + o.id}>
                        <td className="name"><Link href={`/stock/${o.id}`}>{o.name}</Link></td>
                        <td>{o.side === 'buy' ? 'קנייה' : 'מכירה'}</td>
                        <td className="num">{dayLabel(o.placed)}</td>
                        <td className="num w">{price(screened.get(o.id)?.stock.price)}</td>
                        <td>{o.potential != null ? <span className="num pot">{pct(o.potential)}</span> : ''}</td>
                        <td className="reason">{o.reason}{o.tries > 0 && <> · ממתינה <N>{o.tries}</N> ימי מסחר</>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="note">מתבצעות בשער הנעילה של יום המסחר הבא, אם מחזור המסחר במניה מספיק.</p>
            </section>
          )}

          <section>
            <h2 className="sec">מה בתיק</h2>
            <div className="tablewrap scroll">
              <table className="fin hold">
                <thead>
                  <tr>
                    <th>מניה</th>
                    <th>מניות</th>
                    <th className="w">שער קנייה</th>
                    <th className="w">שער אחרון</th>
                    <th>שינוי</th>
                    <th>שווי</th>
                    <th>פוטנציאל היום</th>
                    <th>מצב</th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map(({ h, value, change, now }) => (
                    <tr key={h.id}>
                      <td className="name"><Link href={`/stock/${h.id}`}>{h.name}</Link></td>
                      <td className="num">{price(h.units)}</td>
                      <td className="num w">{price(h.buyPrice)}</td>
                      <td className="num w">{price(h.lastPrice)}</td>
                      <td>{signed(change, 1)}</td>
                      <td className="num">{shekel(value)}</td>
                      <td>{now?.result.potential != null ? <span className={`num${now.result.potential > 0 ? ' pot' : ' neg'}`}>{pct(now.result.potential)}</span> : <N>—</N>}</td>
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
                    <tr><td colSpan={8} className="state">עוד אין מניות בתיק: הפקודות ממתינות לנעילה של יום המסחר הבא.</td></tr>
                  )}
                </tbody>
                <tfoot>
                  {owed > 0 && (
                    <tr>
                      <td>דיבידנד שטרם שולם</td>
                      <td /><td className="w" /><td className="w" /><td />
                      <td className="num">{shekel(owed, 2)}</td>
                      <td /><td />
                    </tr>
                  )}
                  <tr>
                    <td>מזומן</td>
                    <td /><td className="w" /><td className="w" /><td />
                    <td className="num">{shekel(exp.cash, 2)}</td>
                    <td /><td />
                  </tr>
                  <tr className="total">
                    <td>סך הכול</td>
                    <td /><td className="w" /><td className="w" />
                    <td>{signed(total / exp.initial - 1)}</td>
                    <td className="num">{shekel(total)}</td>
                    <td /><td />
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="note">
              שערים באגורות. עד היום שילם התיק <N>{shekel(exp.totals.fees, 2)}</N> עמלות ו-<N>{shekel(exp.totals.tax, 2)}</N> מס רווחי הון, וקיבל{' '}
              <N>{shekel(exp.totals.dividends, 2)}</N> דיבידנדים נטו.
            </p>
          </section>

          <section>
            <h2 className="sec">קבוצות הביקורת</h2>
            <div className="tablewrap scroll">
              <table className="fin hold">
                <thead>
                  <tr><th>קרן סל</th><th>יחידות</th><th className="w">שער קנייה</th><th className="w">שער אחרון</th><th>מזומן</th><th>עמלה</th><th>שווי</th></tr>
                </thead>
                <tbody>
                  {(['sp500', 'ta125'] as const).map((k) => {
                    const c = exp.controls[k]
                    return (
                      <tr key={k}>
                        <td className="name">{CONTROLS[k].name}</td>
                        <td className="num">{c.buyDate ? price(c.units) : '—'}</td>
                        <td className="num w">{price(c.buyPrice)}</td>
                        <td className="num w">{price(c.lastPrice)}</td>
                        <td className="num">{shekel(c.cash, 2)}</td>
                        <td className="num">{shekel(c.fee, 2)}</td>
                        <td className="num">{shekel(last[k])}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section>
          <h2 className="sec">יומן</h2>
          <ol className="journal">{journal.slice(0, JOURNAL_SHOWN).map(entry)}</ol>
          {journal.length > JOURNAL_SHOWN && (
            <details className="j-more">
              <summary>ימים קודמים (<N>{journal.length - JOURNAL_SHOWN}</N>)</summary>
              <ol className="journal" style={{ marginTop: 8 }}>{journal.slice(JOURNAL_SHOWN).map(entry)}</ol>
            </details>
          )}
        </section>
      </div>

      <section className="xp-sec" id="rules">
        <h2 className="sec">כללי הניסוי</h2>
        <Rules />
      </section>

      {trades.length > 0 && (
        <details className="fold xp-sec">
          <summary>כל העסקאות (<N>{trades.length}</N>)</summary>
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
    </>
  )
}
