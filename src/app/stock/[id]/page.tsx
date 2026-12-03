import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getSnapshot } from '@/lib/store'
import { screenStock } from '@/lib/screen'
import { growthSteps, screenSteps, type Step } from '@/lib/steps'
import { money, num, pct, pctRaw, price, thousands } from '@/lib/format'
import type { FinancialPeriod } from '@/lib/types'
import { MarkButton } from '@/components/MarkButton'

export const dynamic = 'force-dynamic'

function Tick({ state }: { state: Step['state'] }) {
  if (!state) return <span />
  const label = state === 'ok' ? 'עבר' : state === 'no' ? 'לא עבר' : 'אין נתון'
  return (
    <svg className={`tick ${state}`} viewBox="0 0 22 22" role="img" aria-label={label}>
      <circle cx="11" cy="11" r="10" fill={state === 'ok' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" />
      {state === 'ok' && <path d="M6.5 11.5l3 3 6-6.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
      {state === 'no' && <path d="M7.5 7.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
      {state === 'na' && <path d="M7 11h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  )
}

function value(s: Step) {
  if (s.value == null) return <span className="num" style={{ color: 'var(--shadow)' }}>אין נתון</span>
  const text = s.kind === 'money' ? money(s.value) : s.kind === 'pe' ? num(s.value) : pct(s.value, { signed: s.no !== 2 })
  return <span className={`num${s.value < 0 ? ' neg' : ''}`}>{text}</span>
}

const METRICS: { key: keyof Omit<FinancialPeriod, 'period'>; label: string }[] = [
  { key: 'revenue', label: 'הכנסות' },
  { key: 'netProfit', label: 'רווח נקי' },
  { key: 'equity', label: 'הון עצמי' },
  { key: 'totalAssets', label: 'סך מאזן' },
]

export default async function StockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const snap = await getSnapshot()
  const s = snap?.stocks.find((x) => String(x.id) === id)
  if (!snap || !s) notFound()
  const r = screenStock(s)
  const steps = screenSteps(r, s.pe)
  const growth = growthSteps(r)

  // one scale per metric across all five quarters, so the plates compare by eye
  const scale = Object.fromEntries(
    METRICS.map((m) => [m.key, Math.max(1, ...s.quarters.map((q) => Math.abs(q[m.key] ?? 0)))]),
  ) as Record<string, number>

  const checks = [...steps, ...growth].filter((x) => x.state)
  const screenChecks = steps.filter((x) => x.state).length
  const verdict = r.buy
    ? ['buy', 'לקנות', '']
    : r.passes
      ? ['pass', 'עוברת סינון', 'לא כל שלבי הצמיחה חיוביים']
      : ['', 'לא עוברת סינון', '']

  return (
    <>
      <Link className="crumb" href="/">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M5 2.5L9.5 7 5 11.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        כל המניות
      </Link>

      <div className="sh">
        <div className="sh-title">
          <h1>{s.name}</h1>
          <div className="row">
            <span className="num" style={{ color: 'var(--shadow)', fontSize: 14 }}>נייר {s.id}</span>
            <MarkButton id={s.id} name={s.name} />
          </div>
        </div>
        <div className="verdict-block">
          <span className="bigribbon" role="img" aria-label={checks.map((c) => `שלב ${c.no}: ${c.state === 'ok' ? 'עבר' : c.state === 'no' ? 'לא עבר' : 'אין נתון'}`).join(', ')}>
            {checks.map((c, i) => (
              <span key={c.no} className={`${c.state === 'ok' ? 'lit' : c.state === 'no' ? 'dark' : ''}${i === screenChecks ? ' gap' : ''}`}>
                {c.no}
              </span>
            ))}
          </span>
          <p className={`verdict ${verdict[0]}`} style={{ margin: 0 }}>
            {verdict[1]}
            {verdict[2] && <small>{verdict[2]}</small>}
          </p>
        </div>
        <div className="facts">
          <div><b className="num">{price(s.price)}</b>שער (אג׳)</div>
          <div><b className="num">{money(s.marketCap)}</b>שווי שוק</div>
          <div><b className="num">{s.pe != null ? num(s.pe) : s.peRaw || '—'}</b>מכפיל רווח</div>
          <div><b className={`num${(s.returns.m3 ?? 0) < 0 ? ' neg' : ''}`}>{pctRaw(s.returns.m3)}</b>3 חודשים</div>
          <div><b className={`num${(s.returns.m12 ?? 0) < 0 ? ' neg' : ''}`}>{pctRaw(s.returns.m12)}</b>12 חודשים</div>
          <div><b className={`num${(s.returns.y3 ?? 0) < 0 ? ' neg' : ''}`}>{pctRaw(s.returns.y3)}</b>3 שנים</div>
        </div>
        <a href={s.url} target="_blank" rel="noreferrer" style={{ fontSize: 14 }}>בביזפורטל</a>
      </div>

      {s.error && <p className="note">חלק מהנתונים לא נמשכו מביזפורטל בסריקה האחרונה: {s.error}</p>}

      <div className="cols">
        <section aria-labelledby="steps-h">
          <h2 className="sec" id="steps-h">השלבים</h2>
          <ol className="steps">
            <li className="group">סינון{r.latestPeriod ? ` · נתוני ${r.latestPeriod}` : ''}</li>
            {steps.map((st) => (
              <li key={st.no}>
                <span className="no num">{st.no}</span>
                <span className="what"><b>{st.label}</b><span>{st.rule}</span></span>
                <span className="val">{value(st)}</span>
                <Tick state={st.state} />
              </li>
            ))}
            <li className="group">{r.mode === 'q4' ? 'דוח שנתי (רבעון 4)' : 'צמיחה ופוטנציאל'}</li>
            {growth.map((st) => (
              <li key={st.no}>
                <span className="no num">{st.no}</span>
                <span className="what"><b>{st.label}</b><span>{st.rule}</span></span>
                <span className="val">{value(st)}</span>
                <Tick state={st.state} />
              </li>
            ))}
          </ol>
          <p className="note">
            {r.mode === 'q4'
              ? 'לקנות כשהסינון עובר וכל ארבעת השינויים חיוביים.'
              : 'לקנות כשהסינון עובר ושלבים 7, 9 ו-10 חיוביים.'}{' '}
            <Link href="/method">איך מחושב כל שלב</Link>
          </p>
        </section>

        <section aria-labelledby="q-h">
          <h2 className="sec" id="q-h">רבעונים</h2>
          {s.quarters.length === 0 ? (
            <p className="note">אין דוחות רבעוניים בביזפורטל למניה הזו.</p>
          ) : (
            <div className="plates">
              {s.quarters.map((q) => (
                <div className="plate" key={q.period}>
                  <h3 className="num">{q.period}</h3>
                  {METRICS.map((m) => {
                    const v = q[m.key]
                    return (
                      <div className="m" key={m.key}>
                        {m.label}
                        <b className={`num${v != null && v < 0 ? ' neg' : ''}`}>{money(v)}</b>
                        <div className="meter" aria-hidden="true">
                          {v != null && <i className={v < 0 ? 'neg' : ''} style={{ width: `${(Math.abs(v) / scale[m.key]) * 100}%` }} />}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}

          <h2 className="sec" style={{ marginTop: 28 }}>שנתי</h2>
          <table className="fin">
            <thead>
              <tr>
                <th>אלפי ₪</th>
                {s.years.map((y) => <th key={y.period} className="num">{y.period}</th>)}
              </tr>
            </thead>
            <tbody>
              {METRICS.map((m) => (
                <tr key={m.key}>
                  <td>{m.label}</td>
                  {s.years.map((y) => (
                    <td key={y.period} className={`num${(y[m.key] ?? 0) < 0 ? ' neg' : ''}`}>{thousands(y[m.key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {s.years.length === 0 && <p className="note">אין דוחות שנתיים בביזפורטל למניה הזו.</p>}
        </section>
      </div>
    </>
  )
}
