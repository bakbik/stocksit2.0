import { getSnapshot } from '@/lib/store'
import { screenAll } from '@/lib/screen'
import { ribbon } from '@/lib/steps'
import { ScreenerTable, type Row } from '@/components/ScreenerTable'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const snap = await getSnapshot()
  if (!snap) {
    return (
      <div className="prose">
        <h1>עוד אין נתונים</h1>
        <p>הסריקה היומית עוד לא רצה. היא רצה כל יום ב-18:00 ומושכת את כל מניות מדד היתר מביזפורטל.</p>
      </div>
    )
  }

  const screened = screenAll(snap.stocks)
  const rows: Row[] = screened.map(({ stock: s, result: r }) => {
    const rib = ribbon(r, s.pe)
    return {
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
      <ScreenerTable rows={rows} />
    </>
  )
}
