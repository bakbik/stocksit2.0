// The experiment: ₪10,000 on paper, managed by the buy list, against the S&P 500 and TA-125.
// State is written by the daily refresh (src/lib/experimentRun.ts); this page only reads it.
import Link from 'next/link'
import { ProfitChart } from '@/components/ProfitChart'
import { RULES, portfolioValue, type JournalEntry, type Mark, type Tone } from '@/lib/experiment'
import { dayLabel, pct, price, shekel } from '@/lib/format'
import { screenAll } from '@/lib/screen'
import { getExperiment, getSnapshot } from '@/lib/store'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'ניסוי' }

const TONE: Record<Tone, string> = { buy: 'קנייה', sell: 'מכירה', hold: 'נשארת', watch: 'מעקב', note: 'הערה' }
const JOURNAL_SHOWN = 30

const dayNo = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}
const signed = (v: number | null, digits = 2) => <span className={`num${v != null && v < 0 ? ' neg' : ''}`}>{pct(v, { digits })}</span>

function Rules() {
  const p = (v: number) => <span className="num">{Math.round(v * 100)}</span>
  return (
    <ol className="rules">
      <li>פתיחה: {RULES.positions} המניות הראשונות ברשימת &quot;לקנות&quot; (לפי פוטנציאל), סכום שווה בכל אחת.</li>
      <li>כל ערב אחרי נעילת המסחר בתל אביב, כל מניה בתיק נבדקת מול הסינון של אותו יום. ההחלטות נרשמות ביומן.</li>
      <li>מכירה: מניה שנמצאת {RULES.offListDays} בדיקות ברצף מחוץ לרשימת הקנייה. לא אחרי יום אחד, כי הרשימה מהבהבת מיום ליום ומכפיל הרווח בביזפורטל מתעדכן באיחור אחרי דוח חדש.</li>
      <li>קנייה: רק מניה שנמצאת {RULES.onListDays} בדיקות ברצף ברשימת הקנייה, מאותה סיבה.</li>
      <li>החלפה: כשלמניה מחוץ לתיק יש פוטנציאל גבוה ב-{p(RULES.swapGap)} נקודות אחוז או יותר מהחלשה שבתיק, החלשה נמכרת והחזקה נקנית. לכל היותר החלפה אחת ביום.</li>
      <li>מזומן שהתפנה נכנס למניות הבאות ברשימה שאינן בתיק, סכום שווה לכל מקום פנוי.</li>
      <li>דוח רבעוני חדש לא משנה את הכללים: המניה נבדקת לפי האלגוריתם של הרבעון החדש, ונשארת כל עוד היא ברשימה.</li>
      <li>עמלה של <span className="num">{RULES.feeRate * 100}%</span> על כל קנייה ומכירה אחרי הפתיחה. קניית הפתיחה בלי עמלה בשלוש הקבוצות, כך שכולן מתחילות מאותו סכום. המחיר הוא שער הנעילה מביזפורטל; מותר לקנות חלקי מניה.</li>
      <li>קבוצות הביקורת: <span className="num">{shekel(RULES.initial)}</span> במדד S&amp;P 500 (בשקלים, לפי השער היציג של הדולר) ו-<span className="num">{shekel(RULES.initial)}</span> במדד ת&quot;א 125. קונים פעם אחת ולא נוגעים.</li>
      <li>מה לא נספר: דיבידנדים שמחלקות המניות בתיק, ומס. מניות קטנות במדד היתר נסחרות בדלילות, ובמציאות לא תמיד אפשר לקנות ולמכור בשער הנעילה.</li>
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
        <span>{day === 0 ? 'פתיחה' : <>יום <span className="num">{day}</span></>}</span>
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

  if (!exp || exp.marks.length === 0) {
    return (
      <div className="prose">
        <h1>הניסוי עוד לא התחיל</h1>
        <p>
          בעדכון הנתונים הבא ייפתח תיק על הנייר של <span className="num">{shekel(RULES.initial)}</span>: {RULES.positions} המניות הראשונות ברשימת
          &quot;לקנות&quot;, ולצדו שתי קבוצות ביקורת באותו סכום, במדד S&amp;P 500 ובמדד ת&quot;א 125. העדכון רץ כל ערב ב-22:00.
        </p>
        <h2>כללי הניסוי</h2>
        <Rules />
      </div>
    )
  }

  const last = exp.marks.at(-1)!
  const days = dayNo(last.date) - dayNo(exp.startDate)
  const ret = (v: number) => v / exp.initial - 1
  const lead = (other: number, label: string) => {
    const diff = (last.portfolio - other) / exp.initial
    const pts = <span className="num">{Math.abs(diff * 100).toFixed(1)}</span>
    return Math.abs(diff) < 0.0005 ? <>צמוד ל-{label}</> : diff > 0 ? <>מקדים את {label} ב-{pts} נק׳</> : <>מפגר אחרי {label} ב-{pts} נק׳</>
  }

  const screened = new Map((snap ? screenAll(snap.stocks) : []).map((x) => [x.stock.id, x]))
  const total = portfolioValue(exp)
  const holdings = exp.holdings
    .map((h) => {
      const value = (h.units * h.lastPrice) / 100
      return { h, value, change: h.lastPrice / h.buyPrice - 1, now: screened.get(h.id) }
    })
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
          <span>התיק לפי השיטה, מאז <span className="num">{dayLabel(exp.startDate, true)}</span></span>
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
        {exp.marks.length < 2 ? (
          <>
            <strong>הניסוי התחיל ב-<span className="num">{dayLabel(exp.startDate, true)}</span>.</strong> הגרף מתמלא מיום ליום, אחרי העדכון של כל ערב.
          </>
        ) : (
          <strong>
            אחרי <span className="num">{days}</span> ימים התיק {lead(last.sp500, 'S&P 500')} ו{lead(last.ta125, 'ת"א 125')}.
          </strong>
        )}{' '}
        <span className="num">{shekel(exp.initial)}</span> על הנייר בכל אחת משלוש הקבוצות: מניות מרשימת &quot;לקנות&quot; לפי <a href="#rules">כללים קבועים</a>, מדד
        S&amp;P 500 ומדד ת&quot;א 125. כסף וירטואלי, לא המלצת השקעה.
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
        <section>
          <h2 className="sec">מה בתיק</h2>
          <div className="tablewrap scroll">
            <table className="fin hold">
              <thead>
                <tr>
                  <th>מניה</th>
                  <th className="w">נקנתה</th>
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
                    <td className="num w">{dayLabel(h.buyDate)}</td>
                    <td className="num w">{price(h.buyPrice)}</td>
                    <td className="num w">{price(h.lastPrice)}</td>
                    <td>{signed(change, 1)}</td>
                    <td className="num">{shekel(value)}</td>
                    <td>{now?.result.potential != null ? <span className={`num${now.result.potential > 0 ? ' pot' : ' neg'}`}>{pct(now.result.potential)}</span> : <span className="num">—</span>}</td>
                    <td className={`state${h.offDays > 0 ? ' off' : ''}`}>
                      {h.offDays > 0 ? (
                        <>מחוץ לרשימה, <span className="num">{h.offDays}</span> מתוך <span className="num">{RULES.offListDays}</span></>
                      ) : now && !now.stock.error ? (
                        'ברשימת הקנייה'
                      ) : (
                        'אין נתונים'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>מזומן</td>
                  <td className="w" /><td className="w" /><td className="w" /><td />
                  <td className="num">{shekel(exp.cash)}</td>
                  <td /><td />
                </tr>
                <tr className="total">
                  <td>סך הכול</td>
                  <td className="w" /><td className="w" /><td className="w" />
                  <td>{signed(total / exp.initial - 1)}</td>
                  <td className="num">{shekel(total)}</td>
                  <td /><td />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="note">שערים באגורות. &quot;פוטנציאל היום&quot; ו&quot;מצב&quot; לפי הסינון האחרון.</p>
        </section>

        <section>
          <h2 className="sec">יומן</h2>
          <ol className="journal">{journal.slice(0, JOURNAL_SHOWN).map(entry)}</ol>
          {journal.length > JOURNAL_SHOWN && (
            <details className="j-more">
              <summary>ימים קודמים (<span className="num">{journal.length - JOURNAL_SHOWN}</span>)</summary>
              <ol className="journal" style={{ marginTop: 8 }}>{journal.slice(JOURNAL_SHOWN).map(entry)}</ol>
            </details>
          )}
        </section>
      </div>

      <section className="xp-sec" id="rules">
        <h2 className="sec">כללי הניסוי</h2>
        <Rules />
      </section>

      <details className="fold xp-sec">
        <summary>כל העסקאות (<span className="num">{trades.length}</span>)</summary>
        <div className="tablewrap scroll">
          <table className="fin hold">
            <thead>
              <tr><th>תאריך</th><th>פעולה</th><th>מניה</th><th>שער</th><th>סכום</th><th>עמלה</th><th>רווח</th></tr>
            </thead>
            <tbody>
              {trades.map((t, i) => (
                <tr key={i} title={t.reason}>
                  <td className="num">{dayLabel(t.date, true)}</td>
                  <td>{t.side === 'buy' ? 'קנייה' : 'מכירה'}</td>
                  <td className="name"><Link href={`/stock/${t.id}`}>{t.name}</Link></td>
                  <td className="num">{price(t.price)}</td>
                  <td className="num">{shekel(t.amount, 2)}</td>
                  <td className="num">{shekel(t.fee, 2)}</td>
                  <td>{t.profit != null ? <span className={`num${t.profit < 0 ? ' neg' : ''}`}>{shekel(t.profit, 2)}</span> : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
