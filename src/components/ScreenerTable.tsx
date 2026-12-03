'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { money, num, pct, pctRaw, price, shortPeriod } from '@/lib/format'
import type { StepState } from '@/lib/steps'
import type { Mode } from '@/lib/screen'
import { useMarks } from '@/lib/marks'
import { MarkCircle } from './MarkButton'

export interface Row {
  id: number
  name: string
  price: number | null
  marketCap: number | null
  pe: number | null
  peRaw: string | null
  latest: string | null
  mode: Mode | null
  equityRatio: number | null
  gap: number | null
  revenueGrowth: number | null
  profitGrowth: number | null
  potential: number | null
  passes: boolean
  buy: boolean
  m3: number | null
  m12: number | null
  screen: { label: string; state: StepState }[]
  growth: { label: string; state: StepState }[]
  missing: boolean
  report: {
    latest: string | null
    latestIndex: number | null
    frequency: 'quarterly' | 'semi' | null
    state: 'current' | 'awaiting' | 'late' | 'none'
    expected: string | null
    pending: { period: string; deadline: string } | null
  }
}

export interface Season {
  expected: { period: string; deadline: string } | null
  pending: { period: string; deadline: string } | null
  semiNext: { period: string; deadline: string }
}

type RepFilter = 'any' | 'current' | 'late' | 'awaiting' | 'semi'

const SEMI_NOTE = 'מדווחת פעמיים בשנה: דוח חצי-שנתי (מופיע כ-Q2) ודוח שנתי (Q4). לא מפרסמת דוחות לרבעון 1 ו-3.'

function ReportCell({ r }: { r: Row['report'] }) {
  if (!r.latest) return <span className="rep none">אין דוחות</span>
  const title = [
    r.state === 'current' ? 'פרסמה את הדוח האחרון שהיה אמור לצאת' : '',
    r.state === 'late' && r.expected ? `חסר הדוח של ${r.expected}, שהיה אמור להתפרסם כבר` : '',
    r.state === 'awaiting' && r.pending ? `הדוח של ${r.pending.period} צפוי עד ${r.pending.deadline}` : '',
    r.frequency === 'semi' ? SEMI_NOTE : '',
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <span className={`rep ${r.state}`} title={title}>
      <i aria-hidden="true" />
      <b className="num">{shortPeriod(r.latest)}</b>
      {r.state === 'late' && r.expected && (
        <small>
          חסר <span className="num">{shortPeriod(r.expected)}</span>
        </small>
      )}
      {r.state === 'awaiting' && r.pending && (
        <small>
          <span className="num">{shortPeriod(r.pending.period)}</span> עד <span className="num">{r.pending.deadline}</span>
        </small>
      )}
      {r.frequency === 'semi' && <em>חצי-שנתית</em>}
    </span>
  )
}

type Tab = 'buy' | 'pass' | 'all' | 'mine'
type SortKey = 'rank' | 'report' | 'name' | 'potential' | 'profitGrowth' | 'revenueGrowth' | 'gap' | 'equityRatio' | 'pe' | 'marketCap' | 'm12'

function Ribbon({ row }: { row: Row }) {
  const all = [...row.screen, ...row.growth]
  const passed = all.filter((s) => s.state === 'ok').length
  const title = all.map((s) => `${s.label}: ${s.state === 'ok' ? 'עבר' : s.state === 'no' ? 'לא עבר' : 'אין נתון'}`).join('\n')
  const pane = (s: { state: StepState }, i: number, first: boolean) => (
    <i key={i} className={`${s.state === 'ok' ? 'lit' : s.state === 'no' ? 'dark' : ''}${first ? ' gap' : ''}`} />
  )
  return (
    <span className="ribbon" title={title} aria-label={`${passed} מתוך ${all.length} שלבים עברו`}>
      {row.screen.map((s, i) => pane(s, i, false))}
      {row.growth.map((s, i) => pane(s, 100 + i, i === 0))}
    </span>
  )
}

function GapBand({ gap }: { gap: number | null }) {
  if (gap == null) return <span className="num" style={{ color: 'var(--shadow)' }}>—</span>
  // band spans −15%..+15%; the shaded middle third is the ±5% the method allows
  const clamped = Math.max(-0.15, Math.min(0.15, gap))
  const pos = ((clamped + 0.15) / 0.3) * 100
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span className="gapband" aria-hidden="true">
        <b className={Math.abs(gap) < 0.05 ? '' : 'out'} style={{ left: `${pos}%` }} />
      </span>
      <span className="num">{pct(gap)}</span>
    </span>
  )
}

const signed = (v: number | null) => <span className={`num${v != null && v < 0 ? ' neg' : ''}`}>{pct(v)}</span>

export function ScreenerTable({ rows, season }: { rows: Row[]; season: Season }) {
  const router = useRouter()
  const { marks, toggle } = useMarks()
  const [tab, setTab] = useState<Tab>('buy')
  const [q, setQ] = useState('')
  const [rep, setRep] = useState<RepFilter>('any')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'rank', dir: 1 })

  const counts = {
    buy: rows.filter((r) => r.buy).length,
    pass: rows.filter((r) => r.passes).length,
    all: rows.length,
    mine: rows.filter((r) => marks.has(r.id)).length,
  }

  const shown = useMemo(() => {
    const needle = q.trim()
    let out = rows.filter((r) =>
      tab === 'buy' ? r.buy : tab === 'pass' ? r.passes : tab === 'mine' ? marks.has(r.id) : true,
    )
    if (rep !== 'any') out = out.filter((r) => (rep === 'semi' ? r.report.frequency === 'semi' : r.report.state === rep))
    if (needle) out = out.filter((r) => r.name.includes(needle) || String(r.id).includes(needle))
    if (sort.key !== 'rank') {
      const k = sort.key
      out = [...out].sort((a, b) => {
        if (k === 'name') return a.name.localeCompare(b.name, 'he') * sort.dir
        const av = (k === 'report' ? a.report.latestIndex : a[k]) as number | null
        const bv = (k === 'report' ? b.report.latestIndex : b[k]) as number | null
        if (av == null && bv == null) return 0
        if (av == null) return 1
        if (bv == null) return -1
        return (av - bv) * sort.dir
      })
    }
    return out
  }, [rows, tab, q, sort, marks, rep])

  const repCounts: Record<RepFilter, number> = {
    any: rows.length,
    current: rows.filter((r) => r.report.state === 'current').length,
    late: rows.filter((r) => r.report.state === 'late').length,
    awaiting: rows.filter((r) => r.report.state === 'awaiting').length,
    semi: rows.filter((r) => r.report.frequency === 'semi').length,
  }
  const repChips: { id: RepFilter; label: string }[] = [
    { id: 'any', label: 'כל הדוחות' },
    { id: 'current', label: 'מעודכנות' },
    { id: 'late', label: 'חסר דוח' },
    ...(repCounts.awaiting ? [{ id: 'awaiting' as const, label: 'ממתינות לדוח' }] : []),
    { id: 'semi', label: 'חצי-שנתיות' },
  ]

  const th = (key: SortKey, label: string, opts: { end?: boolean; first?: 1 | -1; wide?: boolean } = {}) => {
    const active = sort.key === key
    return (
      <th className={[opts.end && 'r', opts.wide && 'w'].filter(Boolean).join(' ') || undefined} aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
        <button
          type="button"
          onClick={() =>
            setSort(active ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: opts.first ?? -1 })
          }
        >
          {label}
          {active && (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d={sort.dir === 1 ? 'M5 2l3.5 5h-7z' : 'M5 8L1.5 3h7z'} fill="currentColor" />
            </svg>
          )}
        </button>
      </th>
    )
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'buy', label: 'לקנות' },
    { id: 'pass', label: 'עוברות סינון' },
    { id: 'all', label: 'כל המניות' },
    { id: 'mine', label: 'הסימונים שלי' },
  ]

  return (
    <>
      <div className="bar">
        <div className="tabs" role="group" aria-label="תצוגה">
          {tabs.map((t) => (
            <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
              <span className="n num">{counts[t.id]}</span>
            </button>
          ))}
        </div>
        <label className="search">
          <span className="sr">חיפוש מניה</span>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5L14 14" strokeLinecap="round" />
          </svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="שם מניה או מספר נייר" />
        </label>
        <span className="legend">
          <span className="ribbon" aria-hidden="true">
            <i className="lit" />
            <i />
            <i className="dark" />
          </span>
          עבר · אין נתון · לא עבר
        </span>
      </div>

      <div className="season">
        <p>
          {season.expected && (
            <>
              דוחות <span className="num">{season.expected.period}</span> היו אמורים להתפרסם עד{' '}
              <span className="num">{season.expected.deadline}</span>.{' '}
            </>
          )}
          {season.pending && (
            <>
              דוחות <span className="num">{season.pending.period}</span> מתפרסמים עכשיו, עד{' '}
              <span className="num">{season.pending.deadline}</span>.{' '}
            </>
          )}
          <span title={SEMI_NOTE}>
            מדווחות חצי-שנתי: הדוח הבא <span className="num">{season.semiNext.period}</span> עד{' '}
            <span className="num">{season.semiNext.deadline}</span>, בלי Q1 ו-Q3.
          </span>
        </p>
        <div className="chips" role="group" aria-label="סינון לפי דוחות">
          {repChips.map((c) => (
            <button key={c.id} type="button" aria-pressed={rep === c.id} onClick={() => setRep(c.id)} className={`chip ${c.id}`}>
              {c.id !== 'any' && <i aria-hidden="true" />}
              {c.label}
              <span className="num">{repCounts[c.id]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="tablewrap">
        <table className="screen">
          <thead>
            <tr>
              <th><span><span className="sr">סימון</span></span></th>
              {th('name', 'מניה', { first: 1 })}
              {th('report', 'דוח אחרון', { wide: true })}
              <th><span>שלבים</span></th>
              {th('potential', 'פוטנציאל', { end: true })}
              {th('profitGrowth', 'שינוי ברווח', { end: true, wide: true })}
              {th('revenueGrowth', 'שינוי בהכנסות', { end: true, wide: true })}
              {th('gap', 'הפרש', { first: 1, wide: true })}
              {th('equityRatio', 'הון/מאזן', { end: true, wide: true })}
              {th('pe', 'מכפיל', { end: true, first: 1, wide: true })}
              {th('marketCap', 'שווי שוק', { end: true, wide: true })}
              <th className="r w"><span>שער</span></th>
              {th('m12', '12 חודשים', { end: true, wide: true })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} onClick={(e) => {
                if ((e.target as HTMLElement).closest('a,button')) return
                router.push(`/stock/${r.id}`)
              }}>
                <td>
                  <button
                    type="button"
                    className="mark"
                    aria-pressed={marks.has(r.id)}
                    aria-label={marks.has(r.id) ? `הסר סימון מ${r.name}` : `סמן את ${r.name}`}
                    onClick={() => toggle(r.id)}
                  >
                    <MarkCircle on={marks.has(r.id)} />
                  </button>
                </td>
                <td className="name">
                  <Link href={`/stock/${r.id}`}>{r.name}</Link>
                  <small className="num">{r.id}</small>
                  <span className="phone-rep">
                    <ReportCell r={r.report} />
                  </span>
                </td>
                <td className="w">
                  <ReportCell r={r.report} />
                </td>
                <td>{r.missing ? <span style={{ color: 'var(--shadow)', fontSize: 13 }}>אין דוחות</span> : <Ribbon row={r} />}</td>
                <td className="r">{r.potential == null ? <span className="num">—</span> : <span className={`pot num${r.potential < 0 ? ' neg' : ''}`}>{pct(r.potential)}</span>}</td>
                <td className="r w">{signed(r.profitGrowth)}</td>
                <td className="r w">{signed(r.revenueGrowth)}</td>
                <td className="w"><GapBand gap={r.gap} /></td>
                <td className="r w"><span className="num">{pct(r.equityRatio, { signed: false, digits: 0 })}</span></td>
                <td className="r w"><span className="num">{r.pe != null ? num(r.pe) : r.peRaw || '—'}</span></td>
                <td className="r w"><span className="num">{money(r.marketCap)}</span></td>
                <td className="r w"><span className="num">{price(r.price)}</span></td>
                <td className="r w"><span className={`num${r.m12 != null && r.m12 < 0 ? ' neg' : ''}`}>{pctRaw(r.m12)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && (
          <p className="empty">
            {tab === 'mine' && counts.mine === 0
              ? 'עוד לא סימנת מניות. לחיצה על העיגול שליד שם המניה שומרת אותה כאן, במכשיר הזה.'
              : q
                ? `אין מניה בשם או במספר "${q}" בתצוגה הזו.`
                : 'אין מניות בתצוגה הזו היום.'}
          </p>
        )}
      </div>
    </>
  )
}
