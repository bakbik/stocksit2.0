import Link from 'next/link'
import type { Metadata, ResolvingMetadata } from 'next'
import { notFound } from 'next/navigation'
import { getSnapshot } from '@/lib/store'
import { screenStock } from '@/lib/screen'
import { buyRule, growthSteps, MODE_NAME, screenSteps, type Step } from '@/lib/steps'
import { money, num, pct, pctRaw, price, thousands } from '@/lib/format'
import type { FinancialPeriod } from '@/lib/types'
import { MarkButton } from '@/components/MarkButton'
import { deadline, nextReport, qIndex, reportStatus, type ReportStatus } from '@/lib/reporting'
import { shortDate } from '@/lib/format'

function ReportCalendar({ quarters, status, at }: { quarters: FinancialPeriod[]; status: ReportStatus; at: Date }) {
  const known = new Set(quarters.map((q) => qIndex(q.period)))
  const idxs = [...known].filter((x): x is number => x != null)
  if (idxs.length === 0 || !status.frequency) return null
  const semi = status.frequency === 'semi'
  const oldest = Math.min(...idxs)
  const nowIdx = at.getUTCFullYear() * 4 + Math.floor(at.getUTCMonth() / 3) + 1
  const expected = status.expected ? qIndex(status.expected)! : -1
  const pending = status.pending ? qIndex(status.pending.period)! : -1
  const firstYear = Math.floor((oldest - 1) / 4)
  const lastYear = Math.floor((nowIdx - 1) / 4)
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => lastYear - i)

  const cell = (year: number, q: number) => {
    const i = year * 4 + q
    if (known.has(i)) return { cls: 'lit', text: `Q${q}`, title: `פורסם דוח ${semi && q === 2 ? 'חצי-שנתי' : semi && q === 4 ? 'שנתי' : `רבעון ${q}`}` }
    if (semi && (q === 1 || q === 3)) return { cls: 'skip', text: '—', title: 'חברה חצי-שנתית: אין דוח לרבעון הזה' }
    // a gap between two half-year reports (Q4 → Q2 or Q2 → Q4) was a half-yearly period, even if the company reports quarterly now
    const before = Math.max(-Infinity, ...idxs.filter((k) => k < i))
    const after = Math.min(Infinity, ...idxs.filter((k) => k > i))
    if (after - before === 2 && before % 4 !== 1 && before % 4 !== 3 && (q === 1 || q === 3))
      return { cls: 'skip', text: '—', title: 'באותה תקופה החברה דיווחה חצי-שנתי' }
    if (i === pending) return { cls: 'pending', text: `עד ${shortDate(deadline(i).toISOString())}`, title: 'הרבעון נגמר, הדוח צפוי עד המועד' }
    if (i > nowIdx || (i === nowIdx && i !== pending)) return { cls: 'future', text: '', title: 'הרבעון עוד לא נגמר' }
    if (i < oldest) return { cls: 'unknown', text: '', title: 'לפני הנתונים שיש בביזפורטל' }
    if (i <= expected) return { cls: 'missing', text: 'חסר', title: 'המועד עבר והדוח לא מופיע בביזפורטל' }
    return { cls: 'future', text: '', title: '' }
  }
  const next = nextReport(at, status.frequency)

  return (
    <section aria-labelledby="cal-h" style={{ marginBottom: 28 }}>
      <h2 className="sec" id="cal-h">דוחות</h2>
      <p className="note" style={{ marginTop: 0, marginBottom: 10 }}>
        {semi
          ? 'מדווחת פעמיים בשנה: דוח חצי-שנתי (מופיע כ-Q2) ודוח שנתי (Q4). אין לצפות לדוחות של רבעון 1 ו-3.'
          : 'מדווחת כל רבעון.'}{' '}
        דוח אחרון: <b className="num">{status.latest}</b>.{' '}
        {status.state === 'late' && status.expected ? (
          <span className="neg">חסר הדוח של <span className="num">{status.expected}</span>, שהמועד שלו עבר.</span>
        ) : (
          <>
            הדוח הבא: <span className="num">{next.period}</span> עד <span className="num">{shortDate(next.deadline.toISOString(), true)}</span>.
          </>
        )}
      </p>
      <div className="cal" role="table" aria-label="לוח דיווחים">
        <span />
        {[1, 2, 3, 4].map((q) => (
          <span key={q} className="h num">Q{q}</span>
        ))}
        {years.map((y) => (
          <div key={y} style={{ display: 'contents' }} role="row">
            <span className="y num">{y}</span>
            {[1, 2, 3, 4].map((q) => {
              const c = cell(y, q)
              return (
                <span key={q} className={`c ${c.cls}`} title={c.title} role="cell" aria-label={`Q${q}/${y}: ${c.title}`}>
                  {c.text}
                </span>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}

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

export async function generateMetadata(
  { params }: { params: Promise<{ id: string }> },
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { id } = await params
  const inherited = await parent
  const s = (await getSnapshot())?.stocks.find((x) => String(x.id) === id)
  if (!s) return {}
  const r = screenStock(s)
  const verdict = r.buy ? 'לקנות' : r.passes ? 'עוברת סינון' : 'לא עוברת סינון'
  const description = `${verdict} · דוח אחרון ${r.latestPeriod ?? '—'} · מכפיל ${s.peRaw ?? '—'}${r.potential != null ? ` · פוטנציאל ${pct(r.potential)}` : ''}`
  // page-level openGraph replaces the layout's wholesale, so carry the site name and image over
  return {
    title: s.name,
    description,
    openGraph: {
      ...inherited.openGraph,
      title: s.name,
      description,
      url: `/stock/${s.id}`,
    } as Metadata['openGraph'],
    twitter: { ...inherited.twitter, title: s.name, description } as Metadata['twitter'],
  }
}

export default async function StockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const snap = await getSnapshot()
  const s = snap?.stocks.find((x) => String(x.id) === id)
  if (!snap || !s) notFound()
  const r = screenStock(s)
  const at = new Date(snap.takenAt)
  const rep = reportStatus(s.quarters, at)
  const semi = rep.frequency === 'semi'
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
                <span className="val">{semi && st.value == null && st.no !== 1 && st.no !== 2 ? <span style={{ color: 'var(--shadow)', fontSize: 13 }}>{st.no === 4 ? 'אין 4 רבעונים (חצי-שנתית)' : 'לא מחושב (חצי-שנתית)'}</span> : value(st)}</span>
                <Tick state={st.state} />
              </li>
            ))}
            <li className="group">{r.mode ? MODE_NAME[r.mode] : 'צמיחה'}</li>
            {growth.map((st) => (
              <li key={st.no}>
                <span className="no num">{st.no}</span>
                <span className="what"><b>{st.label}</b><span>{st.rule}</span></span>
                <span className="val">{semi && st.value == null && st.no !== 1 && st.no !== 2 ? <span style={{ color: 'var(--shadow)', fontSize: 13 }}>{st.no === 4 ? 'אין 4 רבעונים (חצי-שנתית)' : 'לא מחושב (חצי-שנתית)'}</span> : value(st)}</span>
                <Tick state={st.state} />
              </li>
            ))}
          </ol>
          <p className="note">
            {buyRule(r)}{' '}
            {semi && 'השיטה בנויה על 4 רבעונים, ולכן חברה חצי-שנתית לא עוברת את שלבים 4 ו-5. '}
            <Link href="/method">איך מחושב כל שלב</Link>
          </p>
        </section>

        <section aria-labelledby="q-h">
          <ReportCalendar quarters={s.quarters} status={rep} at={at} />
          <h2 className="sec" id="q-h">{semi ? 'חצאי שנה ורבעונים' : 'רבעונים'}</h2>
          {s.quarters.length === 0 ? (
            <p className="note">אין דוחות רבעוניים בביזפורטל למניה הזו.</p>
          ) : (
            <div className="plates">
              {s.quarters.map((q) => (
                <div className="plate" key={q.period}>
                  <h3 className="num">{q.period}</h3>
                  {semi && <span className="note" style={{ margin: 0, display: 'block' }}>{q.period.startsWith('Q2') ? 'חצי שנה ראשון' : q.period.startsWith('Q4') ? 'סוף שנה (מאזן)' : ''}</span>}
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
