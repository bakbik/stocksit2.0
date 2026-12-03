import { getSnapshot } from '@/lib/store'
import { screenAll } from '@/lib/screen'
import { ribbon } from '@/lib/steps'
import { ScreenerTable, type Row, type Season } from '@/components/ScreenerTable'
import { nextReport, qLabel, reportStatus, season as seasonOf, deadline } from '@/lib/reporting'
import { shortDate } from '@/lib/format'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const snap = await getSnapshot()
  if (!snap) {
    return (
      <div className="prose">
        <h1>עוד אין נתונים</h1>
        <p>הסריקה היומית עוד לא רצה. היא רצה כל ערב ב-22:00 (23:00 בשעון קיץ) ומושכת את כל מניות מדד היתר מביזפורטל.</p>
      </div>
    )
  }

  const at = new Date(snap.takenAt)
  const screened = screenAll(snap.stocks)
  const rows: Row[] = screened.map(({ stock: s, result: r }) => {
    const rib = ribbon(r, s.pe)
    const rep = reportStatus(s.quarters, at)
    return {
      report: {
        latest: rep.latest,
        latestIndex: rep.latestIndex,
        frequency: rep.frequency,
        state: rep.state,
        expected: rep.expected,
        pending: rep.pending ? { period: rep.pending.period, deadline: shortDate(rep.pending.deadline) } : null,
      },
      id: s.id,
      name: s.name,
      price: s.price,
      marketCap: s.marketCap,
      pe: s.pe,
      peRaw: s.peRaw,
      latest: r.latestPeriod,
      mode: r.mode,
      equityRatio: r.equityRatio,
      gap: r.gap,
      revenueGrowth: r.revenueGrowth,
      profitGrowth: r.profitGrowth,
      potential: r.potential,
      passes: r.passes,
      buy: r.buy,
      m3: s.returns.m3,
      m12: s.returns.m12,
      screen: rib.screen.map((x) => ({ label: x.label, state: x.state! })),
      growth: rib.growth.map((x) => ({ label: x.label, state: x.state! })),
      missing: !!s.error || s.quarters.length === 0,
    }
  })

  const q = seasonOf(at, 'quarterly')
  const semiNext = nextReport(at, 'semi')
  const seasonInfo: Season = {
    expected: q.expected == null ? null : { period: qLabel(q.expected), deadline: shortDate(deadline(q.expected).toISOString()) },
    pending: q.pending == null ? null : { period: qLabel(q.pending), deadline: shortDate(deadline(q.pending).toISOString()) },
    semiNext: { period: semiNext.period, deadline: shortDate(semiNext.deadline.toISOString()) },
  }

  const funnel = {
    total: rows.length,
    pe: screened.filter((x) => x.result.peOk).length,
    equity: screened.filter((x) => x.result.peOk && x.result.equityOk).length,
    pass: screened.filter((x) => x.result.passes).length,
    buy: screened.filter((x) => x.result.buy).length,
  }

  return (
    <>
      <div className="head">
        <h1 className="count">
          <b className="num">{funnel.buy}</b>
          <span>מניות לקנות היום</span>
        </h1>
        <div className="funnel" aria-label="משפך הסינון">
          <div><b className="num">{funnel.total}</b>במדד</div>
          <div><b className="num">{funnel.pe}</b>מכפיל 2–40</div>
          <div><b className="num">{funnel.equity}</b>הון/מאזן מעל 20%</div>
          <div><b className="num">{funnel.pass}</b>הפרש מתחת ל-5%</div>
          <div className="end"><b className="num">{funnel.buy}</b>לקנות</div>
        </div>
      </div>
      <ScreenerTable rows={rows} season={seasonInfo} />
    </>
  )
}
